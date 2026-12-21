import * as T from "three";
import type { Chain, Fit } from "./data";

const v = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const mix = (a: T.Vector3, b: T.Vector3, t: number) => a.clone().lerp(b, t);
const clamp = T.MathUtils.clamp;
const segments = 7,
	sides = 12;
// Sweep a flattened cross-section around the Cα trace. Helix width follows
// the local helix axis. Sheets use a smoothed trace and a pointed end.
function ribbon(points: T.Vector3[], ss: string) {
	const last = points.length - 1;
	const at = (i: number) => points[clamp(i, 0, last)];
	const centers = points.map((p, i) =>
		ss[i] === "E" ? mix(p, mix(at(i - 1), at(i + 1), 0.5), 0.65) : p,
	);
	const curve = new T.CatmullRomCurve3(centers);
	const widths = [],
		dirs: T.Vector3[] = [];
	for (let i = 0; i <= last; i++) {
		const tangent = curve.getTangent(i / last);
		let d: T.Vector3;
		if (ss[i] === "H") {
			d = at(i + 2)
				.clone()
				.sub(at(i - 2));
		} else if (ss[i] === "E") {
			d = at(i + 1)
				.clone()
				.add(at(i - 1))
				.multiplyScalar(0.5)
				.sub(at(i));
		} else d = i ? dirs[i - 1].clone() : v(1, 0, 0);
		d.addScaledVector(tangent, -d.dot(tangent));
		if (d.lengthSq() < 1e-7) d = tangent.clone().cross(v(0, 0, 1));
		d.normalize();
		if (i && d.dot(dirs[i - 1]) < 0) d.negate();
		dirs.push(d);
		widths.push(
			ss[i] === "H"
				? 1.45
				: ss[i] === "E"
					? ss[i + 1] === "E"
						? 1.28
						: 1.85
					: 0.39,
		);
	}
	const pos = [],
		norm = [],
		ix = [];
	for (let j = 0; j <= last * segments; j++) {
		const r = j / segments,
			i = Math.min(Math.floor(r), last - 1),
			f = r - i,
			t = r / last;
		const p = curve.getPoint(t),
			tan = curve.getTangent(t);
		let dir = mix(dirs[i], dirs[i + 1], f);
		const up = tan.clone().cross(dir).normalize();
		dir = up.clone().cross(tan).normalize();
		const width = T.MathUtils.lerp(widths[i], widths[i + 1], f);
		const thick = width > 0.45 ? 0.27 : 0.39;

		for (let k = 0; k < sides; k++) {
			const theta = (2 * Math.PI * k) / sides,
				c = Math.cos(theta),
				s = Math.sin(theta);
			const q = p
				.clone()
				.addScaledVector(dir, width * c)
				.addScaledVector(up, thick * s);
			const n = v()
				.addScaledVector(dir, c / width)
				.addScaledVector(up, s / thick)
				.normalize();
			pos.push(q.x, q.y, q.z);
			norm.push(n.x, n.y, n.z);

			const a = j * sides + k,
				b = j * sides + ((k + 1) % sides);
			if (j > 0) ix.push(a - sides, b - sides, b, b, a, a - sides);
		}
	}
	const g = new T.BufferGeometry();
	g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
	g.setAttribute("normal", new T.Float32BufferAttribute(norm, 3));
	g.setIndex(ix);
	return g;
}
export function createViewer(stage: HTMLElement) {
	const canvas = stage.querySelector("canvas");
	if (!canvas) throw Error("Missing drawing area");
	const gl = canvas.getContext("webgl2", { alpha: true, antialias: true });
	const renderer = gl
		? new T.WebGLRenderer({ canvas, context: gl, alpha: true, antialias: true })
		: null;
	const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
	if (!renderer) {
		canvas.hidden = true;
		stage.append(svg);
		svg.setAttribute("tabindex", "0");
		svg.setAttribute(
			"aria-label",
			canvas.getAttribute("aria-label") ?? "Protein structures",
		);
	}
	const surface = renderer ? canvas : svg;
	const scene = new T.Scene();
	const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 2500);
	camera.position.z = 1200;
	scene.add(new T.HemisphereLight(0xfffaf4, 0xdbdfef, 1.65));
	for (const [x, y, z, i] of [
		[-4, 7, 4, 2.15],
		[2, 1, -4, 2.2],
		[4, -3, 2, 0.48],
	]) {
		const sun = new T.DirectionalLight(0xffffff, i);
		sun.position.set(x, y, z);
		scene.add(sun);
	}
	const orientation = new T.Quaternion();
	const initial = new T.Quaternion();
	const meshes = [0, 1].map(() => {
		const group = new T.Group();
		const mesh = new T.Mesh(
			new T.BufferGeometry(),
			new T.MeshStandardMaterial({ roughness: 0.48, side: T.DoubleSide }),
		);
		const marker = new T.Mesh(
			new T.SphereGeometry(1, 20, 18),
			new T.MeshStandardMaterial({ color: 0xffcd41, emissive: 0x704500 }),
		);
		const sign = new T.Mesh(
			new T.RingGeometry(1.35, 1.75, 32),
			new T.MeshBasicMaterial({ depthTest: false, transparent: true }),
		);
		sign.renderOrder = 3;
		marker.renderOrder = 2;
		marker.material.depthTest = false;
		marker.material.transparent = true;
		marker.add(sign);
		group.add(mesh, marker);
		scene.add(group);
		return {
			group,
			mesh,
			marker,
			sign,
			points: [] as T.Vector3[],
			center: v(),
		};
	});
	let fraction = 0,
		goal = 0,
		zoom = 1,
		splitRadius = 1,
		togetherRadius = 1,
		width = 0,
		height = 0;
	function color() {
		const style = getComputedStyle(stage);
		meshes.forEach(({ mesh, sign }, i) => {
			mesh.material.color.set(style.getPropertyValue(i ? "--b" : "--a").trim());
			sign.material.color.set(style.getPropertyValue("--ink").trim());
		});
	}
	function fallback() {
		const pieces: { z: number; d: string }[] = [];
		for (const { group, marker, mesh, points } of meshes) {
			const screen = (point: T.Vector3) =>
				point
					.clone()
					.applyQuaternion(group.quaternion)
					.multiplyScalar(group.scale.x)
					.add(group.position);
			const tint = mesh.material.color.getStyle();
			const coords = points.map(screen);
			for (let j = 1; j < coords.length; j++) {
				const a = coords[j - 1],
					b = coords[j];
				pieces.push({
					z: a.z + b.z,
					d:
						'<path d="M' +
						a.x +
						" " +
						-a.y +
						"L" +
						b.x +
						" " +
						-b.y +
						'" stroke="' +
						tint +
						'" stroke-width="' +
						Math.max(2, group.scale.x * 1.5) +
						'"/>',
				});
			}
			if (marker.visible) {
				const p = screen(marker.position);
				pieces.push({
					z: Infinity,
					d:
						'<circle cx="' +
						p.x +
						'" cy="' +
						-p.y +
						'" r="5" fill="#ffcd41" stroke="currentColor"/>',
				});
			}
		}
		svg.setAttribute(
			"viewBox",
			[-width / 2, -height / 2, width, height].join(" "),
		);
		svg.innerHTML =
			'<g stroke-linecap="round">' +
			pieces
				.sort((a, b) => a.z - b.z)
				.map((p) => p.d)
				.join("") +
			"</g>";
	}
	function draw() {
		if (!width || !height || !meshes[0].points.length) return;
		const split = Math.min(width * 0.24, height * 0.475) / splitRadius;
		const together = (Math.min(width, height) * 0.49) / togetherRadius;
		const scale = T.MathUtils.lerp(split, together, fraction) * zoom;
		meshes.forEach(({ group, center, marker, sign }, i) => {
			group.quaternion.copy(orientation);
			group.scale.setScalar(scale);
			group.position
				.copy(center)
				.applyQuaternion(orientation)
				.multiplyScalar(scale * fraction);
			group.position.x += (i - 0.5) * 0.5 * width * (1 - fraction);
			sign.quaternion.copy(orientation).invert();
			marker.scale.setScalar(clamp(scale * 1.12, 3.3, 6.4) / scale);
		});
		if (renderer) renderer.render(scene, camera);
		else fallback();
	}
	function size() {
		width = stage.clientWidth;
		height = stage.clientHeight;
		renderer?.setPixelRatio(Math.min(2.5, window.devicePixelRatio));
		renderer?.setSize(width, height, false);
		Object.assign(camera, {
			left: -width / 2,
			right: width / 2,
			top: height / 2,
			bottom: -height / 2,
		});
		camera.updateProjectionMatrix();
		draw();
	}
	new ResizeObserver(size).observe(stage);
	new MutationObserver(() => {
		color();
		draw();
	}).observe(document.documentElement, {
		attributes: true,
		attributeFilter: ["data-theme"],
	});
	function reset() {
		zoom = 1;
		orientation.copy(initial);
		draw();
	}
	function load(a: Chain, b: Chain, fit: Fit, reverse: boolean) {
		// Fits map the earlier chain into the later chain's frame. Keep the left chain fixed.
		const rotation = new T.Matrix3().set(
			...(fit[1] as [
				number,
				number,
				number,
				number,
				number,
				number,
				number,
				number,
				number,
			]),
		);
		const delta = v(...fit[2]);
		if (!reverse) {
			rotation.transpose();
			delta.applyMatrix3(rotation).negate();
		}
		initial.setFromEuler(new T.Euler(-0.28, 0.22, -0.28));
		if (a.id === "4DC7" && b.id === "3N0D") {
			// Look down the axis of the beta propeller in the different-folds example.
			initial.setFromUnitVectors(
				v(0.7363, -0.664, -0.1303).normalize(),
				v(0, 0, 1),
			);
		}
		splitRadius = 0;
		togetherRadius = 0;
		[a, b].forEach((chain, i) => {
			const m = meshes[i];
			m.marker.visible = false;
			m.points = chain.points.map((p) => v(...p));
			if (i) for (const p of m.points) p.applyMatrix3(rotation);
			m.center.copy(delta).multiplyScalar(i - 0.5);
			for (const p of m.points) {
				const projected = p.clone().applyQuaternion(initial);
				splitRadius = Math.max(
					splitRadius,
					Math.abs(projected.x) + 1.6,
					Math.abs(projected.y) + 1.6,
					p.length() * 0.82,
				);
				togetherRadius = Math.max(
					togetherRadius,
					Math.abs(projected.add(m.center.clone().applyQuaternion(initial)).x) +
						1.7,
					Math.abs(projected.y) + 1.7,
					p.clone().add(m.center).length() * 0.82,
				);
			}
			m.mesh.geometry.dispose();
			if (renderer) m.mesh.geometry = ribbon(m.points, chain.ss);
		});
		color();
		reset();
		size();
	}
	function highlight(indices: number[]) {
		meshes.forEach(({ marker, points }, i) => {
			marker.visible = indices[i] >= 0;
			if (marker.visible) marker.position.copy(points[indices[i]]);
		});
		draw();
	}
	let raf = 0;
	function overlay(value: boolean) {
		cancelAnimationFrame(raf);
		goal = value ? 1 : 0;
		if (fraction === goal) return;
		const from = fraction,
			start = performance.now();
		const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
		function animate(now: number) {
			const t = reduced ? 1 : clamp((now - start) / 550, 0, 1);
			fraction = from + (goal - from) * t * t * (3 - 2 * t);
			draw();
			if (t < 1) raf = requestAnimationFrame(animate);
		}
		raf = requestAnimationFrame(animate);
	}
	function rotate(dx: number, dy: number) {
		orientation
			.premultiply(
				new T.Quaternion().setFromEuler(new T.Euler(dy * 0.012, dx * 0.012, 0)),
			)
			.normalize();
		draw();
	}
	function magnify(factor: number) {
		zoom = clamp(zoom * factor, 0.5, 3.5);
		draw();
	}
	let pointer = -1,
		x = 0,
		y = 0;
	surface.onpointerdown = (e) => {
		if (!e.isPrimary) return;
		pointer = e.pointerId;
		surface.setPointerCapture(pointer);
		x = e.clientX;
		y = e.clientY;
	};
	surface.onpointermove = (e) => {
		if (e.pointerId !== pointer) return;
		rotate(e.clientX - x, e.clientY - y);
		x = e.clientX;
		y = e.clientY;
	};
	surface.onlostpointercapture = () => {
		pointer = -1;
	};
	surface.onkeydown = (e) => {
		if (e.key.startsWith("Arrow"))
			rotate(
				e.key === "ArrowLeft" ? -12 : e.key === "ArrowRight" ? 12 : 0,
				e.key === "ArrowUp" ? -12 : e.key === "ArrowDown" ? 12 : 0,
			);
		else if (e.key === "+" || e.key === "=") magnify(1.2);
		else if (e.key === "-") magnify(1 / 1.2);
		else return;
		e.preventDefault();
	};
	return { load, overlay, reset, highlight, magnify };
}

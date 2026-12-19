const definitions = [
	[
		"AlphaFold predicts how [proteins] fold using patterns in related [sequences].",
	],
	[
		"Proteins are|[polymers] made of [amino acids].",
		"A sequence lists the|[residues] in a [chain].",
	],
	[
		"A polymer is a chain of|[monomers] linked by [covalent bonds].",
		"An amino acid has a|[backbone] and a [side chain].",
	],
	[
		"A monomer is a type of|[molecule] used in [polymerization].",
		"A covalent bond involves|[electrons] shared by [atoms].",
	],
	[
		"A molecule consists of|[atoms] joined by [chemical bonds].",
		"Polymerization links|[monomers] through [reactions].",
	],
	[
		"An atom consists of a|[nucleus] surrounded by [electrons].",
		"Chemical bonds hold|[atoms] or [ions] together.",
	],
	[
		"A nucleus contains|[protons] and usually [neutrons].",
		"Electrons are [particles]|with negative [charge].",
	],
	[
		"A proton is made of|[quarks] bound by the [strong force].",
		"Neutrons are [particles]|with no net [charge].",
	],
	[
		"Quarks are tiny|[particles] with [fractional charge].",
		"The strong force binds|[quarks] via [gluons].",
	],
];

export const duration = 30;
const beats = [0, 5.37, 9.48, 13.04];
while (beats.length <= definitions.length) {
	const end = beats.length - 1;
	beats.push(beats[end] + (beats[end] - beats[end - 1]) * 0.72);
}
const pullback = beats[definitions.length];
const overview = pullback + 2.36;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (t: number) => Math.max(0, Math.min(1, t));
function ramp(t: number, start: number, end: number) {
	const u = clamp((t - start) / (end - start));
	return u * u * (3 - 2 * u);
}
const pace = (d: number) =>
	d < 3 ? (d === 2 ? 0.95 : 1) : (beats[d + 1] - beats[d]) / 3.32;
type Point = { x: number; y: number };
const blend = (a: Point, b: Point, t: number) => ({
	x: mix(a.x, b.x, t),
	y: mix(a.y, b.y, t),
});

export function createScene(
	c: CanvasRenderingContext2D,
	w: number,
	h: number,
	style: CSSStyleDeclaration,
) {
	const color = (key: string) => style.getPropertyValue(key).trim();
	const text = style.color,
		red = color("--unknown"),
		gold = color("--path"),
		branch = color("--branch"),
		paper = color("--bg");
	const small = w < 540;
	const family = style.fontFamily;
	const font = (size: number, italic = false) =>
		`${(italic ? "italic " : "") + size}px ${family}`;
	const width = (s: string) => c.measureText(s).width;
	const dx = w * 0.25,
		dy = h * 0.49;
	const levels = [0.134, 0.301, 0.44, 0.56, 0.66, 0.746, 0.817, 0.879, 0.93];
	const margin = small ? 68 : 78;
	const span = w - margin - 9;
	function diagram(d: number, i: number) {
		return {
			x: d ? margin + (span * (i + 0.5)) / 2 ** d : w / 2,
			y: levels[d] * h,
		};
	}

	// Side by side, the branches need more line breaks than a centered parent.
	function typeset(source: string, root: boolean, paired: boolean) {
		let size = root ? 21 : paired ? 16 : 18;
		const limit = paired ? w * 0.465 : w * 0.96;
		c.font = font(size);
		const lines: string[] = [];
		const plain = (s: string) => s.replace(/[[\]]/g, "");
		if (root && small) {
			lines.push(
				"AlphaFold predicts how",
				"[proteins] fold using patterns in",
				"related [sequences].",
			);
		} else if (paired && small) {
			let line = "";
			for (const token of source
				.replaceAll("|", " ")
				.match(/\[[^\]]+\][.,]?|\S+/g) ?? []) {
				if (line && width(plain(`${line} ${token}`)) > limit) {
					lines.push(line);
					line = "";
				}
				line += line ? ` ${token}` : token;
			}
			lines.push(line);
		} else lines.push(...source.split("|"));
		size *= Math.min(1, limit / Math.max(...lines.map((l) => width(plain(l)))));
		c.font = font(size);
		const words: (Point & { word: string; mark: number })[] = [];
		const marks: (Point & { width: number; term: string })[] = [];
		for (const [row, line] of lines.entries()) {
			const y = size * (0.33 + 1.24 * (row - (lines.length - 1) / 2));
			let x = -width(plain(line)) * 0.5;
			if (root && row === 2) x += 1.45 * size;
			for (const match of line.matchAll(/\[([^\]]+)\]|[^\s[]+|\s+/g)) {
				const word = match[1] || match[0];
				if (match[1])
					marks.push({
						x: x + width(word) / 2,
						y: y + size * 0.23,
						width: width(word),
						term: word,
					});
				if (word.trim())
					words.push({ word, x, y, mark: match[1] ? marks.length - 1 : -1 });
				x += width(word);
			}
		}
		return { size, words, marks, half: lines.length * size * 0.62 };
	}
	const nodes = definitions.map((pair, d) =>
		pair.map((sentence, i) => {
			const wide = typeset(sentence, d === 0, false);
			const compact = d ? typeset(sentence, false, true) : wide;
			const reflow = compact.words.some(
				(word, j) =>
					Math.abs(word.y / compact.size - wide.words[j].y / wide.size) > 0.01,
			);
			return { d, i, wide, compact, reflow };
		}),
	);

	function dot(p: Point, r: number, fill: string) {
		c.beginPath();
		c.arc(p.x, p.y, r, 0, Math.PI * 2);
		c.fillStyle = fill;
		c.fill();
	}
	function label(
		s: string,
		p: Point,
		size: number,
		fill: string,
		align: CanvasTextAlign = "center",
	) {
		c.font = font(size, true);
		c.fillStyle = fill;
		c.textAlign = align;
		c.fillText(s, p.x, p.y);
	}
	// Subdivide a cubic so the tip of each growing branch follows its exact path.
	function curve(
		a: Point,
		b: Point,
		l: Point,
		r: Point,
		t: number,
		stroke: string,
		weight: number,
	) {
		const ab = blend(a, b, t),
			bc = blend(b, l, t),
			cd = blend(l, r, t);
		const m = blend(ab, bc, t),
			tip = blend(m, blend(bc, cd, t), t);
		c.strokeStyle = stroke;
		c.lineWidth = weight;
		c.beginPath();
		c.moveTo(a.x, a.y);
		c.bezierCurveTo(ab.x, ab.y, m.x, m.y, tip.x, tip.y);
		c.stroke();
		return tip;
	}
	function edge(a: Point, b: Point, t: number, stroke: string, weight: number) {
		return curve(
			a,
			{ x: a.x, y: mix(a.y, b.y, 0.44) },
			{ x: b.x, y: mix(a.y, b.y, 0.58) },
			b,
			t,
			stroke,
			weight,
		);
	}
	function arrow(a: Point, b: Point, t: number, ink: string) {
		if (t <= 0) return;
		curve(
			a,
			{ x: mix(a.x, b.x, 0.7), y: a.y },
			{ x: b.x, y: a.y },
			b,
			t,
			ink,
			1.1,
		);
		const head = 8 * ramp(t, 0.82, 1);
		c.beginPath();
		c.moveTo(b.x - head * 0.5, b.y + head);
		c.lineTo(b.x, b.y);
		c.lineTo(b.x + head * 0.5, b.y + head);
		c.stroke();
	}

	function frame(t: number) {
		const warp = ramp(t - overview, -0.8, 1.76);
		const u = clamp((t - pullback) / (overview - pullback));
		const pull = 1 - (1 - u) ** 2 * (1 + 0.55 * u);
		let depth = 0;
		for (let d = 1; d < definitions.length; d++) {
			depth += ramp(
				t,
				beats[d],
				beats[d] + (1.23 + 0.14 * Math.max(0, d - 3)) * pace(d),
			);
		}
		const zoom = Math.min(0.22, w / (dx * 10.5));
		const scale = mix(1, zoom, pull);
		const ox = mix(
			w / 2 + Math.max(0, depth - 1) * dx,
			w / 2 + dx * 3.6 * zoom,
			pull,
		);
		const oy = mix(
			mix(h * 0.4, h * 0.235, clamp(depth)) - Math.max(0, depth - 1) * dy,
			h * 0.07,
			pull,
		);
		return nodes.map((row) =>
			row.map((node) => {
				const { d, i, wide, compact } = node;
				const position = {
					x: ox + (2 * i - d) * dx * scale,
					y: oy + d * dy * scale,
				};
				const center = blend(position, diagram(d, i), warp);
				const expand = i
					? 0
					: node.reflow
						? ramp(depth - d, 0.37, 0.64)
						: ramp(depth - d, 0.18, 0.9);
				const size = mix(compact.size, wide.size, expand);
				const k = mix(scale, d ? 0.09 : small ? 0.87 : 0.89, warp);
				const marks = compact.marks.map((m, j) => {
					const point = blend(m, wide.marks[j], expand);
					return {
						x: center.x + point.x * k,
						y: center.y + point.y * k,
						width: mix(m.width, wide.marks[j].width, expand) * k,
					};
				});
				const half = mix(compact.half, wide.half, expand);
				const tip = {
					x: center.x,
					y: center.y - (half + 6) * k * (1 - ramp(warp, 0.05, 0.78)),
				};
				const focus = i
					? (1 -
							0.24 *
								ramp(t, beats[d] + 1.85 * pace(d), beats[d] + 2.5 * pace(d))) *
						(1 - ramp(depth - d, 0.2, 0.82))
					: 1;
				const opacity = mix(
					focus,
					i ? 0.65 : 1,
					ramp(t - pullback, 0.16, 2.16),
				);
				return { ...node, k, center, marks, expand, size, tip, opacity };
			}),
		);
	}
	type Node = ReturnType<typeof frame>[number][number];

	function sentence(n: Node, t: number, warp: number) {
		const { d, i, center, k, expand, compact, wide } = n;
		const speed = pace(d);
		const enter = d ? beats[d] + speed * (1.21 + i * 0.15) : 0;
		if (t < enter || n.opacity < 0.001 || (d && warp > 0.65)) return;
		const visible = n.opacity * (d ? 1 - ramp(warp, 0.04, 0.64) : 1);
		const highlight = n.marks.map((_, j) =>
			d
				? ramp(
						t,
						beats[d] + (1.91 + i * 0.17 + j * 0.15) * speed,
						beats[d] + (2.38 + i * 0.17 + j * 0.15) * speed,
					)
				: ramp(t, 2.82, 3.26),
		);
		c.save();
		c.translate(center.x, center.y);
		const scale = (k * n.size) / compact.size;
		c.scale(n.reflow ? k : scale, n.reflow ? k : scale);
		function write(block: typeof compact, alpha: number) {
			if (alpha <= 0) return;
			c.font = font(block.size);
			c.textAlign = "left";
			for (const [j, word] of block.words.entries()) {
				const start =
					enter + ((d ? 0.48 * speed : 1.2) * j) / block.words.length;
				const a = ramp(t, start, start + (d ? 0.38 * speed : 0.52));
				const y = word.y + 4 * (1 - a);
				const lit = highlight[word.mark] ?? 0;
				c.fillStyle = text;
				c.globalAlpha = alpha * a * (1 - lit);
				c.fillText(word.word, word.x, y);
				if (lit > 0) {
					c.fillStyle = red;
					c.globalAlpha = alpha * a * lit;
					c.fillText(word.word, word.x, y);
				}
			}
		}
		if (n.reflow) {
			write(compact, visible * (1 - ramp(expand, 0, 0.6)));
			write(wide, visible * ramp(expand, 0.4, 1));
		} else write(compact, visible);
		c.restore();
		for (const [j, m] of n.marks.entries()) {
			if (!highlight[j]) continue;
			const a = { x: m.x - m.width / 2, y: m.y },
				b = { x: m.x + m.width / 2, y: m.y };
			c.globalAlpha = visible * highlight[j];
			edge(a, b, highlight[j], red, 1.15 * k);
			if (!j && !i && d < definitions.length - 1) {
				c.globalAlpha *= ramp(
					t,
					beats[d + 1],
					beats[d + 1] + 0.66 * pace(d + 1),
				);
				edge(a, b, 1, gold, 1.5 * k);
			}
		}
		c.globalAlpha = 1;
	}
	function branches(rows: Node[][], t: number, warp: number) {
		for (let d = 1; d < rows.length; d++)
			for (const child of rows[d]) {
				const { i, tip, opacity } = child;
				const parent = rows[d - 1][0];
				const progress = ramp(
					t,
					beats[d] + (0.45 + i * 0.16) * pace(d),
					beats[d] + (1.33 + i * 0.16) * pace(d),
				);
				if (!progress || !opacity) continue;
				c.globalAlpha = i ? 0.68 * opacity : 0.96;
				const start = blend(
					parent.marks[i],
					parent.center,
					d === 1 ? 0 : ramp(warp, 0.15, 0.74),
				);
				const end = edge(start, tip, progress, i ? branch : gold, i ? 1 : 1.55);
				if (!i && progress < 1) {
					c.save();
					c.shadowColor = gold;
					c.shadowBlur = 6;
					dot(end, 2.7, gold);
					c.restore();
				} else dot(end, i ? 1.4 : 2, i ? branch : gold);
			}
		c.globalAlpha = 1;
	}

	function annotations(rows: Node[][], t: number) {
		if (t >= 2.66 && t < 5.49) {
			c.globalAlpha = ramp(t, 2.66, 3.06) * (1 - ramp(t, 5.06, 5.49));
			const [first, second] = rows[0][0].marks;
			const x = small ? w / 2 : (first.x + second.x) / 2;
			const y = second.y + (small ? 74 : 62);
			label("Don’t know what these mean.", { x, y }, small ? 16 : 17, text);
			for (const [i, m] of [first, second].entries()) {
				arrow(
					{ x: x + (i ? 1 : -1) * (small ? 25 : 67), y: y - 22 },
					{ x: m.x, y: m.y + 6 },
					ramp(t, 3.07, 3.73),
					text,
				);
			}
		}
		const step = t - beats[2];
		if (step > 1.19 && step < 3.74) {
			c.globalAlpha = ramp(step, 1.19, 1.64) * (1 - ramp(step, 3.28, 3.74));
			const a = rows[1][0].marks[0],
				b = rows[2][0].tip;
			const anchor = {
				x: small ? w / 2 : (a.x + b.x) / 2 - 70,
				y: (a.y + b.y) / 2 - 19,
			};
			if (small) {
				label("Depth-first", anchor, 14, gold);
				anchor.y += 15;
				label("search", anchor, 14, gold);
			} else label("Depth-first search", anchor, 16, gold);
			const q = ramp(step, 1.28, 2.12);
			const direction = small ? -1 : 1;
			const tip = {
				x: mix(a.x, b.x, small ? 0.71 : 0.49) - 7 * direction,
				y: anchor.y + 20,
			};
			curve(
				{ x: anchor.x, y: anchor.y + 8 },
				{ x: anchor.x + 4 * direction, y: tip.y + 7 },
				{ x: tip.x - 9 * direction, y: tip.y + 2 },
				tip,
				q,
				gold,
				1.2,
			);
			if (q > 0.85) {
				c.beginPath();
				c.moveTo(tip.x - 6 * direction, tip.y - 3);
				c.lineTo(tip.x, tip.y);
				c.lineTo(tip.x - 4 * direction, tip.y + 6);
				c.stroke();
			}
		}
		c.globalAlpha = 1;
	}

	function tree(rows: Node[][], t: number, warp: number) {
		const alpha = ramp(warp, 0.07, 0.88);
		if (!alpha) return;
		for (let d = 1; d < rows.length; d++) {
			const count = 2 ** d;
			for (let i = 2; i < count; i++) {
				const start = overview + 0.72 + d * 0.402 + (i / count) * 0.22;
				const q = ramp(t, start, start + 0.397);
				if (!q) continue;
				const parent = i >> 1;
				const from =
					parent === 1 ? rows[d - 1][1].center : diagram(d - 1, parent);
				const to = diagram(d, i);
				c.globalAlpha = alpha * (d >= 7 ? 0.44 : 0.72);
				edge(from, to, q, branch, Math.max(0.45, 1.12 - 0.08 * d));
				c.globalAlpha = alpha * ramp(q, 0.7, 1);
				const radius = Math.max(0.55, 3.35 - d * 0.35);
				dot(to, radius, d === 8 ? red : branch);
				if (d < 6) dot(to, radius * 0.57, paper);
			}
			const [left, right] = rows[d];
			c.globalAlpha = alpha;
			dot(right.center, 2.3, d === 8 ? red : branch);
			if (d < 8) dot(right.center, 1.2, paper);
			dot(left.center, 3.9, paper);
			dot(left.center, 2.7, gold);
			c.globalAlpha =
				alpha * ramp(t - overview, 1.27 + d * 0.08, 1.86 + d * 0.08);
			label(
				rows[d - 1][0].wide.marks[0].term,
				{ x: left.center.x - 7, y: left.center.y + 4 },
				small ? 13 : 15,
				text,
				"right",
			);
		}
		c.globalAlpha = 1;
	}

	return (t: number) => {
		c.clearRect(0, 0, w, h);
		c.lineCap = "round";
		c.lineJoin = "round";
		const warp = ramp(t - overview, -0.8, 1.76);
		const rows = frame(t);
		branches(rows, t, warp);
		for (const row of rows) for (const node of row) sentence(node, t, warp);
		annotations(rows, t);
		tree(rows, t, warp);
	};
}

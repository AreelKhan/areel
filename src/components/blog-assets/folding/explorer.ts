import { align, index, scores, structures } from "./data";

function showScore(container: HTMLElement, score: number) {
	const value = score.toFixed(4);
	const rounded = Number(value);
	const rating =
		rounded >= 0.75
			? "very similar"
			: rounded >= 0.5
				? "similar"
				: rounded >= 0.25
					? "dissimilar"
					: "very dissimilar";
	const number = document.createElement("span");
	number.className = "num";
	number.textContent = value;
	const label = document.createElement("span");
	label.className = "rating";
	label.textContent = `(${rating})`;
	container.replaceChildren(number, " ", label);
}

export function start() {
	const element = document.getElementById("compare");
	if (!element) return;
	const root = element;
	const one = <T extends HTMLElement = HTMLElement>(
		q: string,
		parent: HTMLElement = root,
	) => {
		const el = parent.querySelector<T>(q);
		if (!el) throw new Error(`Missing control ${q}`);
		return el;
	};
	const many = <T extends HTMLElement = HTMLElement>(q: string) =>
		Array.from(root.querySelectorAll<T>(q));
	const back = one<HTMLAnchorElement>("#back-chart");
	const status = one(".status");
	const comparison = one(".comparison");
	const empty = one(".empty");
	const picks = many<HTMLButtonElement>(".pick");
	const examples = many<HTMLButtonElement>(".choices button");
	let selected = ["3C7Y", "3CDR"];
	let ready = false;
	let redraw = () => {};
	const reduced = matchMedia("(prefers-reduced-motion: reduce)");
	function choose(ids?: string[], from?: string) {
		const pair = ids?.join(" ");
		for (const ex of examples) {
			ex.setAttribute("aria-pressed", String(ex.dataset.pair === pair));
		}
		back.hidden = !from;
		empty.hidden = !!ids;
		comparison.hidden = !ids;
		if (!ids) return;
		selected = ids;
		if (from) back.href = `#${from}`;
		if (ready) redraw();
		if (from) {
			root.scrollIntoView({
				block: "center",
				behavior: reduced.matches ? "instant" : "smooth",
			});
			root
				.querySelector<HTMLElement>("#structures [tabindex]:not([hidden])")
				?.focus({ preventScroll: true });
		}
	}
	window.addEventListener("inspect-fold", (e) => {
		const { a, b, from } = (e as CustomEvent).detail;
		choose([a, b], from);
		observer.disconnect();
		init();
	});
	for (const ex of examples)
		ex.onclick = () => choose(ex.dataset.pair?.split(" "));
	const observer = new IntersectionObserver(
		(entries) => {
			if (entries[0].isIntersecting) {
				observer.disconnect();
				init();
			}
		},
		{ rootMargin: "950px" },
	);
	observer.observe(root);
	let loading = false;
	async function init() {
		if (loading || ready) return;
		loading = true;
		try {
			const [{ createViewer }, { chains, fits }, table] = await Promise.all([
				import("./ribbons"),
				structures(),
				scores,
			]);
			const view = createViewer(one("#structures"));
			const num = chains.length;
			const locate = (s: string) => table.ids.indexOf(s);
			const getScore = (i: number, j: number) => table.scores[index(num, i, j)];
			const dialog = one<HTMLDialogElement>("dialog");
			const search = one<HTMLInputElement>("input");
			const sort = one<HTMLButtonElement>(".sort");
			const list = one(".results");
			let side = 0,
				ascending = false;
			function populate() {
				const other = selected[1 - side];
				const reference = locate(other);
				const filter = search.value.trim().toLowerCase();
				const choices = chains
					.map((chain, i) => ({
						...chain,
						score: i === reference ? 1 : getScore(i, reference)[0],
					}))
					.filter(
						(c) =>
							c.id !== other &&
							`${c.id} ${c.name}`.toLowerCase().includes(filter),
					)
					.sort((a, b) => (ascending ? 1 : -1) * (a.score - b.score));
				sort.textContent = ascending
					? "Sorted by increasing similarity ↑"
					: "Sorted by decreasing similarity ↓";
				const rows = choices.map((c) => {
					const btn = document.createElement("button");
					const name = document.createElement("span");
					name.textContent = c.name;
					const value = document.createElement("span");
					value.className = "score";
					showScore(value, c.score);
					value.style.setProperty(
						"--score",
						`${((c.score + 0.2) / 1.2) * 100}%`,
					);
					btn.append(name, value);
					btn.setAttribute("aria-current", String(c.id === selected[side]));
					btn.onclick = () => {
						dialog.close();
						choose(side ? [other, c.id] : [c.id, other]);
					};
					return btn;
				});
				list.replaceChildren(...rows);
				if (!rows.length) list.textContent = "No matching proteins.";
				list.scrollTop = 0;
			}
			for (const [i, button] of picks.entries()) {
				button.disabled = false;
				button.onclick = () => {
					side = i;
					search.value = "";
					ascending = false;
					populate();
					dialog.showModal();
					search.focus();
				};
			}
			search.oninput = populate;
			search.onkeydown = (e) => {
				if (e.key === "Enter") list.querySelector("button")?.click();
			};
			sort.onclick = () => {
				ascending = !ascending;
				populate();
			};
			one(".close").onclick = () => dialog.close();
			dialog.onclick = (e) => {
				if (e.target !== dialog) return;
				const rect = dialog.getBoundingClientRect();
				if (
					e.clientX < rect.left ||
					e.clientX > rect.right ||
					e.clientY < rect.top ||
					e.clientY > rect.bottom
				)
					dialog.close();
			};
			function split(overlay: boolean) {
				one("#split").setAttribute("aria-pressed", String(!overlay));
				one("#overlay").setAttribute("aria-pressed", String(overlay));
				view.overlay(overlay);
			}
			one("#split").onclick = () => split(false);
			one("#overlay").onclick = () => split(true);
			const [out, inside, reset] = many(".zoom button");
			out.onclick = () => view.magnify(1 / 1.22);
			inside.onclick = () => view.magnify(1.22);
			reset.onclick = () => view.reset();

			const pan = one(".pan"),
				track = one(".map"),
				port = one(".window");
			function refresh() {
				if (!pan.scrollWidth) return;
				port.style.left = `${(pan.scrollLeft / pan.scrollWidth) * 100}%`;
				port.style.width = `${(pan.clientWidth / pan.scrollWidth) * 100}%`;
			}
			pan.onscroll = refresh;
			new ResizeObserver(refresh).observe(pan);
			function scroll(e: PointerEvent) {
				pan.scrollLeft =
					((e.clientX - track.getBoundingClientRect().left) /
						track.clientWidth) *
						pan.scrollWidth -
					pan.clientWidth / 2;
			}
			track.onpointerdown = (e) => {
				track.setPointerCapture(e.pointerId);
				scroll(e);
			};
			track.onpointermove = (e) => {
				if (track.hasPointerCapture(e.pointerId)) scroll(e);
			};

			function sequences(rows: string[]) {
				const n = rows[0].length;
				const offsets = rows.map((row) => {
					let pos = 0;
					return Array.from(row, (l) => (l === "-" ? -1 : pos++));
				});
				const lines = rows.map(() => document.createElement("div"));
				const columns: number[] = [];
				const bars = one(".bars");
				const ruler = document.createElement("div");
				ruler.className = "ruler";
				const strip = document.createElement("div");
				strip.className = "strip";
				strip.append(ruler, ...lines);
				let selectedIndex = -1;
				function point(j: number) {
					if (j === selectedIndex) return;
					const active = offsets.map((line, i) => {
						const letters = lines[i].children;
						letters[selectedIndex]?.classList.remove("selected");
						letters[j].classList.add("selected");
						return line[j];
					});
					selectedIndex = j;
					view.highlight(active);
				}
				bars.replaceChildren();
				lines.forEach((l) => {
					l.className = "line";
				});
				for (let j = 0; j < n; j++) {
					const different = rows[0][j] !== rows[1][j];
					if (different) columns.push(j);
					const tick = document.createElement("span");
					if (j === 0 || j % 10 === 9) tick.textContent = String(j + 1);
					ruler.append(tick);
					const bar = document.createElement("span");
					if (different) bar.className = "diff";
					bars.append(bar);
					lines.forEach((line, i) => {
						const letter = document.createElement("span");
						letter.textContent = rows[i][j];
						if (different) letter.className = "changed";
						letter.onclick = () => point(j);
						letter.onpointerenter = (e) => {
							if (e.pointerType === "mouse" && e.buttons === 0) point(j);
						};
						line.append(letter);
					});
				}
				pan.replaceChildren(strip);
				const jump = one<HTMLButtonElement>(".jump");
				function reveal(j: number) {
					point(j);
					pan.scrollLeft =
						lines[0].children[j].getBoundingClientRect().left -
						pan.getBoundingClientRect().left +
						pan.scrollLeft -
						pan.clientWidth / 2 +
						8;
					refresh();
				}
				const first =
					columns.find((j) => !rows.some((s) => s[j] === "-")) ?? columns[0];
				jump.textContent =
					columns.length === 1
						? `Difference at ${first + 1}`
						: "Next difference →";
				jump.onclick = () =>
					reveal(columns.find((j) => j > selectedIndex) ?? columns[0]);
				pan.onkeydown = (e) => {
					if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
						e.preventDefault();
						reveal(
							Math.max(
								0,
								Math.min(
									n - 1,
									selectedIndex + (e.key === "ArrowLeft" ? -1 : 1),
								),
							),
						);
					}
				};
				reveal(first);
			}
			redraw = () => {
				const [i, j] = selected.map(locate);
				const ix = index(num, i, j);
				const pair = [chains[i], chains[j]];
				const [s, t] = table.scores[ix];
				const fit = fits[ix];
				const links = many<HTMLAnchorElement>(".chain-links a");
				pair.forEach((c, k) => {
					const button = picks[k];
					one(".name", button).textContent = c.name;
					button.title = `Change ${c.name}`;
					links[k].href = `https://www.rcsb.org/structure/${c.id}`;
					links[k].setAttribute(
						"aria-label",
						`Open ${c.name} in the Protein Data Bank`,
					);
				});
				many(".scores output").forEach((el, k) => {
					showScore(el, [s, t][k]);
				});
				const [left, right] = many(".track div");
				left.style.width = `${((s + 0.2) / 1.2) * 100}%`;
				right.style.width = `${100 * t}%`;
				const rows = align(
					chains[Math.min(i, j)].seq,
					chains[Math.max(i, j)].seq,
					fit[0],
				);
				split(false);
				view.load(pair[0], pair[1], fit, i > j);
				sequences(i > j ? rows.reverse() : rows);
				status.hidden = true;
			};
			redraw();
			ready = true;
		} catch (err) {
			console.error(err);
			status.hidden = false;
			status.textContent = "Couldn’t load the structures. ";
			const retry = document.createElement("button");
			retry.textContent = "Try again";
			retry.onclick = () => {
				status.textContent = "Loading…";
				init();
			};
			status.append(retry);
		} finally {
			loading = false;
		}
	}
}

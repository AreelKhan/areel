interface PlaybackOptions {
	loopAfter?: number;
	draw: (seconds: number, started: boolean, seeking: boolean) => void;
}

export function setupPlayback(
	root: HTMLElement,
	{ loopAfter, draw }: PlaybackOptions,
) {
	const button = root.querySelector("button")!;
	const duration = Number(button.dataset.duration);
	const label = button.dataset.label;
	const scrub = root.querySelector<HTMLElement>(".scrub")!;
	let started = false;
	let elapsed = 0;
	let paused = true;
	let inView = false;
	let frame = 0;
	let previous = 0;
	let dragging = false;
	let second = -1;
	const render = (seeking = false) => {
		const shown = Math.min(elapsed, duration);
		draw(elapsed, started, seeking);
		scrub.style.setProperty("--p", String(shown / duration));
		// Screen readers announce every change to a focused slider, so only once a second.
		if (Math.floor(shown) !== second) {
			second = Math.floor(shown);
			scrub.setAttribute("aria-valuenow", String(second));
			scrub.setAttribute("aria-valuetext", `${second} of ${duration} seconds`);
		}
	};
	const update = () => {
		cancelAnimationFrame(frame);
		const ended = paused && elapsed >= duration;
		button.dataset.state = !started
			? "ready"
			: ended
				? "ended"
				: paused
					? "paused"
					: "running";
		const action = !started
			? "Play"
			: ended
				? "Replay"
				: paused
					? "Resume"
					: "Pause";
		button.setAttribute("aria-label", action + " " + label + " animation");
		if (paused || dragging || !inView || document.hidden) return;
		previous = performance.now();
		frame = requestAnimationFrame(tick);
	};

	const tick = (now: number) => {
		elapsed += Math.max(0, now - previous) / 1000;
		previous = now;
		if (loopAfter !== undefined) {
			if (elapsed >= duration + loopAfter) elapsed = 0;
		} else if (elapsed >= duration) {
			elapsed = duration;
			paused = true;
			render();
			update();
			return;
		}
		render();
		frame = requestAnimationFrame(tick);
	};

	const toggle = () => {
		if (!started) started = true;
		else if (paused && elapsed >= duration) elapsed = 0;
		paused = !paused;
		render(true);
		update();
	};
	const seek = (seconds: number) => {
		started = true;
		elapsed = Math.max(0, Math.min(duration, seconds));
		render(true);
		update();
	};
	const pointer = (event: PointerEvent) => {
		const { left, width } = scrub.getBoundingClientRect();
		seek(((event.clientX - left) / width) * duration);
	};
	const grab = (event: PointerEvent) => {
		if (event.button) return;
		scrub.setPointerCapture(event.pointerId);
		scrub.dataset.dragging = "";
		dragging = true;
		pointer(event);
	};
	const drag = (event: PointerEvent) => {
		if (dragging) pointer(event);
	};
	const release = () => {
		if (!dragging) return;
		dragging = false;
		delete scrub.dataset.dragging;
		update();
	};
	const steps: Record<string, number> = {
		ArrowLeft: -1,
		ArrowDown: -1,
		ArrowRight: 1,
		ArrowUp: 1,
		PageDown: -5,
		PageUp: 5,
	};
	const key = (event: KeyboardEvent) => {
		const shown = Math.min(elapsed, duration);
		if (event.key === "Home") seek(0);
		else if (event.key === "End") seek(duration);
		else if (event.key in steps) seek(shown + steps[event.key]);
		else return;
		event.preventDefault();
	};
	const visibility = new IntersectionObserver(
		([entry]) => {
			inView = entry.intersectionRatio >= 0.25;
			update();
		},
		{ threshold: [0, 0.25, 1] },
	);
	button.hidden = false;
	scrub.hidden = false;
	scrub.setAttribute("aria-valuemin", "0");
	scrub.setAttribute("aria-valuemax", String(duration));
	render();
	update();
	visibility.observe(root);
	button.addEventListener("click", toggle);
	const listening = new AbortController();
	const { signal } = listening;
	scrub.addEventListener("pointerdown", grab, { signal });
	scrub.addEventListener("pointermove", drag, { signal });
	scrub.addEventListener("pointerup", release, { signal });
	scrub.addEventListener("pointercancel", release, { signal });
	scrub.addEventListener("lostpointercapture", release, { signal });
	scrub.addEventListener("keydown", key, { signal });
	document.addEventListener("visibilitychange", update);
	return {
		render,
		destroy() {
			cancelAnimationFrame(frame);
			visibility.disconnect();
			button.removeEventListener("click", toggle);
			listening.abort();
			document.removeEventListener("visibilitychange", update);
		},
	};
}

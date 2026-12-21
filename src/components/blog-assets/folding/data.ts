export type Scores = { ids: string[]; t4: number; scores: [number, number][] };
export type Vec = [number, number, number];
export type Chain = {
	id: string;
	name: string;
	points: Vec[];
	seq: string;
	ss: string;
};
export type Fit = [number[], number[], Vec];
export type Structures = { chains: Chain[]; fits: Fit[] };
const root = `${import.meta.env.BASE_URL.replace(/\/$/, "")}/data/folding/`;
async function load<T>(name: string): Promise<T> {
	const response = await fetch(`${root + name}.json`);
	if (!response.ok) throw Error(`Cannot load ${name}`);
	return response.json();
}
export const scores = load<Scores>("scores");
export const structures = () => load<Structures>("structures");
// Each row of the upper triangle stores one fewer pair than the last.
export function index(n: number, i: number, j: number) {
	const a = Math.min(i, j),
		b = Math.max(i, j);
	return (a * (2 * n - a - 1)) / 2 + b - a - 1;
}
// Positive steps consume both strings, negative ones consume only A, 0 then n consumes n of B.
export function align(a: string, b: string, steps: number[]) {
	let x = "",
		y = "",
		p = 0,
		q = 0;
	for (let k = 0; k < steps.length; k++) {
		const step = steps[k];
		const size = step === 0 ? steps[++k] : Math.abs(step);
		if (step === 0) x += "-".repeat(size);
		else {
			x += a.slice(p, p + size);
			p += size;
		}
		if (step < 0) y += "-".repeat(size);
		else {
			y += b.slice(q, q + size);
			q += size;
		}
	}
	return [x, y];
}

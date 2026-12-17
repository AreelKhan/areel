// @ts-check

import mdx from "@astrojs/mdx";
import { defineConfig } from "astro/config";
import rehypeKatex from "rehype-katex";
import remarkMath from "remark-math";

// https://astro.build/config
export default defineConfig({
	site: "https://areelkhan.github.io",
	base: "/areel",
	// These pages were folded into the home page; keep old links working.
	redirects: {
		"/writings": "/areel/#writings",
		"/contact": "/areel/#elsewhere",
		"/projects": "/areel/",
		"/projects/wt": "/areel/",
		"/projects/medchat": "/areel/",
	},
	integrations: [
		mdx({
			remarkPlugins: [remarkMath],
			rehypePlugins: [rehypeKatex],
		}),
	],
});

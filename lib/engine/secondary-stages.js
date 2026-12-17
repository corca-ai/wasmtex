import { stripTexComments as e } from "./tex-comments.js";
//#region src/engine/secondary-stages.ts
var t = /\\@newglossary\{[^}]*\}\{([^}]*)\}\{([^}]*)\}\{([^}]*)\}/g, n = /\\@istfilename\{([^}]*)\}/, r = /\\@glsorder\{letter\}/, i = /\\newindex\*?\s*(?:\[[^\]]*\]\s*)?\{[^}]*\}\s*\{([^}]+)\}\s*\{([^}]+)\}/g, a = /\\makeindex\s*\[([^\]]*)\]/g, o = /\\makeindex\s*\{([^}]+)\}/g, s = /\\newcites\s*\{([^}]+)\}/g, c = /^\\@input\{([^}]+)\.aux\}/gm, l = /\\usepackage\[[^\]]*\b(?:xindy|texindy|truexindy)\b[^\]]*\]\{imakeidx\}/, u = /\\(?:makenomenclature|makeglossaries|newcites|newindex)\b|\\makeindex\s*[[{]/;
function d(e) {
	return !e.startsWith("/") && !e.split("/").includes("..");
}
function f(t) {
	return t.some((t) => u.test(t) && u.test(e(t)));
}
function p(e, t) {
	return RegExp(`(?:^|,)\\s*${t}\\s*=\\s*(\\{[^}]*\\}|[^,]*)`).exec(e)?.[1]?.replace(/^\{|\}$/g, "").trim();
}
function m(e) {
	let t = p(e, "name");
	if (!t || /^(?:xindy|texindy|truexindy)$/.test(p(e, "program") ?? "")) return null;
	let n = p(e, "options") ?? "", r = /(?:^|\s)-s\s*(\S+)/.exec(n)?.[1], i = r && !/\.\w+$/.test(r) ? `${r}.ist` : r;
	return {
		input: `${t}.idx`,
		output: `${t}.ind`,
		...i ? { style: i } : {},
		.../(?:^|\s)-l(?:\s|$)/.test(n) ? { letterOrder: !0 } : {}
	};
}
function h(e, i) {
	let a = n.exec(i)?.[1];
	if (!a || a.endsWith(".xdy")) return [];
	let o = r.test(i);
	return [...i.matchAll(t)].map(([, t, n, r]) => ({
		input: `${e}.${r}`,
		output: `${e}.${n}`,
		style: a,
		log: `${e}.${t}`,
		...o ? { letterOrder: o } : {}
	}));
}
function g(t, n, r) {
	let i = h(t, r);
	n.some((e) => /\\(?:makenomenclature|newindex|makeindex)/.test(e)) && _(i, t, n.map(e).join("\n"));
	let a = i.filter((e) => d(e.input) && d(e.output));
	return [...new Map(a.map((e) => [e.output, e])).values()];
}
function _(e, t, n) {
	/\\makenomenclature\b/.test(n) && e.push({
		input: `${t}.nlo`,
		output: `${t}.nls`,
		style: "nomencl.ist",
		log: `${t}.nlg`
	});
	for (let [, r, a] of n.matchAll(i)) e.push({
		input: `${t}.${r}`,
		output: `${t}.${a}`
	});
	if (!l.test(n)) for (let [, t] of n.matchAll(a)) {
		let n = m(t ?? "");
		n && e.push(n);
	}
	for (let [, t] of n.matchAll(o)) e.push({
		input: `${t}.idx`,
		output: `${t}.ind`
	});
}
function v(t, n) {
	if (!t.some((e) => e.includes("\\newcites") || e.includes("chapterbib"))) return [];
	let r = t.map(e).join("\n"), i = [...r.matchAll(s)].flatMap(([, e]) => (e ?? "").split(",").map((e) => e.trim()));
	return /\\usepackage(?:\[[^\]]*\])?\{[^}]*\bchapterbib\b/.test(r) && i.push(...[...n.matchAll(c)].map(([, e]) => e ?? "")), [...new Set(i.filter((e) => e && d(e)))];
}
function y(t) {
	return t.some((t) => (t.includes("bibunit") || t.includes("bibliographyunit")) && /\\begin\{bibunit\}|\\bibliographyunit\b/.test(e(t)));
}
//#endregion
export { f as opensListInPreamble, v as secondaryAuxBases, g as secondaryIndexJobs, y as usesBibunits };

import { BIBTEX_STAGE as e } from "./backend-registry.js";
import { stripTexComments as t } from "./tex-comments.js";
//#region src/engine/bibliography-backend.ts
function n(e, n) {
	let r = [];
	for (let i of t(e).matchAll(/\\(?:usepackage|RequirePackage)\s*(?:\[([^\]]*)\]\s*)?\{([^}]*)\}|\\PassOptionsToPackage\s*\{([^}]*)\}\s*\{([^}]*)\}/g)) if ((i[2] ?? i[4]).split(",").some((e) => e.trim() === n)) if (i[4] !== void 0) r.push(i[3]);
	else return [...r, i[1] ?? ""].join(",");
	return null;
}
function r(e) {
	return /(?:^|\n)\\abx@aux@/.test(e) && !/\\bibdata\s*\{/.test(e);
}
function i(e) {
	let r = t(e);
	return n(r, "biblatex") === null ? /\\bibliography\b/.test(r) || /\\bibliographystyle\b/.test(r) || /\\begin\s*\{thebibliography\}/.test(r) ? "bibtex" : "none" : "biblatex";
}
var a = e;
function o(e, t) {
	let n = e.match(/\\bibstyle\{([^}]+)\}/);
	if (!n) return null;
	let r = n[1], i = r.endsWith(".bst") ? r : `${r}.bst`, a = t(i);
	return a == null ? null : {
		path: i,
		content: a
	};
}
async function s(t, n) {
	let r = t?.resolve(e);
	return !r || r.location !== "server" ? null : r.run(n);
}
function c(e) {
	return /(?:^|,)\s*backend\s*=\s*\{?\s*bibtex\s*\}?\s*(?:,|$)/.test(n(e, "biblatex") ?? "") ? "bibtex" : "biber";
}
function l(e) {
	return /\bsorting\s*=\s*none\b/.test(t(e)) ? "none" : "nty";
}
function u(e) {
	return [...e.matchAll(/<bcf:citekey\b[^>]*>([^<]*)<\/bcf:citekey>/g)].map((e) => e[1].trim()).filter(Boolean);
}
function d(e) {
	return `${(e.author ?? "").toLowerCase()} ${(e.title ?? "").toLowerCase()} ${e.year ?? ""}`;
}
function f(e) {
	return e.split(/\s+and\s+/).map((e) => e.trim()).filter(Boolean).map((e) => {
		let t = e.indexOf(",");
		if (t >= 0) return {
			family: e.slice(0, t).trim(),
			given: e.slice(t + 1).trim()
		};
		let n = e.lastIndexOf(" ");
		return n >= 0 ? {
			family: e.slice(n + 1).trim(),
			given: e.slice(0, n).trim()
		} : {
			family: e,
			given: ""
		};
	});
}
function p(e, t) {
	let n = 0;
	for (; t - 1 - n >= 0 && e[t - 1 - n] === "\\";) n++;
	return n % 2 == 1;
}
function m(e) {
	let t = /* @__PURE__ */ new Set(), n = [];
	for (let r = 0; r < e.length; r++) {
		let i = e[r];
		i !== "{" && i !== "}" || p(e, r) || (i === "{" ? n.push(r) : n.length > 0 ? n.pop() : t.add(r));
	}
	for (let e of n) t.add(e);
	if (t.size === 0) return e;
	let r = "";
	for (let n = 0; n < e.length; n++) t.has(n) || (r += e[n]);
	return r;
}
function h(e) {
	return m(e).replace(/(\\*)([&%#])/g, (e, t, n) => t.length % 2 == 0 ? `${t}\\${n}` : `${t}${n}`);
}
function g(e) {
	let t = f(e), n = t.map((e) => `    {{}{family={${h(e.family)}},given={${h(e.given)}},}}%`).join("\n");
	return `  \\name{author}{${t.length}}{}{%\n${n}\n  }`;
}
function _(e) {
	let t = [`\\entry{${h(e.key)}}{${h(e.type)}}{}{}`];
	e.author && t.push(g(e.author), "  \\field{labelnamesource}{author}"), e.title && t.push("  \\field{labeltitlesource}{title}"), e.year && t.push("  \\field{labeldatesource}{year}");
	for (let n of [
		"title",
		"year",
		"journal"
	]) {
		let r = e[n];
		r && t.push(`  \\field{${n === "journal" ? "journaltitle" : n}}{${h(r)}}`);
	}
	return t.push("\\endentry"), t.join("\n");
}
function v(e) {
	for (let t of (e.bcf ?? "").matchAll(/<bcf:datalist\b([^>]*)>/g)) {
		let e = t[1];
		if (!/\bsection="0"/.test(e) || !/\btype="entry"/.test(e)) continue;
		let n = e.match(/\bname="([^"]+)"/)?.[1];
		if (n) return {
			name: n,
			sort: /\bsortingtemplatename="none"/.test(e) ? "none" : "nty"
		};
	}
	let t = e.sort ?? "nty";
	return {
		name: `${t}/global//global/global/global`,
		sort: t
	};
}
function y(e) {
	let t = v(e), n = new Map(e.entries.map((e) => [e.key, e])), r = [...new Set(e.citedKeys)].map((e) => n.get(e)).filter((e) => !!e);
	t.sort !== "none" && r.sort((e, t) => {
		let n = d(e), r = d(t);
		return n < r ? -1 : +(n > r);
	});
	let i = r.map(_).join("\n");
	return [
		"% $ biblatex auxiliary file $",
		"% $ biblatex bbl format version 3.3 $",
		"\\refsection{0}",
		`\\datalist[entry]{${h(t.name)}}`,
		i,
		"\\enddatalist",
		"\\endrefsection",
		"\\endinput",
		""
	].join("\n");
}
var b = {
	id: "biblatex-lite",
	generateBbl: y
};
function x(e = [], t) {
	return e.find((e) => e.id === t) ?? e[0] ?? b;
}
//#endregion
export { a as BIBLIOGRAPHY_STAGE, e as BIBTEX_STAGE, b as biblatexLiteBackend, c as detectBiblatexBackend, l as detectBiblatexSort, i as detectBibliographyMode, y as generateBiblatexBbl, r as isBiberAuxiliary, n as latexPackageOptions, u as parseBcfCitedKeys, o as resolveBstFile, s as runRemoteBibliography, x as selectBiblatexBackend };

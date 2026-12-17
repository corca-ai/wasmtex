import { stripTexComments as e } from "./tex-comments.js";
import { documentStart as t } from "./preamble-utils.js";
//#region src/engine/tikz-externalization.ts
var n = "wasmtex-figure", r = "_preamble", i = "\\begin{document}";
function a(n, r = t(n)) {
	let i = e(r >= 0 ? n.slice(0, r) : n);
	return /\\tikzexternalize\b/.test(i);
}
function o(n, r = t(n)) {
	let i = e(r >= 0 ? n.slice(0, r) : n);
	return /\\(?:usepackage|RequirePackage)\s*(?:\[[^\]]*\])?\s*\{[^}]*\b(?:tikz|pgfplots)\b[^}]*\}/.test(i);
}
function s(e) {
	let t = /^\s*%\s*!WASMTEX\s+tikz-externali[sz]ation\s*[=:]\s*(off|document|auto)\b/im.exec(e);
	return t ? t[1].toLowerCase() : null;
}
function c(e, n = "document") {
	let r = s(e) ?? n;
	if (r === "off") return null;
	let i = t(e);
	return i < 0 ? null : a(e, i) ? "document" : r === "auto" && o(e, i) ? "inject" : null;
}
function l(e, n) {
	let r = t(e);
	if (r < 0) return e;
	let a = e.slice(0, r), o = e.slice(r + 16);
	return n === "inject" ? `${a}\\usetikzlibrary{external}\\tikzexternalize[mode=list and make]${i}${o}` : `${a}${i}\\tikzset{external/mode=list and make}${o}`;
}
function u(e, r, a, o) {
	let s = l(e, r), c = t(s);
	return c < 0 ? s : `\\def\\tikzexternalrealjob{${a}}\\def\\jobname{${n}}${s.slice(0, c)}${i}\\def\\pgfactualjobname{${o}}${s.slice(c + 16)}`;
}
function d(e) {
	if (!e) return [];
	let t = /* @__PURE__ */ new Set(), n = [];
	for (let r of e.split("\n")) {
		let e = r.trim();
		!e || t.has(e) || /[\s\\{}]/.test(e) || (t.add(e), n.push(e));
	}
	return n;
}
function f(e) {
	if (!e) return null;
	let t = /\\tikzexternallastkey\s*\{([^}]*)\}/.exec(e);
	return t && t[1].trim() || null;
}
function p(e, t) {
	let n = Math.max(1, Math.min(3, Math.max(2, e ?? 2) - 1));
	return t !== void 0 && t <= 4 ? 1 : n;
}
function m(t) {
	let n = 0;
	for (let r of t) {
		let t = e(r);
		n += t.match(/\\begin\s*\{tikzpicture\}|\\tikz\s*[[{]/g)?.length ?? 0;
	}
	return n;
}
function h(t) {
	for (let n of t) if (/\\(?:foreach|pgfplotsforeachungrouped|pgfplotsinvokeforeach)\b/.test(e(n))) return !0;
	return !1;
}
function g(t, n) {
	let r = [...n], i = e(t);
	if (/\\documentclass\s*(?:\[[^\]]*\])?\s*\{beamer\}/.test(i)) return "beamer";
	for (let t of r) {
		let n = e(t);
		if (/remember\s+picture|(?:\[|,)\s*overlay\s*(?:,|\]|=)|current\s+page|\\tikzmark\b|\\usetikzlibrary\s*\{[^}]*\btikzmark\b/.test(n)) return "remember-picture";
		if (/\\(?:re)?newenvironment\s*\*?\s*\{[^}]*\}(?:\s*\[[^\]]*\])*\s*\{[^{}]*\\begin\s*\{tikzpicture\}/.test(n) || /\\NewDocumentEnvironment\s*\{[^}]*\}\s*\{[^}]*\}\s*\{[^{}]*\\begin\s*\{tikzpicture\}/.test(n) || /\\(?:re)?newcommand\s*\*?\s*\{?\\[A-Za-z@]+\}?(?:\s*\[[^\]]*\])*\s*\{[^{}]*\\begin\s*\{tikzpicture\}/.test(n)) return "wrapped-environment";
	}
	return m(r) < 3 && !h(r) ? "too-few-pictures" : null;
}
//#endregion
export { n as FIGURE_JOBNAME, r as PREAMBLE_SNAPSHOT_JOBNAME, m as countPictures, p as defaultFigureWorkers, g as detectAutoBlocker, c as detectTikzExternalization, s as documentExternalizationMode, a as documentExternalizes, u as figureJobSource, t as findBeginDocument, h as hasPictureLoops, o as loadsTikz, l as mainJobSource, d as parseFigureList, f as parseFigureMd5 };

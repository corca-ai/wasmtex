import { BIBTEX_STAGE as e } from "./backend-registry.js";
import { readBalancedGroup as t } from "../lsp/balanced-group.js";
import { indexGroupEnds as n } from "../lsp/group-index.js";
import { stripTexComments as r } from "./tex-comments.js";
//#region src/engine/bibliography-backend.ts
function i(e, t) {
	for (; /\s/.test(e[t] ?? "");) t++;
	return t;
}
function a(e, t, n, r) {
	let a = i(e, t), o = a, s;
	if (e[a] === (n ? "{" : "[")) {
		if (s = r(a), s === void 0) return null;
		a = i(e, s + 1);
	} else if (n) return null;
	if (e[a] !== "{") return null;
	let c = r(a);
	return c === void 0 ? null : {
		options: s === void 0 ? "" : e.slice(o + 1, s),
		names: e.slice(a + 1, c),
		end: c + 1
	};
}
function o(e, i) {
	let o = r(e), s = null, c = (e) => {
		if (s) return s.get(e);
		let n = t(o, e);
		return n.closed ? n.contentEnd : void 0;
	}, l = [], u = /\\(usepackage|RequirePackage|PassOptionsToPackage)\b/g;
	for (let e = u.exec(o); e; e = u.exec(o)) {
		let t = e[1] === "PassOptionsToPackage", r = a(o, u.lastIndex, t, c);
		if (!r) {
			s ??= n(o);
			continue;
		}
		if (u.lastIndex = r.end, r.names.split(",").some((e) => e.trim() === i)) if (t) l.push(r.options);
		else return [...l, r.options].join(",");
	}
	return null;
}
function s(e) {
	return /(?:^|\n)\\abx@aux@/.test(e) && !/\\bibdata\s*\{/.test(e);
}
function c(e) {
	let t = r(e);
	return o(t, "biblatex") === null ? /\\bibliography\b/.test(t) || /\\bibliographystyle\b/.test(t) || /\\begin\s*\{thebibliography\}/.test(t) ? "bibtex" : "none" : "biblatex";
}
var l = e;
function u(e, t) {
	let n = e.match(/\\bibstyle\{([^}]+)\}/);
	if (!n) return null;
	let r = n[1], i = r.endsWith(".bst") ? r : `${r}.bst`, a = t(i);
	return a == null ? null : {
		path: i,
		content: a
	};
}
async function d(t, n) {
	let r = t?.resolve(e);
	return !r || r.location !== "server" ? null : r.run(n);
}
function f(e) {
	return (o(e, "biblatex") ?? "").split(",").some((e) => {
		let t = e.indexOf("=");
		if (t < 0 || e.slice(0, t).trim() !== "backend") return !1;
		let n = e.slice(t + 1).trim();
		return n.startsWith("{") && n.endsWith("}") && (n = n.slice(1, -1).trim()), n === "bibtex";
	}) ? "bibtex" : "biber";
}
function p(e) {
	return /\bsorting\s*=\s*none\b/.test(r(e)) ? "none" : "nty";
}
function m(e) {
	return [...e.matchAll(/<bcf:citekey\b[^<>]*>([^<]*)<\/bcf:citekey>/g)].map((e) => g(e[1]).trim()).filter(Boolean);
}
var h = /* @__PURE__ */ new Map([
	["amp", "&"],
	["lt", "<"],
	["gt", ">"],
	["quot", "\""],
	["apos", "'"]
]);
function g(e) {
	return e.replace(/&(?:#x([\da-fA-F]+)|#(\d+)|(amp|lt|gt|quot|apos));/g, (e, t, n, r) => {
		if (r) return h.get(r) ?? e;
		let i = Number.parseInt(t ?? n, t ? 16 : 10);
		return i > 0 && i <= 1114111 && !(i >= 55296 && i <= 57343) ? String.fromCodePoint(i) : e;
	});
}
function _(e) {
	return `${(e.author ?? "").toLowerCase()} ${(e.title ?? "").toLowerCase()} ${e.year ?? ""}`;
}
function v(e) {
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
function y(e, t) {
	let n = 0;
	for (; t - 1 - n >= 0 && e[t - 1 - n] === "\\";) n++;
	return n % 2 == 1;
}
function b(e) {
	let t = /* @__PURE__ */ new Set(), n = [];
	for (let r = 0; r < e.length; r++) {
		let i = e[r];
		i !== "{" && i !== "}" || y(e, r) || (i === "{" ? n.push(r) : n.length > 0 ? n.pop() : t.add(r));
	}
	for (let e of n) t.add(e);
	if (t.size === 0) return e;
	let r = "";
	for (let n = 0; n < e.length; n++) t.has(n) || (r += e[n]);
	return r;
}
function x(e, t = "field") {
	return b(e).replace(/(\\*)([&%#])/g, (e, n, r) => t === "key" && r === "&" ? e : n.length % 2 == 0 ? `${n}\\${r}` : `${n}${r}`);
}
function S(e) {
	let t = v(e), n = t.map((e) => `    {{}{family={${x(e.family)}},given={${x(e.given)}},}}%`).join("\n");
	return `  \\name{author}{${t.length}}{}{%\n${n}\n  }`;
}
function C(e) {
	let t = [`\\entry{${x(e.key, "key")}}{${x(e.type)}}{}{}`];
	e.author && t.push(S(e.author), "  \\field{labelnamesource}{author}"), e.title && t.push("  \\field{labeltitlesource}{title}"), e.year && t.push("  \\field{labeldatesource}{year}");
	for (let n of [
		"title",
		"year",
		"journal"
	]) {
		let r = e[n];
		r && t.push(`  \\field{${n === "journal" ? "journaltitle" : n}}{${x(r)}}`);
	}
	return t.push("\\endentry"), t.join("\n");
}
function w(e) {
	for (let t of (e.bcf ?? "").matchAll(/<bcf:datalist\b([^<>]*)>/g)) {
		let e = t[1];
		if (!/\bsection="0"/.test(e) || !/\btype="entry"/.test(e)) continue;
		let n = e.match(/\bname="([^"]+)"/)?.[1];
		if (!n) continue;
		let r = /\bsortingtemplatename="none"/.test(e) ? "none" : "nty";
		return {
			name: g(n),
			sort: r
		};
	}
	let t = e.sort ?? "nty";
	return {
		name: `${t}/global//global/global/global`,
		sort: t
	};
}
function T(e) {
	let t = w(e), n = new Map(e.entries.map((e) => [e.key, e])), r = [...new Set(e.citedKeys)].map((e) => n.get(e)).filter((e) => !!e);
	t.sort !== "none" && r.sort((e, t) => {
		let n = _(e), r = _(t);
		return n < r ? -1 : +(n > r);
	});
	let i = r.map(C).join("\n");
	return [
		"% $ biblatex auxiliary file $",
		"% $ biblatex bbl format version 3.3 $",
		"\\refsection{0}",
		`\\datalist[entry]{${x(t.name, "key")}}`,
		i,
		"\\enddatalist",
		"\\endrefsection",
		"\\endinput",
		""
	].join("\n");
}
var E = {
	id: "biblatex-lite",
	generateBbl: T
};
function D(e = [], t) {
	return e.find((e) => e.id === t) ?? e[0] ?? E;
}
//#endregion
export { l as BIBLIOGRAPHY_STAGE, e as BIBTEX_STAGE, E as biblatexLiteBackend, f as detectBiblatexBackend, p as detectBiblatexSort, c as detectBibliographyMode, T as generateBiblatexBbl, s as isBiberAuxiliary, o as latexPackageOptions, m as parseBcfCitedKeys, u as resolveBstFile, d as runRemoteBibliography, D as selectBiblatexBackend };

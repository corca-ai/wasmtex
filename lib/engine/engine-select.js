import { stripTexComments as e } from "./tex-comments.js";
import { extractPreamble as t } from "./preamble-utils.js";
//#region src/engine/engine-select.ts
var n = /(?:^|[^\\])(?:\\\\)*%\s*!\s*(?:TEX\s+)?(?:TS-)?(?:program|engine)\s*=\s*([A-Za-z]+)/i, r = /* @__PURE__ */ new Set([
	"luacode",
	"luatextra",
	"luatexbase",
	"luatex85",
	"luaotfload",
	"lua-ul",
	"luamplib",
	"luacolor",
	"luatexja",
	"luatexja-fontspec",
	"luatexja-preset"
]), i = /* @__PURE__ */ new Set([
	"xeCJK",
	"xetexko",
	"xecjk"
]), a = /* @__PURE__ */ new Set([
	"fontspec",
	"unicode-math",
	"xltxtra",
	"xunicode",
	"polyglossia",
	"mathspec"
]);
function o(e) {
	let t = e.toLowerCase();
	return t === "xelatex" || t === "xetex" ? "xelatex" : t === "lualatex" || t === "luatex" || t === "dvilualatex" ? "lualatex" : t === "pdflatex" || t === "latex" || t === "pdftex" || t === "pdf" ? "pdflatex" : null;
}
function s(n) {
	let r = e(t(n)?.preamble ?? n.slice(0, 8192)), i = /(?:^|[^\\])(?:\\\\)*(\\begin\s*\{document\})/.exec(r);
	return i ? r.slice(0, i.index + i[0].length - i[1].length) : r;
}
function c(e) {
	let t = /* @__PURE__ */ new Set();
	for (let n of e.matchAll(/\\(?:usepackage|RequirePackage)\s*(?:\[[^\]]*\])?\s*\{([^}]*)\}/g)) for (let e of (n[1] ?? "").split(",")) {
		let n = e.trim();
		n && t.add(n);
	}
	return t;
}
function l(e, t) {
	for (let n of e) if (t.has(n)) return n;
	return null;
}
var u = /\\(?:setmainfont|setsansfont|setmonofont|newfontface|fontspec)\b/;
function d(e) {
	let t = e.slice(0, 2048).match(n);
	if (t) {
		let e = o(t[1] ?? "");
		if (e) return {
			engine: e,
			reason: `magic comment "% !TEX program = ${t[1]}"`,
			forced: !0
		};
	}
	let d = s(e), f = c(d);
	if (/\\directlua\b/.test(d)) return {
		engine: "lualatex",
		reason: "\\directlua requires LuaTeX",
		forced: !1
	};
	let p = l(f, r);
	if (p) return {
		engine: "lualatex",
		reason: `package "${p}" requires LuaTeX`,
		forced: !1
	};
	let m = l(f, i);
	if (m) return {
		engine: "xelatex",
		reason: `package "${m}" requires XeTeX`,
		forced: !1
	};
	let h = l(f, a);
	return h ? {
		engine: "xelatex",
		reason: `package "${h}" requires a Unicode engine (XeTeX/LuaTeX)`,
		forced: !1
	} : u.test(d) ? {
		engine: "xelatex",
		reason: "fontspec font command requires a Unicode engine",
		forced: !1
	} : {
		engine: "pdflatex",
		reason: "no Unicode-engine requirement detected",
		forced: !1
	};
}
function f(e, t) {
	return t && t !== "auto" ? {
		engine: t,
		reason: `engine forced to ${t} by configuration`,
		forced: !0
	} : d(e);
}
//#endregion
export { d as detectEngine, f as resolveEngine };

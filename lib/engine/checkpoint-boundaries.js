import { activeCommands as e } from "./tex-comments.js";
//#region src/engine/checkpoint-boundaries.ts
function t(t) {
	let n = [];
	return e(t, /%|\\(?:clearpage|cleardoublepage|newpage)\b|\\include[ \t]*\{[^{}%\r\n]+\}/g, (e) => (n.push(e.index + e[0].length), !0)), n;
}
function n(t) {
	let n = /* @__PURE__ */ new Map();
	return e(t, /%|\\(?:include|input|subfile)[ \t]*\{([^{}%\r\n]+)\}/g, (e) => {
		let t = e[1].trim().replace(/\.tex$/, "");
		return n.has(t) || n.set(t, e.index), !0;
	}), n;
}
function r(e, t) {
	if (e === t) return e.length;
	let n = Math.min(e.length, t.length), r = 0, i = 4096;
	for (; r + i <= n && e.slice(r, r + i) === t.slice(r, r + i);) r += i;
	for (; r < n && e.charCodeAt(r) === t.charCodeAt(r);) r++;
	return r;
}
function i(e, t, n = 0) {
	let r = null;
	for (let i of e) i <= t && i >= n && (r === null || i > r) && (r = i);
	return r;
}
function a(e, t) {
	return {
		headText: e.slice(0, t),
		tailText: e.slice(t)
	};
}
function o(e, t) {
	return e.length >= 262144 && t > 1 && t <= 65536 ? [e.slice(0, t - 1), e[t - 1]].join("") : e.slice(0, t);
}
//#endregion
export { o as capturedPrefix, i as chooseBoundary, t as findPageBreaks, r as firstDifference, n as includePositions, a as splitAtBoundary };

import { activeCommands as e } from "./tex-comments.js";
//#region src/engine/preamble-utils.ts
function t(t) {
	let n = -1;
	return e(t, /%|\\begin\{document\}/g, (e) => (n = e.index, !1)), n;
}
function n(e) {
	let n = t(e);
	if (n < 0) return null;
	let r = e.slice(0, n), i = 1;
	for (let e = r.indexOf("\n"); e >= 0; e = r.indexOf("\n", e + 1)) i++;
	return {
		preamble: r,
		body: e.slice(n),
		preambleLineCount: i
	};
}
//#endregion
export { t as documentStart, n as extractPreamble };

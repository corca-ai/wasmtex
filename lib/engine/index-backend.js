import { INDEX_STAGE as e, createJsonTextBackend as t } from "./backend-registry.js";
import { stripTexComments as n } from "./tex-comments.js";
//#region src/engine/index-backend.ts
function r(e) {
	return i([e]);
}
function i(e) {
	let t = !1, r = !1;
	for (let i of e) {
		if (!i.includes("\\makeindex") && !i.includes("\\printindex")) continue;
		let e = n(i);
		if (t ||= /\\makeindex\b/.test(e), r ||= /\\printindex\b/.test(e), t && r) return !0;
	}
	return !1;
}
async function a(t, n) {
	let r = t?.resolve(e);
	return !r || r.location !== "server" ? null : r.run(n);
}
function o(n) {
	return t({
		id: "makeindex",
		stage: e,
		version: n.version,
		endpoint: n.endpoint,
		fetchImpl: n.fetchImpl,
		cacheKey: n.cacheKey
	});
}
//#endregion
export { e as INDEX_STAGE, o as createMakeindexBackend, r as detectIndexUse, i as projectUsesIndex, a as runRemoteIndex };

//#region src/engine/content-cache.ts
var e = class {
	map = /* @__PURE__ */ new Map();
	get(e) {
		return this.map.get(e);
	}
	set(e, t) {
		this.map.set(e, t);
	}
};
function t(e) {
	let t = JSON.stringify(e);
	return t === void 0 ? "undefined" : n(JSON.parse(t));
}
function n(e) {
	if (typeof e != "object" || !e) return JSON.stringify(e) ?? "null";
	if (Array.isArray(e)) return `[${e.map(n).join(",")}]`;
	let t = e;
	return `{${Object.keys(t).sort().map((e) => `${JSON.stringify(e)}:${n(t[e])}`).join(",")}}`;
}
async function r(e) {
	let n = new TextEncoder().encode(t(e)), r = await crypto.subtle.digest("SHA-256", n);
	return Array.from(new Uint8Array(r)).map((e) => e.toString(16).padStart(2, "0")).join("");
}
function i(e, t) {
	return r({
		schema: "wasmtex-tool-cache",
		schemaVersion: 1,
		stage: e.stage ?? null,
		backendId: e.backendId,
		backendVersion: e.backendVersion ?? null,
		backendOptions: e.backendOptions ?? null,
		requestKey: t
	});
}
function a(e, t, n = {}) {
	let a = typeof n == "function" ? { keyOf: n } : n, o = a.keyOf ?? r, s = {
		backendId: e.id,
		stage: a.stage ?? e.stage,
		backendVersion: a.backendVersion ?? e.version,
		backendOptions: a.backendOptions
	};
	return {
		id: `${e.id}+cache`,
		stage: e.stage,
		...s.backendVersion ? { version: s.backendVersion } : {},
		location: e.location,
		async run(n, r) {
			r?.signal?.throwIfAborted();
			let a = await i(s, await o(n)), c = await t.get(a);
			if (r?.signal?.throwIfAborted(), c !== void 0) return c;
			let l = await e.run(n, r);
			return r?.signal?.throwIfAborted(), await t.set(a, l), r?.signal?.throwIfAborted(), l;
		}
	};
}
//#endregion
export { e as MemoryCacheStore, i as backendCacheKey, r as contentKey, a as withCache };

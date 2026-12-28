//#region src/engine/project-text.ts
var e = /* @__PURE__ */ new WeakSet(), t = /* @__PURE__ */ new WeakMap();
function n(n) {
	let r = t.get(n);
	if (r) return r;
	let i = /* @__PURE__ */ new Map();
	for (let e of n.listFiles()) {
		if (!e.endsWith(".tex")) continue;
		let t = n.readFile(e);
		typeof t == "string" && i.set(e, t);
	}
	e.add(i), t.set(n, i);
	let a = n.onChange(() => {
		a(), t.delete(n);
	});
	return i;
}
function r(t, n, r) {
	if (e.has(t) && t.get(n) === r) return t;
	let i = new Map(t);
	return i.set(n, r), i;
}
//#endregion
export { n as projectText, r as snapshotWithMain };

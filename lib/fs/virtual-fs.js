import { DEFAULT_ALGEBRA as e, DEFAULT_ANALYSIS as t, DEFAULT_LINALG as n, DEFAULT_REFS_BIB as r, DEFAULT_TEX as i } from "./default-project.js";
//#region src/fs/virtual-fs.ts
var a = class {
	files = /* @__PURE__ */ new Map();
	listeners = /* @__PURE__ */ new Set();
	constructor(a) {
		a?.empty || (this.writeFile("main.tex", i), this.writeFile("algebra.tex", e), this.writeFile("analysis.tex", t), this.writeFile("linalg.tex", n), this.writeFile("refs.bib", r));
	}
	writeFile(e, t) {
		this.files.set(e, {
			path: e,
			content: t,
			modified: !0
		}), this.notify();
	}
	readFile(e) {
		return this.files.get(e)?.content ?? null;
	}
	deleteFile(e) {
		let t = this.files.delete(e);
		return t && this.notify(), t;
	}
	listFiles() {
		return Array.from(this.files.keys()).sort();
	}
	getFile(e) {
		return this.files.get(e);
	}
	getModifiedFiles() {
		let e = [];
		for (let t of this.files.values()) t.modified && e.push(t);
		return e;
	}
	markSynced(e) {
		for (let t of e ?? this.files.values()) t.modified = !1;
	}
	markAllModified() {
		for (let e of this.files.values()) e.modified = !0;
	}
	onChange(e) {
		let t = { callback: e };
		return this.listeners.add(t), () => {
			this.listeners.delete(t);
		};
	}
	notify() {
		for (let e of [...this.listeners]) this.listeners.has(e) && e.callback();
	}
};
//#endregion
export { a as VirtualFS };

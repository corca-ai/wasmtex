import { normalizeProjectDependencyPath as e } from "./dependency-manifest.js";
import { extractPreamble as t } from "./preamble-utils.js";
import { firstDifference as n, includePositions as r } from "./checkpoint-boundaries.js";
import { editTouchesLabels as i } from "./incremental.js";
//#region src/engine/heap-checkpoints.ts
function a(e, t) {
	return e.length >= 262144 && t > 1 && t <= 65536 ? [e.slice(0, t - 1), e[t - 1]].join("") : e.slice(0, t);
}
function o(e, t) {
	return e.slice(0, t.length) === t;
}
function s(e, t) {
	if (t <= 1) return 0;
	let n = -1;
	for (let r = 1; r < t; r++) if (n = e.indexOf("\n", n + 1), n < 0) return -1;
	return n + 1;
}
function c(e, t) {
	let n = 1, r = Math.min(t, e.length);
	for (let t = 0; t < r; t++) e.charCodeAt(t) === 10 && n++;
	return n;
}
function l(e, t, n = 512, r = !1) {
	let i = u(e);
	if (i === null || t < i + n) return null;
	let a = e.lastIndexOf("\n", Math.min(t, e.length) - 1) + 1;
	if (r && d(e, a)) return c(e, a);
	let o = r ? Math.max(i, e.lastIndexOf("\n", a - 2) + 1) : n === 0 ? i : -1, s = f(e, t, i) ?? o;
	return s < i + n ? null : c(e, s);
}
function u(e) {
	let n = t(e), r = n ? e.indexOf("\n", n.preamble.length) : -1;
	return r < 0 ? null : r + 1;
}
function d(e, t) {
	let n = e.indexOf("\n", t), r = e.slice(t, n < 0 ? void 0 : n);
	return /^\s*\\(?:include|input|subfile)\s*\{[^}\n]+\}\s*(?:%[^\n]*)?$/.test(r);
}
function f(e, t, n) {
	let r = Math.min(t, e.length), i = 0, a = null;
	for (; r > n;) {
		let t = e.lastIndexOf("\n", r - 1);
		if (t < n) break;
		let o = e.lastIndexOf("\n", t - 1);
		if (e.slice(o + 1, t).trim() === "" && (a = t + 1, ++i >= 2)) break;
		r = t;
	}
	return a;
}
var p = class p {
	engine;
	mainFile;
	maxCheckpoints;
	maxBytes;
	minHeadBytes;
	checkpoints = /* @__PURE__ */ new Map();
	last = null;
	lastMain = null;
	seq = 0;
	tick = 0;
	generation = 0;
	constructor(e, t = {}) {
		this.engine = e, this.mainFile = t.mainFile ?? "main.tex", this.maxCheckpoints = t.maxCheckpoints ?? 4, this.maxBytes = t.maxBytes ?? 335544320, this.minHeadBytes = t.minHeadBytes ?? 512, e.setCheckpointBudget?.(this.maxCheckpoints, this.maxBytes);
	}
	get enabled() {
		return this.engine.supportsHeapCheckpoints;
	}
	get resumeRecordsInputs() {
		return this.engine.supportsResumeRecorder === !0;
	}
	get held() {
		return [...this.checkpoints.values()].map((e) => ({
			id: e.id,
			line: e.line,
			bytes: e.bytes
		}));
	}
	cloneForEngine(e, t) {
		let n = new p(e, {
			mainFile: this.mainFile,
			maxCheckpoints: this.maxCheckpoints,
			maxBytes: this.maxBytes,
			minHeadBytes: this.minHeadBytes
		});
		n.last = this.last ? new Map(this.last) : null, n.lastMain = this.lastMain, n.seq = this.seq, n.tick = this.tick;
		for (let [e, r] of this.checkpoints) t && !t.includes(e) || n.checkpoints.set(e, {
			...r,
			inputs: new Map(r.inputs),
			inputPaths: r.inputPaths ? [...r.inputPaths] : null
		});
		return n;
	}
	previewCheckpoint(e, t) {
		if (!(!this.enabled || this.lastMain === null)) return this.findValid(e, t, n(this.lastMain, e))?.id;
	}
	forget(e) {
		this.checkpoints.delete(e);
	}
	previewCheckpointForEdit(e, t, n, r) {
		let i = t.get(n);
		if (!this.enabled || this.lastMain === null || i === void 0 || !Number.isSafeInteger(r) || r < 0 || r > i.length) return;
		if (n === this.mainFile) return this.findValid(e, t, r, void 0, void 0, !0)?.id;
		let a;
		for (let i of this.checkpoints.values()) i.path !== n || i.prefix.length > r || a && i.prefix.length <= a.prefix.length || this.covers(i, e, t, e.length) && (a = i);
		if (a) return a.id;
		let o = this.findValid(e, t, e.length, void 0, (e) => !e.some((e) => m(e) === n));
		return o?.inputsComplete ? o.id : void 0;
	}
	reset() {
		this.generation++, this.checkpoints.clear(), this.last = null, this.lastMain = null, this.engine.dropHeapCheckpoints().catch(() => {});
	}
	invalidateFile(t, n) {
		if (this.generation++, m(t) !== t) {
			this.reset();
			return;
		}
		let r = [];
		for (let [i, a] of this.checkpoints) a.path === t && typeof n == "string" && o(n, a.prefix) || (!a.inputsComplete || !a.inputPaths || !a.inputPaths.some((e) => m(e) === this.mainFile) || a.inputPaths.some((t) => t.replaceAll("\\", "/").split("/").includes("..") && !e(t.trim())) || a.inputPaths.some((e) => m(e) === t)) && (this.checkpoints.delete(i), r.push(i));
		r.length && this.engine.dropHeapCheckpoints(r).catch(() => {});
	}
	armsForFullCompile(e, t, n, r) {
		if (!this.enabled || this.maxCheckpoints < 1) return [];
		let i = this.fullCompileOffsets(e, n), a = [], o = this.armForSecondarySource(e, t, r);
		o && a.push(o);
		let c = /* @__PURE__ */ new Set();
		for (let n of i) {
			if (a.length >= Math.min(this.maxCheckpoints, 64)) break;
			let r = l(e, n, this.engine.supportsLineCheckpoints ? this.effectiveHeadFloor(e, t, n) : this.minHeadBytes, this.engine.supportsLineCheckpoints);
			r === null || c.has(r) || (c.add(r), !this.findValid(e, t, s(e, r) + 1, r) && a.push({
				id: `hc${++this.seq}`,
				line: r
			}));
		}
		return a;
	}
	armForSecondarySource(e, t, n) {
		if (this.engine.supportsFileCheckpoints && n && n.path !== this.mainFile && m(n.path) === n.path && n.path.endsWith(".tex")) {
			let r = t.get(n.path);
			if (r !== void 0 && Number.isSafeInteger(n.offset) && n.offset > 0 && n.offset <= r.length) {
				let i = f(r, n.offset, 0) ?? Math.max(0, r.lastIndexOf("\n", r.lastIndexOf("\n", n.offset - 1) - 1) + 1), a = c(r, i);
				if (![...this.checkpoints.values()].some((r) => r.path === n.path && r.line === a && this.covers(r, e, t, e.length)) && i > 0) return {
					id: `hc${++this.seq}`,
					path: n.path,
					line: a
				};
			}
		}
		return null;
	}
	fullCompileOffsets(e, t) {
		let i = [];
		if (t !== void 0) i.push(t);
		else if (this.lastMain != null) {
			let t = n(this.lastMain, e);
			(t < e.length || this.lastMain !== e) && i.push(t);
		} else i.push(e.length);
		if (this.engine.supportsSharedCheckpoints && this.maxCheckpoints > 1) {
			let t = i[0] ?? e.length, n = this.minHeadBytes === 0 ? u(e) : null;
			n !== null && i.push(n);
			let a = [...r(e).values()].filter((t) => d(e, e.lastIndexOf("\n", t - 1) + 1));
			a.sort((e, n) => Math.abs(e - t) - Math.abs(n - t)), i.push(...a);
		}
		return i;
	}
	effectiveHeadFloor(t, n, i) {
		let a = this.minHeadBytes, o = this.mainFile.slice(0, this.mainFile.lastIndexOf("/") + 1);
		for (let s of r(t.slice(0, i)).keys()) {
			let t = e(`${o}${s}.tex`), r = n.get(`${s}.tex`) ?? (t ? n.get(t) : void 0);
			if (a -= r?.length ?? 0, a <= 0) return 0;
		}
		return a;
	}
	noteFull(e, t, n) {
		this.last = new Map(t), this.last.set(this.mainFile, e), this.lastMain = e;
		let r = this.engine.supportsSharedCheckpoints ? n.heapCheckpointRetention : void 0, i = r && r.ids.length <= this.maxCheckpoints && r.bytes <= this.maxBytes ? new Set(r.ids) : null;
		if (i) for (let e of this.checkpoints.keys()) i.has(e) || this.checkpoints.delete(e);
		for (let r of n.heapCheckpoints ?? []) (!i || i.has(r.id)) && this.remember(e, t, r);
		i || this.enforceBudget();
	}
	async tryResume(e, r, i, a, o) {
		if (!this.enabled || this.lastMain == null || t(this.lastMain)?.preamble !== t(e)?.preamble) return null;
		let s = n(this.lastMain, e), c = this.findValid(e, r, s, void 0, i);
		if (!c) return null;
		c.lastUsed = ++this.tick;
		let l = this.armsForFullCompile(e, r, a, o), u = this.generation, d = await this.engine.compileFromHeapCheckpoint(c.id, l);
		if (u !== this.generation) return null;
		if (!d.pdf) return this.checkpoints.delete(c.id), null;
		let f = !this.changeTouchesLabels(e, r);
		return this.noteFull(e, r, d), {
			result: d,
			final: f,
			checkpointId: c.id
		};
	}
	findValid(e, t, n, r, i, a = !1) {
		let o = null, s = (e) => !!e.path && t.get(e.path) !== this.last?.get(e.path);
		for (let c of this.checkpoints.values()) _(c, r, a) && this.covers(c, e, t, n) && (i && (!c.inputPaths || !i(c.inputPaths)) || h(c, o, s) && (o = c));
		return o;
	}
	covers(e, t, n, r) {
		let i = e.path ? n.get(e.path) : t;
		return i === void 0 || !e.path && e.prefix.length > r || !o(i, e.prefix) || e.path && e.inputs.get(this.mainFile) !== t ? !1 : this.inputsMatch(e, n);
	}
	inputsMatch(e, t) {
		for (let [n, r] of e.inputs) if (t.get(n) !== r) return !1;
		return !0;
	}
	changeTouchesLabels(e, t) {
		if (this.lastMain != null && i(this.lastMain, e)) return !0;
		if (!this.last) return !1;
		for (let [e, n] of t) {
			if (e === this.mainFile) continue;
			let t = this.last.get(e);
			if (t !== void 0 && t !== n && i(t, n)) return !0;
		}
		return !1;
	}
	remember(e, t, n) {
		let r = n.path;
		if (!g(n, this.mainFile)) return;
		let i = r ? t.get(r) : e;
		if (i === void 0) return;
		let o = s(i, n.line);
		if (o < 0) return;
		let c = /* @__PURE__ */ new Map();
		for (let e of n.inputs ?? []) {
			let r = m(e);
			if (!r || r === (n.path ?? this.mainFile)) continue;
			let i = t.get(r);
			i !== void 0 && c.set(r, i);
		}
		this.checkpoints.set(n.id, {
			id: n.id,
			...r ? { path: r } : {},
			line: n.line,
			prefix: a(i, o),
			inputs: c,
			inputPaths: n.inputs ? [...n.inputs] : null,
			inputsComplete: n.inputsComplete === !0,
			bytes: n.bytes,
			lastUsed: ++this.tick
		});
	}
	async enforceBudget() {
		let e = [], t = [...this.checkpoints.values()].sort((e, t) => t.lastUsed - e.lastUsed), n = 0;
		if (t.forEach((t, r) => {
			n += t.bytes, (r >= this.maxCheckpoints || n > this.maxBytes) && e.push(t.id);
		}), e.length !== 0) {
			for (let t of e) this.checkpoints.delete(t);
			await this.engine.dropHeapCheckpoints(e);
		}
	}
};
function m(t) {
	let n = e(t.trim());
	return !n || n.startsWith("__") || n.startsWith(".") ? null : n;
}
function h(e, t, n) {
	return t ? n(e) === n(t) ? !!e.path == !!t.path ? e.path === t.path && e.line > t.line : !e.path : n(e) : !0;
}
function g(e, t) {
	return e.path === void 0 || m(e.path) === e.path && e.path !== t && e.prefixSafe === !0 && e.inputsComplete === !0;
}
function _(e, t, n) {
	return n && e.path ? !1 : t === void 0 || !e.path && e.line === t;
}
//#endregion
export { p as HeapCheckpointCompiler, l as checkpointLineForEdit, c as lineOfOffset, s as lineStartOffset, m as projectPath };

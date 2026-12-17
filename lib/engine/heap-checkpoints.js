import { normalizeProjectDependencyPath as e } from "./dependency-manifest.js";
import { documentStart as t, extractPreamble as n } from "./preamble-utils.js";
import { capturedPrefix as r, firstDifference as i, includePositions as a } from "./checkpoint-boundaries.js";
import { editTouchesLabels as o, projectTouchesLabels as s } from "./incremental.js";
//#region src/engine/heap-checkpoints.ts
function c(e, t) {
	return e.slice(0, t.length) === t;
}
function l(e, t) {
	if (t <= 1) return 0;
	let n = -1;
	for (let r = 1; r < t; r++) if (n = e.indexOf("\n", n + 1), n < 0) return -1;
	return n + 1;
}
function u(e, t) {
	let n = 1, r = Math.min(t, e.length);
	for (let t = e.indexOf("\n"); t >= 0 && t < r; t = e.indexOf("\n", t + 1)) n++;
	return n;
}
function d(e, t, n = 512, r = !1) {
	return f(e, t, n, r, p(e));
}
function f(e, t, n, r, i) {
	if (i === null || t < i + n) return null;
	let a = e.lastIndexOf("\n", Math.min(t, e.length) - 1) + 1;
	if (r && h(e, a)) return u(e, a);
	let o = r ? Math.max(i, e.lastIndexOf("\n", a - 2) + 1) : n === 0 ? i : -1, s = g(e, t, i) ?? o;
	return s < i + n ? null : u(e, s);
}
function p(e) {
	let n = t(e), r = n >= 0 ? e.indexOf("\n", n) : -1;
	return r < 0 ? null : r + 1;
}
function m(e, t, n) {
	let r = [e, t], i = Math.ceil(n.length / 4);
	for (let e = i; e < n.length; e += i) r.push(n[e]);
	return r;
}
function h(e, t) {
	let n = e.indexOf("\n", t), r = e.slice(t, n < 0 ? void 0 : n);
	return /^\s*\\(?:include|input|subfile)\s*\{[^}\n]+\}\s*(?:%[^\n]*)?$/.test(r);
}
function g(e, t, n) {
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
var _ = class t {
	engine;
	mainFile;
	maxCheckpoints;
	maxBytes;
	minHeadBytes;
	checkpoints = /* @__PURE__ */ new Map();
	last = null;
	lastMain = null;
	recentChapters = [];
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
	cloneForEngine(e, n) {
		let r = new t(e, {
			mainFile: this.mainFile,
			maxCheckpoints: this.maxCheckpoints,
			maxBytes: this.maxBytes,
			minHeadBytes: this.minHeadBytes
		});
		r.last = this.last ? new Map(this.last) : null, r.lastMain = this.lastMain, r.recentChapters = [...this.recentChapters], r.seq = this.seq, r.tick = this.tick;
		for (let [e, t] of this.checkpoints) n && !n.includes(e) || r.checkpoints.set(e, {
			...t,
			inputs: new Map(t.inputs),
			inputPaths: t.inputPaths ? [...t.inputPaths] : null
		});
		return r;
	}
	previewCheckpoint(e, t) {
		if (!(!this.enabled || this.lastMain === null)) return this.findValid(e, t, i(this.lastMain, e))?.id;
	}
	forget(e) {
		this.checkpoints.delete(e) && this.generation++;
	}
	previewCheckpointForEdit(e, t, n, r) {
		let i = t.get(n);
		if (!this.enabled || this.lastMain === null || i === void 0 || !Number.isSafeInteger(r) || r < 0 || r > i.length) return;
		if (n === this.mainFile) return this.findValid(e, t, r, void 0, void 0, !0)?.id;
		let a;
		for (let i of this.checkpoints.values()) i.path !== n || i.prefix.length > r || a && i.prefix.length <= a.prefix.length || this.covers(i, e, t, e.length) && (a = i);
		if (a) return a.id;
		let o = this.findValid(e, t, e.length, void 0, (e) => !e.some((e) => v(e) === n));
		return o?.inputsComplete ? o.id : void 0;
	}
	reset() {
		this.generation++, this.checkpoints.clear(), this.recentChapters = [], this.last = null, this.lastMain = null, this.engine.dropHeapCheckpoints().catch(() => {});
	}
	invalidateFile(t, n) {
		if (this.generation++, v(t) !== t) {
			this.reset();
			return;
		}
		let r = [];
		for (let [i, a] of this.checkpoints) a.path === t && typeof n == "string" && c(n, a.prefix) || (!a.inputsComplete || !a.inputPaths || !a.inputPaths.some((e) => v(e) === this.mainFile) || a.inputPaths.some((t) => t.replaceAll("\\", "/").split("/").includes("..") && !e(t.trim())) || a.inputPaths.some((e) => v(e) === t)) && (this.checkpoints.delete(i), r.push(i));
		r.length && this.engine.dropHeapCheckpoints(r).catch(() => {});
	}
	armsForFullCompile(e, t, n, r) {
		if (!this.enabled || this.maxCheckpoints < 1) return [];
		let i = p(e), a = this.fullCompileOffsets(e, t, i, n, r?.path), o = [], s = this.armForSecondarySource(e, t, r);
		s && o.push(s);
		let c = /* @__PURE__ */ new Set();
		for (let n of a) {
			if (o.length >= Math.min(this.maxCheckpoints, 64)) break;
			let r = f(e, n, this.engine.supportsLineCheckpoints ? this.effectiveHeadFloor(e, t, n) : this.minHeadBytes, !!this.engine.supportsLineCheckpoints, i);
			r === null || c.has(r) || (c.add(r), !this.findValid(e, t, l(e, r) + 1, r) && o.push({
				id: `hc${++this.seq}`,
				line: r
			}));
		}
		return o;
	}
	armForSecondarySource(e, t, n) {
		if (this.engine.supportsFileCheckpoints && n && n.path !== this.mainFile && v(n.path) === n.path && n.path.endsWith(".tex")) {
			let r = t.get(n.path);
			if (r !== void 0 && Number.isSafeInteger(n.offset) && n.offset > 0 && n.offset <= r.length) {
				let i = g(r, n.offset, 0) ?? Math.max(0, r.lastIndexOf("\n", r.lastIndexOf("\n", n.offset - 1) - 1) + 1), a = u(r, i);
				if (![...this.checkpoints.values()].some((r) => r.path === n.path && r.line === a && this.covers(r, e, t, e.length)) && i > 0) return {
					id: `hc${++this.seq}`,
					path: n.path,
					line: a
				};
			}
		}
		return null;
	}
	fullCompileOffsets(e, t, n, r, o) {
		let s = [];
		if (r === void 0 ? this.lastMain == null ? s.push(e.length) : this.lastMain !== e && s.push(i(this.lastMain, e)) : s.push(r), !this.engine.supportsSharedCheckpoints || this.maxCheckpoints <= 1) return s;
		let c = a(e), l = [...c.values()].filter((t) => h(e, e.lastIndexOf("\n", t - 1) + 1)), u = this.minHeadBytes === 0 ? n : null;
		if (u !== null && this.engine.supportsLineCheckpoints && l.length > 4) {
			let e = this.focusedChapter(c, t, s[0], o);
			if (e !== void 0 && e >= u && l.includes(e)) return this.chapterPlan(e, u, l);
		}
		let d = s[0] ?? e.length;
		return u !== null && s.push(u), l.sort((e, t) => Math.abs(e - d) - Math.abs(t - d)), s.concat(l);
	}
	chapterPlan(e, t, n) {
		this.recentChapters[0] !== e && (this.recentChapters = [e, ...this.recentChapters.slice(0, 1)]);
		let r = m(e, t, n), i = this.recentChapters[1];
		return i !== void 0 && i > e && n.includes(i) && r.push(i), r;
	}
	focusedChapter(e, t, n, r) {
		if (r !== void 0) return n === void 0 || r === this.mainFile || !t.has(r) ? void 0 : e.get(r.replace(/\.tex$/, ""));
		if (n !== void 0 || !this.last) return;
		let i;
		for (let [n, r] of e) {
			let e = `${n}.tex`;
			if (t.get(e) !== this.last.get(e)) {
				if (i !== void 0 || !t.has(e)) return;
				i = r;
			}
		}
		return i;
	}
	effectiveHeadFloor(t, n, r) {
		if (this.minHeadBytes === 0) return 0;
		let i = this.minHeadBytes, o = this.mainFile.slice(0, this.mainFile.lastIndexOf("/") + 1);
		for (let s of a(t.slice(0, r)).keys()) {
			let t = e(`${o}${s}.tex`), r = n.get(`${s}.tex`) ?? (t ? n.get(t) : void 0);
			if (i -= r?.length ?? 0, i <= 0) return 0;
		}
		return i;
	}
	noteFull(e, t, n) {
		this.generation++, this.last = new Map(t), this.last.set(this.mainFile, e), this.lastMain = e;
		let r = this.engine.supportsSharedCheckpoints ? n.heapCheckpointRetention : void 0, i = r && r.ids.length <= this.maxCheckpoints && r.bytes <= this.maxBytes ? new Set(r.ids) : null;
		if (i) for (let e of this.checkpoints.keys()) i.has(e) || this.checkpoints.delete(e);
		for (let r of n.heapCheckpoints ?? []) (!i || i.has(r.id)) && this.remember(e, t, r);
		i || this.enforceBudget();
	}
	async tryResume(e, t, r, a, o) {
		if (!this.enabled || this.lastMain == null || n(this.lastMain)?.preamble !== n(e)?.preamble) return null;
		let s = i(this.lastMain, e), c = this.findValid(e, t, s, void 0, r);
		if (!c) return null;
		let l = !this.changeTouchesLabels(e, t);
		c.lastUsed = ++this.tick;
		let u = l ? this.armsForFullCompile(e, t, a, o) : [], d = this.generation, f = await this.engine.compileFromHeapCheckpoint(c.id, u);
		return d === this.generation ? f.pdf ? (this.noteFull(e, t, f), {
			result: f,
			final: l,
			checkpointId: c.id
		}) : (this.checkpoints.delete(c.id), null) : null;
	}
	findValid(e, t, n, r, i, a = !1) {
		let o = null, s = (e) => !!e.path && t.get(e.path) !== this.last?.get(e.path);
		for (let c of this.checkpoints.values()) x(c, r, a) && this.covers(c, e, t, n) && (i && (!c.inputPaths || !i(c.inputPaths)) || y(c, o, s) && (o = c));
		return o;
	}
	covers(e, t, n, r) {
		let i = e.path ? n.get(e.path) : t;
		return i === void 0 || !e.path && e.prefix.length > r || !c(i, e.prefix) || e.path && e.inputs.get(this.mainFile) !== t ? !1 : this.inputsMatch(e, n);
	}
	inputsMatch(e, t) {
		for (let [n, r] of e.inputs) if (t.get(n) !== r) return !1;
		return !0;
	}
	changeTouchesLabels(e, t) {
		return this.lastMain != null && o(this.lastMain, e) ? !0 : !!this.last && s(this.last, t, this.mainFile);
	}
	remember(e, t, n) {
		let i = n.path;
		if (!Number.isSafeInteger(n.line) || n.line < 1 || !b(n, this.mainFile)) return;
		let a = i ? t.get(i) : e;
		if (a === void 0) return;
		let o = l(a, n.line);
		if (o < 0) return;
		let s = /* @__PURE__ */ new Map();
		for (let e of n.inputs ?? []) {
			let r = v(e);
			!r || r === (n.path ?? this.mainFile) || s.set(r, t.get(r));
		}
		this.checkpoints.set(n.id, {
			id: n.id,
			...i ? { path: i } : {},
			line: n.line,
			prefix: r(a, o),
			inputs: s,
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
function v(t) {
	let n = e(t.trim());
	return !n || n.startsWith("__") || n.startsWith(".") ? null : n;
}
function y(e, t, n) {
	return t ? n(e) === n(t) ? !!e.path == !!t.path ? e.path === t.path && e.line > t.line : !e.path : n(e) : !0;
}
function b(e, t) {
	return e.path === void 0 || v(e.path) === e.path && e.path !== t && e.prefixSafe === !0 && e.inputsComplete === !0;
}
function x(e, t, n) {
	return n && e.path ? !1 : t === void 0 || !e.path && e.line === t;
}
//#endregion
export { _ as HeapCheckpointCompiler, d as checkpointLineForEdit, u as lineOfOffset, l as lineStartOffset, v as projectPath };

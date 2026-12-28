import { extractPreamble as e } from "./preamble-utils.js";
import { mergeTailSynctex as t } from "../synctex/synctex-merge.js";
import { SynctexParser as n } from "../synctex/synctex-parser.js";
import { capturedPrefix as r, chooseBoundary as i, findPageBreaks as a, firstDifference as o, includePositions as s, splitAtBoundary as c } from "./checkpoint-boundaries.js";
import { createPdfPreviewParts as l, pdfPageCount as u, splicePdfs as d } from "./pdf-splice.js";
import { snapshotWithMain as f } from "./project-text.js";
//#region src/engine/incremental.ts
var p = /\\(?:label|ref|pageref|eqref|autoref|cref|Cref|nameref|cite|bibitem|caption|footnote|appendix|(?:set|step|add(?:to)?)counter|newtheorem|(?:sub)*section|chapter|part|item|index|makeindex|printindex)(?![A-Za-z@])|\\begin\{(?:enumerate|equation|figure|table|align)/, m = /\\(?:tableofcontents|listof[a-z]+|bibliography(?![A-Za-z])|printbibliography|printindex|printglossary|printglossaries|printnomenclature)/i;
function h(e, t, n) {
	let r = e.length - 1, i = t.length - 1, a = 0, o = 4096;
	for (; r - n + 1 >= o && i - n + 1 >= o && e.slice(r + 1 - o, r + 1) === t.slice(i + 1 - o, i + 1);) r -= o, i -= o, a += o;
	for (; r >= n && i >= n && e.charCodeAt(r) === t.charCodeAt(i);) r--, i--, a++;
	return a;
}
function g(e) {
	let t = 0;
	for (let n = 0; n < e.length; n++) e.charCodeAt(n) === 10 && t++;
	return t;
}
function _(e) {
	return e >= "a" && e <= "z" || e >= "A" && e <= "Z" || e === "*";
}
function v(e, t) {
	let n = /\\[\s\S]|%[^\r\n]*|[{}\]]/g;
	n.lastIndex = t + 1;
	let r = e[t] === "[", i = +!r;
	for (let t = n.exec(e); t; t = n.exec(e)) if (t[0] === "{" && i++, t[0] === "}" && i > 0 && --i === 0 && !r || r && t[0] === "]" && i === 0) return n.lastIndex;
	return -1;
}
function y(e, t) {
	let n = /\s+|%[^\r\n]*/y, r = !1;
	for (;;) if (n.lastIndex = t, n.test(e)) t = n.lastIndex;
	else if (!r && e[t] === "*") r = !0, t++;
	else return t;
}
function b(e) {
	if (!e.includes("\\")) return !1;
	let t = new RegExp(p.source, "g");
	for (let n = t.exec(e); n; n = t.exec(e)) for (;;) {
		t.lastIndex = y(e, t.lastIndex);
		let n = e[t.lastIndex];
		if (n !== "[" && n !== "{") break;
		let r = v(e, t.lastIndex);
		if (r < 0) return !0;
		t.lastIndex = r;
	}
	return !1;
}
function x(e, t) {
	let n = o(e, t);
	if (n === e.length && n === t.length) return !1;
	let r = h(e, t, n), i = n;
	for (; i > 0 && _(e[i - 1]);) i--;
	i > 0 && e[i - 1] === "\\" && i--;
	let a = 0, s = t.length - r;
	for (; s + a < t.length && _(t[s + a]);) a++;
	let c = t.slice(i, s + a), l = e.slice(i, e.length - r + a);
	return p.test(c) || p.test(l) || b(e.slice(0, n));
}
function S(e, t, n) {
	for (let [r, i] of t) {
		if (r === n) continue;
		let t = e.get(r) ?? "";
		if (t !== i && x(t, i)) return !0;
	}
	for (let [r, i] of e) if (r !== n && !t.has(r) && x(i, "")) return !0;
	return !1;
}
function C(e, t) {
	return e.size === t.size && w(e, t);
}
function w(e, t) {
	for (let [n, r] of e) if (t.get(n) !== r) return !1;
	return !0;
}
var T = class {
	engine;
	maxCheckpoints;
	minHeadBytes;
	mainFile;
	last = null;
	lastFullSource = null;
	lastFullFiles = null;
	lastFullSynctexBytes = null;
	lastFullSynctex = null;
	synctexParser = new n();
	checkpoints = /* @__PURE__ */ new Set();
	generation = 0;
	constructor(e, t = {}) {
		this.engine = e, this.maxCheckpoints = t.maxCheckpoints ?? 4, this.minHeadBytes = t.minHeadBytes ?? 2e3, this.mainFile = t.mainFile ?? "main.tex";
	}
	reset() {
		this.generation++, this.last = null, this.lastFullSource = null, this.lastFullFiles = null, this.lastFullSynctexBytes = null, this.lastFullSynctex = null, this.checkpoints.clear();
	}
	setMainFile(e) {
		this.mainFile = e, this.reset();
	}
	async compile(e, t = /* @__PURE__ */ new Map()) {
		let n = this.generation;
		await this.syncProjectFiles(e, t, n), this.assertCurrent(n);
		let r = await this.tryIncremental(e, t);
		return this.assertCurrent(n), r || this.full(e, t);
	}
	assertCurrent(e) {
		if (e !== this.generation) throw Error("incremental compile superseded");
	}
	async syncProjectFiles(e, t, n) {
		for (let [e, r] of t) e !== this.mainFile && (await this.engine.writeFile(e, r), this.assertCurrent(n));
		await this.engine.writeFile(this.mainFile, e);
	}
	noteFull(t, n = /* @__PURE__ */ new Map(), r = null) {
		let i = this.last?.get(this.mainFile);
		i != null && e(i)?.preamble !== e(t)?.preamble && this.checkpoints.clear(), this.generation++, this.last = this.snapshot(t, n), this.lastFullSource = t, this.lastFullFiles = this.last, this.lastFullSynctexBytes = r, this.lastFullSynctex = null;
	}
	async ensureLastFullSynctex() {
		if (this.lastFullSynctex) return this.lastFullSynctex;
		if (!this.lastFullSynctexBytes) return null;
		let e = this.generation, t = await this.synctexParser.parse(this.lastFullSynctexBytes);
		return this.generation === e ? (this.lastFullSynctex = t, this.lastFullSynctex) : null;
	}
	planFast(t, n) {
		let r = this.last?.get(this.mainFile);
		if (r == null || e(r)?.preamble !== e(t)?.preamble || m.test(t)) return null;
		let o = i(a(t), this.editOffset(r, t, n));
		if (o === null) return null;
		let { headText: s, tailText: l } = c(t, o);
		return this.headSize(s, n) < this.minHeadBytes ? null : {
			prevMain: r,
			headText: s,
			tailText: l
		};
	}
	getRetentionStats() {
		let e = 0, t = 0;
		for (let n of this.checkpoints.values()) e += n.fmt.byteLength, t += n.headPdf.byteLength;
		return {
			checkpointCount: this.checkpoints.size,
			checkpointFormatBytes: e,
			checkpointPdfBytes: t,
			synctexBytes: this.lastFullSynctexBytes?.byteLength ?? 0
		};
	}
	async tryIncremental(e, t = /* @__PURE__ */ new Map(), n = !1) {
		let r = this.planFast(e, t);
		if (r === null || n && this.changeTouchesLabels(r.prevMain, e, t)) return null;
		let i = this.generation;
		try {
			let { checkpoint: a, built: o } = await this.ensureCheckpoint(e, r.headText, t);
			if (i !== this.generation) return null;
			let s = await this.engine.compileFromCheckpoint(a.fmt, r.tailText);
			if (i !== this.generation || !s.pdf || s.status !== 0 && s.status !== 1) return null;
			let c = n ? l([a.headPdf, s.pdf]) : await d([a.headPdf, s.pdf]), u = n || !this.changeTouchesLabels(r.prevMain, e, t), f = await this.spliceTailSynctex(a, r.headText, s.synctex);
			return i === this.generation ? (this.last = this.snapshot(e, t), {
				pdf: c,
				log: s.log,
				success: !0,
				incremental: !0,
				checkpointBuilt: o,
				final: u,
				synctexData: f
			}) : null;
		} catch {
			return null;
		}
	}
	async spliceTailSynctex(e, n, r) {
		if (!r || this.lastFullSource == null || this.lastFullSource.slice(0, n.length) !== n || !this.lastFullFiles || !this.coversProject(e.inputs, this.lastFullFiles) && !C(e.inputs, this.headInputs(n, this.lastFullFiles))) return null;
		let i = await this.ensureLastFullSynctex();
		if (!i) return null;
		let a = await this.synctexParser.parse(r);
		return e.headPageCount ??= await u(e.headPdf), t({
			head: i,
			tail: a,
			headPageCount: e.headPageCount,
			tailLineOffset: g(n),
			mainFile: this.mainFile,
			tailFile: "tail.tex"
		});
	}
	canFastServe(e, t = /* @__PURE__ */ new Map()) {
		let n = this.planFast(e, t);
		return n !== null && !this.changeTouchesLabels(n.prevMain, e, t);
	}
	async prebuild(t, n = /* @__PURE__ */ new Map(), r = t.length) {
		let o = this.last?.get(this.mainFile);
		if (o == null || e(o)?.preamble !== e(t)?.preamble || m.test(t)) return !1;
		let s = i(a(t), r);
		if (s === null) return !1;
		let { headText: l } = c(t, s);
		if (this.headSize(l, n) < this.minHeadBytes) return !1;
		try {
			let { built: e } = await this.ensureCheckpoint(t, l, n);
			return e;
		} catch {
			return !1;
		}
	}
	async prebuildForEdit(e, t, n, r) {
		if (n === this.mainFile) return this.prebuild(e, t, r);
		let i = this.includePosFor(n, s(e));
		return i !== void 0 && this.prebuild(e, t, i);
	}
	editOffset(e, t, n) {
		let r = o(e, t);
		if (this.last) {
			let e, i = (n) => {
				e ??= s(t);
				let i = this.includePosFor(n, e);
				i !== void 0 && i < r && (r = i);
			};
			for (let [e, t] of n) e !== this.mainFile && this.last.get(e) !== t && i(e);
			for (let e of this.last.keys()) e !== this.mainFile && !n.has(e) && i(e);
		}
		return r;
	}
	includePosFor(e, t) {
		let n = e.replace(/\.tex$/, ""), r = t.get(n);
		return r === void 0 ? t.get(n.slice(n.lastIndexOf("/") + 1)) : r;
	}
	includedContent(e, t) {
		let n = t.get(`${e}.tex`) ?? t.get(e);
		if (n !== void 0) return n;
		let r = e.slice(e.lastIndexOf("/") + 1), i;
		for (let [e, n] of t) if (e !== this.mainFile && e.slice(e.lastIndexOf("/") + 1).replace(/\.tex$/, "") === r) {
			if (i !== void 0) return "";
			i = n;
		}
		return i ?? "";
	}
	changeTouchesLabels(e, t, n) {
		return x(e, t) ? !0 : !!this.last && S(this.last, n, this.mainFile);
	}
	coversProject(e, t) {
		return e.size === t.size - Number(t.has(this.mainFile)) && w(e, t);
	}
	async ensureCheckpoint(e, t, n) {
		let i;
		for (let e of this.checkpoints) if (e.head === t && !((i || !this.coversProject(e.inputs, n)) && (i ??= this.headInputs(t, n), !C(i, e.inputs)))) return this.checkpoints.delete(e), this.checkpoints.add(e), {
			checkpoint: e,
			built: !1
		};
		let a = this.generation;
		i ??= this.headInputs(t, n);
		let { fmt: o, headPdf: s } = await this.engine.buildCheckpoint(t);
		if (this.assertCurrent(a), !s) throw Error("checkpoint produced no head PDF");
		let c = {
			head: r(e, t.length),
			inputs: i,
			fmt: o,
			headPdf: s
		};
		if (this.checkpoints.add(c), this.checkpoints.size > this.maxCheckpoints) {
			let e = this.checkpoints.values().next().value;
			e && this.checkpoints.delete(e);
		}
		return {
			checkpoint: c,
			built: !0
		};
	}
	headSize(e, t) {
		let n = e.length;
		if (n >= this.minHeadBytes) return n;
		for (let r of s(e).keys()) n += this.includedContent(r, t).length;
		return n;
	}
	indexInputs(e, t) {
		let n = /* @__PURE__ */ new Map();
		for (let [r, i] of e) if (r !== this.mainFile) if (!r.endsWith(".tex")) t.set(r, i);
		else {
			let e = r.slice(r.lastIndexOf("/") + 1, -4), t = n.get(e);
			t ? t.push(r) : n.set(e, [r]);
		}
		return n;
	}
	headInputs(e, t) {
		let n = /* @__PURE__ */ new Map(), r = [e], i = this.indexInputs(t, n);
		for (let e of r) {
			if (!i.size) break;
			for (let a of s(e).keys()) {
				let e = a.slice(a.lastIndexOf("/") + 1), o = i.get(e);
				if (o) {
					i.delete(e);
					for (let e of o) {
						let i = t.get(e);
						n.set(e, i), r.push(i);
					}
				}
			}
		}
		return n;
	}
	snapshot(e, t) {
		return f(t, this.mainFile, e);
	}
	async full(e, t) {
		let n = this.generation, r = await this.engine.compile();
		return this.assertCurrent(n), this.noteFull(e, t, r.synctex), {
			pdf: r.pdf,
			log: r.log,
			success: r.success,
			incremental: !1,
			checkpointBuilt: !1,
			final: !0,
			reason: "no usable checkpoint"
		};
	}
};
//#endregion
export { T as IncrementalCompiler, x as editTouchesLabels, S as projectTouchesLabels };

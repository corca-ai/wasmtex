import { parseEngineCompletionObservation as e } from "./completion-snapshot.js";
import { PersistentCache as t, isIndexedDbSupported as n } from "./persistent-cache.js";
import { AssetDownloadError as r } from "./asset-download.js";
import { BaseWorkerEngine as i, resolveTexliveUrl as a } from "./base-worker-engine.js";
import { fetchBloomFilter as o } from "./bloom-filter.js";
import { normalizeProjectDependencyPath as s } from "./dependency-manifest.js";
import { engineFormatUrl as c, engineWorkerUrl as l, formatAssetBase as u, normalizedFormatUrl as d } from "./engine-assets.js";
import { compileArtifact as f, hasFatalNoOutput as p } from "./compile-output.js";
import { ResolverEvidenceCollector as m } from "./resolver-evidence.js";
import { createEngineWorker as h } from "./worker-host.js";
import { buildDiagnostics as g, parseGlyphGaps as _, parseTexErrors as v } from "./parse-errors.js";
import { buildDependencyGraph as y } from "./dependency-graph.js";
import { enrichGlyphSuggestions as b } from "./glyph-suggestions.js";
import { persistIfNeeded as x } from "./persist-watermark.js";
import { PreambleSnapshotCache as S, durablePreambleKey as C, preambleSha256 as w } from "./preamble-cache.js";
import { extractPreamble as T } from "./preamble-utils.js";
import { prefetchTexliveResponses as E } from "./transport-prefetch.js";
//#region src/engine/wasmtex-engine.ts
var D = 1;
function O(e) {
	return e ? { resolver: e } : {};
}
function k(e, t) {
	let n = Array.isArray(t.engineCommands) ? t.engineCommands : null, r = n?.filter((e) => typeof e == "string");
	r && (e.engineCommands = r);
	let i = t.engineCommandsDropped;
	if (typeof i != "number" || !Number.isSafeInteger(i) || i < 0) {
		e.engineCommandsComplete = !1;
		return;
	}
	let a = n ? n.length - (r?.length ?? 0) : 0;
	e.engineCommandsDropped = Math.min(2 ** 53 - 1, i + a), e.engineCommandsComplete = n !== null && t.engineCommandsComplete === !0 && a === 0;
}
function A(e, t) {
	if (!Array.isArray(t.inputFiles)) {
		e.inputFilesComplete = !1;
		return;
	}
	let n = t.inputFiles.filter((e) => typeof e == "string");
	e.inputFiles = n, e.inputFilesComplete = t.inputFilesComplete === !0 && n.length === t.inputFiles.length;
}
function j(e, t) {
	let n = /* @__PURE__ */ new Map();
	for (let t of e.files) n.set(`${t.format}/${t.filename}`, t);
	for (let e of t.files) n.set(`${e.format}/${e.filename}`, e);
	let r = new Set(t.notFound.map((e) => `${e.format}/${e.filename}`)), i = /* @__PURE__ */ new Set(), a = [];
	for (let o of [...e.notFound, ...t.notFound]) {
		let e = `${o.format}/${o.filename}`;
		if (!i.has(e)) {
			if (n.has(e)) if (r.has(e)) n.delete(e);
			else continue;
			i.add(e), a.push(o);
		}
	}
	let o = {
		files: [...n.values()],
		notFound: a
	}, s = t.bloomFilter ?? e.bloomFilter;
	return s && (o.bloomFilter = s), o;
}
function M(e, t) {
	Array.isArray(t.heapCheckpointRefusals) && (e.heapCheckpointRefusals = t.heapCheckpointRefusals.flatMap((e) => {
		let t = e;
		return typeof t.id != "string" || t.reason !== "stack" && t.reason !== "budget" ? [] : [{
			id: t.id,
			reason: t.reason,
			...typeof t.bytes == "number" ? { bytes: t.bytes } : {}
		}];
	}));
	let n = t.heapCheckpointRetention;
	typeof n == "object" && n && "ids" in n && "bytes" in n && Array.isArray(n.ids) && n.ids.every((e) => typeof e == "string" && e.length > 0) && new Set(n.ids).size === n.ids.length && typeof n.bytes == "number" && Number.isSafeInteger(n.bytes) && n.bytes >= 0 && (e.heapCheckpointRetention = {
		ids: [...n.ids],
		bytes: n.bytes
	});
	let r = t.heapCheckpoints;
	Array.isArray(r) && (e.heapCheckpoints = r.map((e) => {
		let t = e, n = Array.isArray(t.inputs) && t.inputs.every((e) => typeof e == "string" && e.length > 0) ? t.inputs : null;
		return {
			...typeof t.path == "string" ? {
				path: t.path,
				prefixSafe: t.prefixSafe === !0
			} : {},
			id: String(t.id),
			line: Number(t.line),
			bytes: Number(t.bytes) || 0,
			ms: Number(t.ms) || 0,
			inputs: n,
			inputsComplete: t.inputsComplete === !0 && n !== null && n.length > 0
		};
	}));
}
var N = class N extends i {
	formatCacheIdentity;
	formatPath;
	skipFormatPreload;
	version;
	warmupCache;
	warmupPositiveSources = /* @__PURE__ */ new Map();
	warmupNegativeSources = /* @__PURE__ */ new Map();
	preambleSnapshotEnabled;
	persistentCacheEnabled;
	assetBaseUrl;
	effectiveTexliveUrl;
	preambleMirrorRevision;
	preambleCache = null;
	engineBuildId = null;
	projectFiles = /* @__PURE__ */ new Map();
	loadedPreambleKey = null;
	attemptedPreambleKey = null;
	activePreambleDependencies = /* @__PURE__ */ new Set();
	preamblePersistInFlight = null;
	durableCache = null;
	persistentAssetOptions;
	bloomFilter;
	mainFileName = "main.tex";
	fileCheckpointsSupported = !1;
	heapCheckpointsSupported = !1;
	lineCheckpointsSupported = !1;
	pagePreviewSupported = !1;
	pagePreviewForkSupported = !1;
	previewChannel = !1;
	pagePreviewFallbackSupported = !1;
	resumeRecorderSupported = !1;
	previewFallbackId;
	get pagePreviewFallbackId() {
		return this.previewFallbackId;
	}
	forkOptions;
	sharedCheckpointsSupported = !1;
	checkpointBudget;
	previewForkInitializing = !1;
	sources = /* @__PURE__ */ new Map();
	transportPrefetchSupported = !1;
	transportPrefetchAttempted = !1;
	transportPrefetchAbort = null;
	completionObservation = null;
	persist = {
		downloadCount: 0,
		lastPersisted: -1,
		inFlight: !1
	};
	resolver;
	onFileDownload;
	downloadAbort = new AbortController();
	constructor(e) {
		let t = e?.assetBaseUrl ?? "/", r = e?.texliveVersion ?? "2025", i = e?.engineBinary ?? "pdftex";
		super(e?.heapCheckpoints ? `${l(t, r, i)}?engine=checkpoint` : l(t, r, i), e?.texliveUrl ?? null), this.forkOptions = { ...e }, this.formatPath = c(u(t, e?.formatAssetBaseUrl), r, i), this.formatCacheIdentity = d(this.formatPath, e?.formatAssetBaseUrl), this.skipFormatPreload = !!e?.skipFormatPreload, this.version = r, this.warmupCache = e?.warmupCache, this.preambleSnapshotEnabled = !e?.disablePreambleSnapshot, this.persistentCacheEnabled = !!e?.persistentCache && n(), this.assetBaseUrl = t, this.effectiveTexliveUrl = a(e?.texliveUrl ?? null, r), this.persistentAssetOptions = {
			version: r,
			texliveUrl: this.effectiveTexliveUrl,
			mirrorRevision: e?.resolverProfile?.mirrorRevision ?? null
		}, this.preambleMirrorRevision = e?.preambleCacheIdentity?.mirrorRevision ?? null, this.resolver = new m("pdftex", e?.resolverProfile ?? {
			id: `texlive-${r}`,
			texliveYear: r,
			mirrorRevision: this.preambleMirrorRevision
		}), e?.persistentPreambleCache && this.preambleMirrorRevision && (n() || e.preambleCacheStore) && (this.preambleCache = new S(e.preambleCacheStore ? { store: e.preambleCacheStore } : {}));
	}
	async init() {
		if (this.worker) throw Error("Engine already initialized");
		let e = new AbortController();
		this.downloadAbort = e, this.status = "loading", this.transportPrefetchSupported = !1, this.transportPrefetchAttempted = !1;
		let t = h(this.enginePath);
		this.worker = t;
		let n = this.waitForStartup((n, r) => {
			t.onmessage = (e) => {
				this.worker === t && (this.handleAssetDownloadMessage(e.data) || this.dispatchWorkerMessage(e.data, n, r));
			}, t.onerror = (n) => {
				if (this.worker !== t) return;
				let i = this.handleWorkerError(n);
				e.abort(i), r(i);
			};
		}), r = this.previewForkInitializing ? void 0 : this.prepareInitInputs(e.signal), [, i] = await Promise.all([n, r]);
		if (e.signal.throwIfAborted(), this.assertCurrentWorker(t), this.worker.postMessage({
			cmd: "settexliveurl",
			url: this.effectiveTexliveUrl
		}), this.preambleSnapshotEnabled || this.worker.postMessage({
			cmd: "setpreamblesnapshot",
			enabled: !1
		}), this.previewForkInitializing) {
			await this.loadEngineBuildId(e.signal), e.signal.throwIfAborted(), this.assertCurrentWorker(t);
			return;
		}
		i && (i.warmup ? await this.injectWarmupCache(i.warmup) : i.bloom && (this.persistentCacheEnabled && (this.bloomFilter = i.bloom.slice(0)), this.worker.postMessage({
			cmd: "loadbloom",
			data: i.bloom
		}, [i.bloom])), e.signal.throwIfAborted(), this.assertCurrentWorker(t), await Promise.all([
			this.preloadFormat(i.format),
			this.preloadTexliveFile(11, "pdftex.map", i.map),
			this.preambleCache || this.pagePreviewForkSupported ? this.loadEngineBuildId(e.signal) : Promise.resolve()
		]), e.signal.throwIfAborted(), this.assertCurrentWorker(t));
	}
	async prepareInitInputs(e) {
		let t = this.skipFormatPreload ? Promise.resolve(null) : this.fetchGzWithProgress(this.formatPath, e), n = this.resolveWarmupCache(e).then(async (t) => {
			e.throwIfAborted();
			let [n, r] = await Promise.all([this.warmupPositiveSources.has("11/pdftex.map") ? Promise.resolve(null) : this.fetchGzWithProgress(`${this.effectiveTexliveUrl}pdftex/11/pdftex.map`, e, !1), t ? Promise.resolve(null) : o(this.effectiveTexliveUrl, { signal: e }, void 0, (e) => this.onAssetDownload?.(e)).catch(() => null)]);
			return {
				warmup: t,
				map: n,
				bloom: r
			};
		}), [r, i] = await Promise.all([t, n]);
		return {
			...i,
			format: r
		};
	}
	async loadEngineBuildId(e) {
		try {
			let t = await fetch(`${this.assetBaseUrl}wasmtex/${this.version}/BUILD-RECEIPT.pdftex.json`, { signal: e });
			if (!t.ok) return;
			let n = await t.json();
			e.throwIfAborted(), typeof n.buildId == "string" && /^[a-f0-9]{64}$/.test(n.buildId) && n.family === "pdftex" && n.texliveYear === this.version && (this.engineBuildId = n.buildId);
		} catch {}
	}
	dispatchWorkerMessage(e, t, n) {
		if (!e.cmd && !e.msgId) {
			e.result === "ok" ? (this.status = "ready", this.transportPrefetchSupported = e.transportPrefetch === !0, this.lineCheckpointsSupported = e.lineCheckpoints === !0, this.heapCheckpointsSupported = e.heapCheckpoints === !0, this.pagePreviewSupported = e.pagePreview === !0, this.pagePreviewForkSupported = e.pagePreviewFork === !0, this.previewChannel = e.previewChannel === !0, this.pagePreviewFallbackSupported = e.pagePreviewFallback === !0, this.resumeRecorderSupported = e.resumeRecorder === !0, this.sharedCheckpointsSupported = e.sharedCheckpoints === !0, this.fileCheckpointsSupported = e.fileCheckpoints === !0, t()) : (this.status = "error", n(/* @__PURE__ */ Error("Engine failed to initialize")));
			return;
		}
		if (!(e.msgId && this.deliverResponse(e.msgId, e)) && e.cmd) {
			if (this.handleResolverMessage(e)) return;
			if (e.cmd === "downloading" && e.file) {
				this.persist.downloadCount++, this.onFileDownload?.(e.file);
				return;
			}
			this.deliverResponse(`cmd:${e.cmd}`, e);
		}
	}
	handleResolverMessage(e) {
		return e.cmd === "resolverready" ? (this.resolver.markSupported(), !0) : e.cmd === "resolver" && e.evidence ? (this.resolver.record(e.evidence), !0) : !1;
	}
	async preloadFormat(e) {
		if (e && (await this.postMessageWithResponse({
			cmd: "loadformat",
			data: e
		}, "cmd:loadformat", [e])).result !== "ok") throw new r("invalid");
	}
	async preloadTexliveFile(e, t, n) {
		if (n) try {
			let r = `msg-${D++}`;
			await this.postMessageWithResponse({
				cmd: "preloadtexlive",
				format: e,
				filename: t,
				data: n,
				source: "warmup-cache",
				msgId: r
			}, r, [n]);
		} catch {}
	}
	async injectWarmupCache(e) {
		let t = [];
		for (let n of e.files) {
			let e = `msg-${D++}`, r = n.data.slice(0);
			t.push(this.postMessageWithResponse({
				cmd: "preloadtexlive",
				format: n.format,
				filename: n.filename,
				data: r,
				source: this.warmupPositiveSources.get(`${n.format}/${n.filename}`) ?? "warmup-cache",
				msgId: e
			}, e, [r]));
		}
		let n = [{
			source: "warmup-negative",
			entries: e.notFound.filter((e) => this.warmupNegativeSources.get(`${e.format}/${e.filename}`) !== "durable-negative")
		}, {
			source: "durable-negative",
			entries: e.notFound.filter((e) => this.warmupNegativeSources.get(`${e.format}/${e.filename}`) === "durable-negative")
		}];
		for (let e of n) {
			if (e.entries.length === 0) continue;
			let n = `msg-${D++}`, r = this.postMessageWithResponse({
				cmd: "preload404",
				entries: e.entries,
				source: e.source,
				msgId: n
			}, n), i = new Promise((e) => setTimeout(() => {
				this.pendingResponses.delete(n), e();
			}, 2e3));
			t.push(Promise.race([r, i]));
		}
		if (e.bloomFilter) {
			let t = e.bloomFilter.slice(0);
			this.worker.postMessage({
				cmd: "loadbloom",
				data: t
			}, [t]);
		}
		await Promise.all(t);
	}
	async fetchGzWithProgress(e, t, n = !0) {
		let r = await this.assetDownloads.read(e, {
			asset: n ? "format" : "data",
			signal: t,
			...n && this.onProgress ? { onPercent: this.onProgress } : {}
		});
		return r ? r.buffer : null;
	}
	async mkdir(e) {
		this.checkInitialized(), await this.postMessageWithResponse({
			cmd: "mkdir",
			url: e
		}, "cmd:mkdir");
	}
	async writeFile(e, t) {
		this.checkInitialized(), this.projectFiles.set(e, t), typeof t == "string" && this.sources.set(e, t), this.activePreambleDependencies.has(e) && (this.loadedPreambleKey = null, this.attemptedPreambleKey = null, this.activePreambleDependencies.clear()), await this.postMessageWithResponse({
			cmd: "writefile",
			url: e,
			src: t
		}, "cmd:writefile");
	}
	setMainFile(e) {
		this.checkInitialized(), e !== this.mainFileName && (this.loadedPreambleKey = null, this.attemptedPreambleKey = null, this.activePreambleDependencies.clear()), this.mainFileName = e, this.worker.postMessage({
			cmd: "setmainfile",
			url: e
		});
	}
	setPreambleSnapshot(e) {
		this.checkInitialized(), this.preambleSnapshotEnabled = e, e || (this.loadedPreambleKey = null, this.attemptedPreambleKey = null, this.activePreambleDependencies.clear()), this.worker.postMessage({
			cmd: "setpreamblesnapshot",
			enabled: e
		});
	}
	isPreambleSnapshotEnabled() {
		return this.preambleSnapshotEnabled;
	}
	async flushCache() {
		this.checkInitialized(), await this.preamblePersistInFlight, this.loadedPreambleKey = null, this.attemptedPreambleKey = null, this.activePreambleDependencies.clear(), this.projectFiles.clear(), this.sources.clear(), this.worker.postMessage({ cmd: "flushcache" });
	}
	async resolveWarmupCache(e) {
		let n = this.warmupCache;
		if (this.persistentCacheEnabled) {
			this.durableCache = new t(this.persistentAssetOptions);
			try {
				let t = await this.durableCache.load();
				e.throwIfAborted(), t && (n = n ? j(t, n) : t, this.persist.lastPersisted = 0);
			} catch {}
		}
		return e.throwIfAborted(), this.recordWarmupSources(n), n?.bloomFilter && (this.bloomFilter = n.bloomFilter), n;
	}
	recordWarmupSources(e) {
		this.warmupPositiveSources.clear(), this.warmupNegativeSources.clear();
		let t = new Set(this.warmupCache?.files.map((e) => `${e.format}/${e.filename}`) ?? []), n = new Set(this.warmupCache?.notFound.map((e) => `${e.format}/${e.filename}`) ?? []);
		for (let n of e?.files ?? []) {
			let e = `${n.format}/${n.filename}`;
			this.warmupPositiveSources.set(e, t.has(e) ? "warmup-cache" : "persistent-cache");
		}
		for (let t of e?.notFound ?? []) {
			let e = `${t.format}/${t.filename}`;
			this.warmupNegativeSources.set(e, n.has(e) ? "warmup-negative" : "durable-negative");
		}
	}
	async dumpTexliveCache() {
		this.checkInitialized();
		let e = `msg-${D++}`, t = await this.postMessageWithResponse({
			cmd: "dumpcache",
			msgId: e
		}, e), n = {
			files: t.files ?? [],
			notFound: t.notFound ?? []
		};
		return this.bloomFilter && (n.bloomFilter = this.bloomFilter), n;
	}
	async persistTexliveCache() {
		this.durableCache && await this.durableCache.saveFrom(() => this.dumpTexliveCache());
	}
	getDownloadCount() {
		return this.persist.downloadCount;
	}
	async clearCache() {
		let e = this.durableCache ?? (n() ? new t(this.persistentAssetOptions) : null);
		await Promise.all([e?.clear(), this.preambleCache?.clear()]);
	}
	maybePersistCache() {
		this.durableCache && x(this.persist, () => this.persistTexliveCache());
	}
	async buildFormat() {
		this.checkReady(), this.status = "compiling";
		let e = await this.postMessageWithResponse({ cmd: "compileformat" }, "cmd:compile");
		if (this.status = "ready", e.result !== "ok" || e.status !== 0 || !e.pdf) throw Error(`Failed to build pdflatex format:\n${e.log || "unknown engine error"}`);
		return new Uint8Array(e.pdf);
	}
	get supportsLineCheckpoints() {
		return this.heapCheckpointsSupported && this.lineCheckpointsSupported;
	}
	get supportsHeapCheckpoints() {
		return this.heapCheckpointsSupported;
	}
	get supportsFileCheckpoints() {
		return this.fileCheckpointsSupported;
	}
	get supportsSharedCheckpoints() {
		return this.sharedCheckpointsSupported;
	}
	get supportsResumeRecorder() {
		return this.resumeRecorderSupported;
	}
	setCheckpointBudget(e, t) {
		this.checkpointBudget = {
			maxCount: Math.min(e, 64),
			maxBytes: t
		};
	}
	terminate() {
		this.downloadAbort.abort(), this.transportPrefetchAbort?.abort(), super.terminate();
	}
	async prefetchTransport() {
		this.transportPrefetchAttempted = !0;
		let e = this.worker, t = new AbortController();
		this.transportPrefetchAbort = t;
		let n = setTimeout(() => t.abort(), 1500);
		try {
			let n = await E(this.sources.values(), this.effectiveTexliveUrl, t.signal, new Set(this.warmupPositiveSources.keys()));
			if (!e || this.worker !== e) throw new DOMException("Engine disposed", "AbortError");
			if (this.status !== "compiling") throw Error("Engine unavailable during prefetch");
			let r = `msg-${D++}`;
			await this.postMessageWithResponse({
				cmd: "preloadtransport",
				files: n,
				msgId: r
			}, r, n.map((e) => e.data));
		} finally {
			clearTimeout(n), this.transportPrefetchAbort === t && (this.transportPrefetchAbort = null);
		}
	}
	async compile(e) {
		if (this.transportPrefetchSupported && !this.transportPrefetchAttempted) {
			this.checkReady(), this.status = "compiling";
			try {
				await this.prefetchTransport();
			} finally {
				this.status === "compiling" && (this.status = "ready");
			}
		}
		let t = e?.checkpoints?.length ? e.checkpoints : void 0;
		return this.runCompile(t ? {
			cmd: "compilelatex",
			checkpoints: t
		} : { cmd: "compilelatex" });
	}
	async compileFromHeapCheckpoint(e, t) {
		if (!this.heapCheckpointsSupported) throw Error("heap checkpoints are not supported by this engine");
		return this.runCompile({
			cmd: "compileheapcheckpoint",
			id: e,
			...t?.length ? { checkpoints: t } : {}
		});
	}
	async compilePagePreview(e, t) {
		return this.pagePreviewSupported ? this.runCompile({
			cmd: "compilepagepreview",
			pageLimit: e,
			id: t
		}) : null;
	}
	async forkForPagePreview(e, t, n) {
		if (!this.pagePreviewForkSupported || !this.engineBuildId || this.status !== "ready") return null;
		t?.throwIfAborted();
		let r = this.previewChannel && typeof MessageChannel == "function" ? new MessageChannel() : void 0, i = this.postMessageWithResponse({
			cmd: "exportpagepreview",
			previewPort: r?.port1,
			id: e,
			fallbackId: this.pagePreviewFallbackSupported ? n : void 0
		}, "cmd:exportpagepreview", r ? [r.port1] : void 0);
		try {
			return await this.createPreviewFork(i, t, n, r);
		} finally {
			r && (i.then((e) => e.previewSender?.close(), () => {}), r.port1.close(), r.port2.close());
		}
	}
	async createPreviewFork(e, t, n, r) {
		let i = this.mainFileName, a = new Map(this.sources), o = new Map(this.projectFiles);
		if (!r) {
			let n = await P(e, t);
			if (t?.throwIfAborted(), n.result !== "ok" || !n.previewState) return null;
		}
		let s = { ...this.forkOptions };
		delete s.warmupCache;
		let c = new N({
			...s,
			skipFormatPreload: !0,
			persistentCache: !1,
			persistentPreambleCache: !1
		});
		c.previewForkInitializing = !0;
		let l = () => c.terminate();
		t?.addEventListener("abort", l, { once: !0 });
		try {
			let s = await c.startPreviewReceiver(e, r, t);
			if (!s || c.engineBuildId !== this.engineBuildId || r && !c.previewChannel || (await c.postMessageWithResponse({
				cmd: "importpagepreview",
				previewState: s.previewState,
				previewPort: r?.port2
			}, "cmd:importpagepreview", r ? [r.port2] : void 0)).result !== "ok") return c.terminate(), null;
			t?.throwIfAborted(), c.previewFallbackId = n && s.checkpointIds?.includes(n) ? n : void 0, c.mainFileName = i;
			for (let [e, t] of a) c.sources.set(e, t);
			for (let [e, t] of o) c.projectFiles.set(e, t);
			return c;
		} catch (e) {
			throw c.terminate(), e;
		} finally {
			t?.removeEventListener("abort", l);
		}
	}
	async startPreviewReceiver(e, t, n) {
		let r = /* @__PURE__ */ Error("Preview export refused"), i = e.then((e) => {
			if (t && (e.result !== "ok" || !e.previewSender)) throw r;
			return e;
		});
		try {
			let [e] = await P(Promise.all([i, this.init()]), n);
			return n?.throwIfAborted(), e;
		} catch (e) {
			if (e === r) return null;
			throw e;
		}
	}
	async dropHeapCheckpoints(e) {
		!this.worker || !this.heapCheckpointsSupported || await this.postMessageWithResponse({
			cmd: "dropheapcheckpoints",
			ids: e
		}, "cmd:dropheapcheckpoints");
	}
	async runCompile(t) {
		this.checkReady();
		let n = this.preambleCache ? await this.restorePersistentPreamble() : null;
		this.status = "compiling";
		let r = performance.now();
		this.resolver.begin();
		let i = await this.postMessageWithResponse({
			...t,
			...this.checkpointBudget ? { checkpointBudget: this.checkpointBudget } : {}
		}, "cmd:compile"), a = this.resolver.finish();
		this.completionObservation = Array.isArray(i.completionObservations) ? e(i.completionObservations) : null, this.status = "ready";
		let o = performance.now() - r, s = i.log || "", c = p(s), l = !c && i.result === "ok" && (i.status === 0 || i.status === 1), u = f(i.pdf, c), d = f(i.synctex, c), m = l && i.format ? new Uint8Array(i.format) : void 0, h = v(s), x = !!i.preambleSnapshot, S = !!i.preambleRebuilt, C = {
			success: l,
			pdf: u,
			log: s,
			errors: h,
			compileTime: o,
			synctex: d,
			format: m,
			preambleSnapshot: x,
			preambleRebuilt: S
		}, w = this.validPhaseTimings(i.phaseTimings);
		w && (C.phaseTimings = w), M(C, i), k(C, i), A(C, i), i.semanticTrace && (C.semanticTrace = i.semanticTrace);
		let T = _(s);
		return T.length > 0 && (b(T), C.glyphCoverage = { gaps: T }), C.telemetry = {
			diagnostics: g(s, T),
			...O(a),
			dependencies: y(s, {
				inputFiles: C.inputFiles,
				source: this.sources.get(this.mainFileName)
			})
		}, l && this.maybePersistCache(), l && S && n && i.preambleFormat && i.preambleHash && i.preambleInputFiles && this.persistPreambleSnapshot(n, i.preambleFormat, i.preambleHash, i.preambleInputFiles), C;
	}
	validPhaseTimings(e) {
		if (!e || typeof e != "object") return null;
		let t = e, n = (e) => {
			let n = t[e];
			return typeof n == "number" && Number.isFinite(n) && n >= 0 ? n : null;
		}, r = n("workerTotalMs"), i = n("heapRestoreMs"), a = n("heapSnapshotMs"), o = n("heapSnapshotBytes"), s = n("heapSizeBytes"), c = n("preambleBuildMs"), l = n("formatInstallMs"), u = n("preambleExportMs"), d = n("postProcessMs"), f = n("texRunMs");
		return r === null || i === null || a === null || o === null || s === null || c === null || l === null || u === null || d === null || f === null ? null : {
			workerTotalMs: r,
			heapRestoreMs: i,
			heapSnapshotMs: a,
			heapSnapshotBytes: o,
			heapSizeBytes: s,
			preambleBuildMs: c,
			formatInstallMs: l,
			preambleExportMs: u,
			postProcessMs: d,
			texRunMs: f,
			...t.checkpointResume === !0 ? { checkpointResume: !0 } : {}
		};
	}
	async currentPreambleProof() {
		if (!this.preambleCache || !this.engineBuildId || !this.preambleMirrorRevision) return null;
		let e = this.sources.get(this.mainFileName);
		if (!e) return null;
		let t = T(e);
		return t ? {
			key: await C({
				engineBuildId: this.engineBuildId,
				mirrorRevision: this.preambleMirrorRevision,
				texliveUrl: this.effectiveTexliveUrl,
				texliveYear: this.version,
				...this.formatCacheIdentity === void 0 ? {} : { formatUrl: this.formatCacheIdentity }
			}, t.preamble),
			source: t.preamble
		} : null;
	}
	async restorePersistentPreamble() {
		if (!this.preambleSnapshotEnabled || !this.preambleCache) return null;
		let e = await this.currentPreambleProof();
		if (!e) return null;
		let { key: t, source: n } = e;
		if (t === this.loadedPreambleKey || t === this.attemptedPreambleKey) return t;
		this.attemptedPreambleKey = t;
		let r = await this.preambleCache.load(t).catch(() => null);
		if (!r || !await this.dependenciesMatch(r.projectDependencies)) return t;
		let i = r.format.slice(0);
		return (await this.postMessageWithResponse({
			cmd: "loadpreamblesnapshot",
			format: i,
			hash: r.workerHash,
			source: n,
			inputFiles: r.inputFiles
		}, "cmd:loadpreamblesnapshot", [i])).result === "ok" && (this.loadedPreambleKey = t, this.activePreambleDependencies = new Set(r.projectDependencies.map((e) => e.path))), t;
	}
	async dependenciesMatch(e) {
		return (await Promise.all(e.map(async (e) => {
			let t = this.projectFiles.get(e.path);
			return t === void 0 ? null : w(t);
		}))).every((t, n) => t === e[n].sha256);
	}
	persistPreambleSnapshot(e, t, n, r) {
		let i = this.preambleCache;
		if (!i) return;
		let a = [...new Set(r.map(s).filter((e) => !!e && this.projectFiles.has(e)))].sort();
		this.activePreambleDependencies = new Set(a);
		let o = i.saveFrom(async () => ({
			key: e,
			workerHash: n,
			format: t,
			inputFiles: r,
			projectDependencies: await Promise.all(a.map(async (e) => ({
				path: e,
				sha256: await w(this.projectFiles.get(e))
			})))
		})).then(() => {
			this.loadedPreambleKey = e, this.attemptedPreambleKey = e;
		}).catch(() => {}).finally(() => {
			this.preamblePersistInFlight === o && (this.preamblePersistInFlight = null);
		});
		this.preamblePersistInFlight = o;
	}
	getCompletionObservation() {
		return this.completionObservation ? structuredClone(this.completionObservation) : null;
	}
	async buildCheckpoint(e) {
		this.checkInitialized();
		let t = await this.postMessageWithResponse({
			cmd: "buildcheckpoint",
			headText: e
		}, "cmd:buildcheckpoint");
		if (t.result !== "ok" || !t.fmt) {
			let e = (t.log || "").split("\n").slice(-3).join(" ");
			throw Error(`buildCheckpoint failed (status ${t.status}): ${e}`);
		}
		return {
			fmt: new Uint8Array(t.fmt),
			headPdf: t.headPdf ? new Uint8Array(t.headPdf) : null
		};
	}
	async compileFromCheckpoint(e, t) {
		this.checkInitialized();
		let n = e.slice().buffer, r = await this.postMessageWithResponse({
			cmd: "compilefromcheckpoint",
			fmt: n,
			tailText: t
		}, "cmd:compilefromcheckpoint", [n]);
		return {
			pdf: r.pdf ? new Uint8Array(r.pdf) : null,
			synctex: r.synctex ? new Uint8Array(r.synctex) : null,
			status: r.status ?? -1,
			log: r.log || ""
		};
	}
	async readFile(e) {
		this.checkInitialized();
		let t = await this.postMessageWithResponse({
			cmd: "readfile",
			url: e
		}, "cmd:readfile");
		return t.result === "ok" ? t.data ?? null : null;
	}
	isReady() {
		return this.status === "ready";
	}
	checkReady() {
		if (this.status !== "ready") throw Error(`Engine not ready (status: ${this.status})`);
	}
	checkInitialized() {
		if (!this.worker || this.status === "unloaded" || this.status === "loading") throw Error(`Engine not initialized (status: ${this.status})`);
	}
};
async function P(e, t) {
	if (!t) return e;
	t.throwIfAborted();
	let n, r = new Promise((e, r) => {
		n = () => r(t.reason), t.addEventListener("abort", n, { once: !0 });
	});
	try {
		return await Promise.race([e, r]);
	} finally {
		t.removeEventListener("abort", n);
	}
}
//#endregion
export { N as WasmTexPdftexEngine, M as applyHeapCheckpoints, j as mergeWarmupCaches };

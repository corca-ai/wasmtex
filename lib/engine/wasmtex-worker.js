import { BaseWorkerEngine as e, resolveTexliveUrl as t } from "./base-worker-engine.js";
import { compileArtifact as n, hasFatalNoOutput as r } from "./compile-output.js";
import { ResolverEvidenceCollector as i } from "./resolver-evidence.js";
import { createEngineWorker as a } from "./worker-host.js";
//#region src/engine/wasmtex-worker.ts
function o(e) {
	let t = e.errorLog ? `\nEngine log:\n${e.errorLog}` : "", n = /* @__PURE__ */ Error(`${e.errorMessage || "Worker error"}${t}`);
	if (e.errorName && (n.name = e.errorName), e.errorStack) {
		let t = e.errorStack.split("\n").slice(1).join("\n");
		n.stack = `${n.name}: ${n.message}${t ? `\n${t}` : ""}`;
	}
	return n;
}
var s = class extends e {
	onFileDownload;
	version;
	capabilities = null;
	initTask = null;
	constructor(e, t, n) {
		super(e, t), this.version = n;
	}
	async init() {
		if (this.initTask) return this.initTask;
		if (this.worker) return;
		let e = this.startWorker();
		this.initTask = e;
		try {
			await e;
		} finally {
			this.initTask === e && (this.initTask = null);
		}
	}
	terminate() {
		this.initTask = null, super.terminate();
	}
	async startWorker() {
		this.status = "loading";
		let e = a(this.enginePath);
		this.worker = e, await this.waitForStartup((t, n) => {
			e.onmessage = (r) => {
				this.worker === e && this.dispatchMessage(r.data, t, n);
			}, e.onerror = (t) => {
				this.worker === e && this.failInit(n, t);
			};
		}), this.assertCurrentWorker(e), e.postMessage({
			cmd: "settexliveurl",
			url: t(this.texliveUrl, this.version)
		});
	}
	dispatchMessage(e, t, n) {
		if (!e.cmd) {
			e.result === "ok" ? (this.capabilities = e, this.status = "ready", t()) : this.failInit(n, /* @__PURE__ */ Error("engine failed to initialize"));
			return;
		}
		if (!this.handleProtocolMessage(e)) {
			if (e.cmd === "downloading" && e.file) {
				this.onFileDownload?.(e.file);
				return;
			}
			if (e.cmd === "workererror") {
				this.failInit(n, o(e));
				return;
			}
			this.deliverResponse(`cmd:${e.cmd}`, e);
		}
	}
	handleProtocolMessage(e) {
		return this.handleAssetDownloadMessage(e);
	}
	failInit(e, t) {
		this.worker?.terminate(), this.worker = null, e(this.handleWorkerError(t));
	}
	async writeFile(e, t) {
		this.worker && await this.postMessageWithResponse({
			cmd: "writefile",
			url: e,
			src: t
		}, "cmd:writefile");
	}
	mkdir(e) {
		this.worker?.postMessage({
			cmd: "mkdir",
			url: e
		});
	}
	setMainFile(e) {
		this.worker?.postMessage({
			cmd: "setmainfile",
			url: e
		});
	}
	async readFile(e) {
		if (!this.worker) return null;
		let t = await this.postMessageWithResponse({
			cmd: "readfile",
			url: e
		}, "cmd:readfile");
		return t.result === "ok" ? t.data ?? null : null;
	}
	flushCache() {
		this.worker?.postMessage({ cmd: "flushcache" });
	}
	isReady() {
		return this.status === "ready";
	}
}, c = class extends s {
	resolver;
	constructor(e, t, n, r = "pdftex", a = {
		id: `texlive-${n}`,
		texliveYear: n,
		mirrorRevision: null
	}) {
		super(e, t, n), this.resolver = new i(r, a);
	}
	handleProtocolMessage(e) {
		return super.handleProtocolMessage(e) ? !0 : e.cmd === "resolverready" ? (this.resolver.markSupported(), !0) : e.cmd === "resolver" && e.evidence ? (this.resolver.record(e.evidence), !0) : !1;
	}
	get supportsHeapCheckpoints() {
		return this.capabilities?.heapCheckpoints === !0;
	}
	get supportsLineCheckpoints() {
		return this.supportsHeapCheckpoints && this.capabilities?.lineCheckpoints === !0;
	}
	get supportsFileCheckpoints() {
		return this.supportsHeapCheckpoints && this.capabilities?.fileCheckpoints === !0;
	}
	get supportsResumeRecorder() {
		return this.supportsHeapCheckpoints && this.capabilities?.resumeRecorder === !0;
	}
	get supportsPagePreview() {
		return this.capabilities?.pagePreview === !0;
	}
	async dropHeapCheckpoints(e) {
		!this.worker || !this.supportsHeapCheckpoints || await this.postMessageWithResponse({
			cmd: "dropheapcheckpoints",
			ids: e
		}, "cmd:dropheapcheckpoints");
	}
	async run(e, t) {
		if (this.status !== "ready" || !this.worker) return {
			success: !1,
			log: "engine not ready",
			out: null
		};
		this.status = "compiling", this.resolver.begin();
		let i = await this.postMessageWithResponse({
			...t,
			cmd: e
		}, "cmd:compile"), a = this.resolver.finish();
		this.status = "ready";
		let o = i.log || "", s = r(o);
		return {
			success: !s && i.result === "ok" && (i.status === 0 || i.status === 1),
			log: o,
			out: n(i.pdf, s),
			...i.inputFiles ? { inputFiles: i.inputFiles } : {},
			...typeof i.inputFilesComplete == "boolean" ? { inputFilesComplete: i.inputFilesComplete } : {},
			...a ? { resolver: a } : {},
			message: i
		};
	}
	loadBloom(e) {
		this.worker?.postMessage({
			cmd: "loadbloom",
			data: e
		});
	}
	preloadTexlive(e, t, n, r) {
		this.worker?.postMessage({
			cmd: "preloadtexlive",
			format: e,
			filename: t,
			data: n,
			source: r
		}, [n]);
	}
	preload404(e, t) {
		e.length !== 0 && this.worker?.postMessage({
			cmd: "preload404",
			entries: e,
			source: t
		});
	}
	async dumpCache() {
		if (!this.worker) return {
			files: [],
			notFound: []
		};
		let e = await this.postMessageWithResponse({ cmd: "dumpcache" }, "cmd:dumpcache");
		return {
			files: e.files ?? [],
			notFound: e.notFound ?? []
		};
	}
};
//#endregion
export { c as CompileWorkerDriver, s as WasmTexWorker };

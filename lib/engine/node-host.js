import { setWorkerFactory as e } from "./worker-host.js";
import { readFileSync as t, realpathSync as n, statSync as r } from "node:fs";
import { isAbsolute as i, relative as a, resolve as o, sep as s } from "node:path";
import { Worker as c } from "node:worker_threads";
//#region src/engine/node-host.ts
var l = !1, u = "\nconst { parentPort, workerData, threadId } = require('node:worker_threads')\nconst { readFileSync, unlinkSync } = require('node:fs')\nconst { execFileSync } = require('node:child_process')\nconst { dirname, resolve } = require('node:path')\nconst { fileURLToPath } = require('node:url')\nlet __xhrSeq = 0\nglobalThis.self = globalThis\nself.location = { href: 'file://' + workerData.workerPath + workerData.search, origin: 'file://', search: workerData.search }\nself.postMessage = (m) => parentPort.postMessage(m)\nconst messageListeners = new Set()\nself.addEventListener = (t, fn) => { if (t === 'message') messageListeners.add(fn) }\nself.removeEventListener = (t, fn) => { if (t === 'message') messageListeners.delete(fn) }\nparentPort.on('message', (m) => {\n  const event = { data: m }\n  for (const listener of messageListeners) listener(event)\n  if (self.onmessage) self.onmessage(event)\n})\nglobalThis.importScripts = (...sources) => {\n  for (const source of sources) {\n    const path = source.startsWith('file:')\n      ? fileURLToPath(source)\n      : resolve(dirname(workerData.workerPath), source)\n    ;(0, eval)(readFileSync(path, 'utf8'))\n  }\n}\n// Synchronous file resolver for the kpse hook — sync HTTP via curl. The driver's\n// format/bloom/warmup preloads cover most files, so this fires for few on-demand ones.\nglobalThis.XMLHttpRequest = class {\n  constructor() { this._headers = {} }\n  open(_method, url) { this._url = url }\n  setRequestHeader() {}\n  set responseType(v) { this._rt = v }\n  get responseType() { return this._rt }\n  getResponseHeader(name) { return this._headers[String(name).toLowerCase()] || null }\n  send() {\n    const hf = require('node:path').join(require('node:os').tmpdir(), 'wasmtex-h-' + process.pid + '-' + threadId + '-' + (++__xhrSeq))\n    try {\n      // --compressed: send Accept-Encoding and transparently decode Content-Encoding:gzip,\n      // matching the browser's XHR. Without it, a gzip-encoded CDN asset (e.g. the ICU data\n      // file icudt68l.dat) reaches the engine still gzipped → ICU udata_setCommonData fails\n      // (\"cannot read font names\") and XeLaTeX can't resolve fonts by name.\n      const body = execFileSync(\n        'curl',\n        ['-fsSL', '--compressed', '--max-time', String(this.timeout > 0 ? this.timeout / 1000 : 150), '-D', hf, this._url],\n        { maxBuffer: 512 * 1024 * 1024 },\n      )\n      this.status = 200\n      this.response = this._rt === 'arraybuffer'\n        ? body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength)\n        : body.toString('latin1')\n      this.responseText = this._rt === 'arraybuffer' ? undefined : body.toString('latin1')\n      try {\n        for (const line of readFileSync(hf, 'utf8').split(String.fromCharCode(10))) {\n          const t = line.trim(); const i = t.indexOf(':')\n          if (i > 0) this._headers[t.slice(0, i).trim().toLowerCase()] = t.slice(i + 1).trim()\n        }\n      } catch (_h) {}\n    } catch (error) {\n      // Cloudflare may reset an HTTP/2 stream after sending an error response,\n      // in which case curl exits 56 rather than 22. Trust an actual HTTP status\n      // captured in the response headers, never the transport exit code alone.\n      let httpStatus = null\n      try {\n        for (const line of readFileSync(hf, 'utf8').split(String.fromCharCode(10))) {\n          const match = /^HTTP\\/\\S+ (\\d{3})/.exec(line.trim())\n          if (match) httpStatus = Number(match[1])\n        }\n      } catch (_h) {}\n      if (httpStatus !== null && httpStatus >= 400) {\n        this.status = httpStatus\n        this.response = null\n      } else {\n        if (error.status === 28) error.name = 'TimeoutError'\n        throw error\n      }\n    } finally {\n      try { unlinkSync(hf) } catch (_u) {}\n    }\n  }\n}\nself.__wasmtexWasmBinary = readFileSync(workerData.wasmPath)\n;(0, eval)(readFileSync(workerData.workerPath, 'utf8'))\n", d = !!process.env.WASMTEX_NODE_DEBUG, f = (...e) => {
	d && console.error("[node-host]", ...e);
};
function p(e, t, n = "") {
	let r = new c(u, {
		eval: !0,
		workerData: {
			workerPath: e,
			wasmPath: t,
			search: n
		}
	}), i = [], a = null, o = null, s = !1, l = null, p = null, m = (e) => {
		s || l || (l = e, i.length = 0, o ? o(e) : p = e);
	};
	return r.on("message", (e) => {
		s || l || (d && f("recv", e?.cmd ?? e?.result), a ? a({ data: e }) : i.push(e));
	}), r.on("error", (e) => {
		f("worker error", String(e)), m(e);
	}), r.on("exit", (e) => {
		m(/* @__PURE__ */ Error(`Node engine worker exited unexpectedly (code ${e})`));
	}), {
		postMessage(e, t) {
			if (l) throw l;
			d && f("send", e?.cmd), r.postMessage(e, t ?? []);
		},
		get onmessage() {
			return a;
		},
		set onmessage(e) {
			if (a = e, e) for (let t of i.splice(0)) e({ data: t });
		},
		get onerror() {
			return o;
		},
		set onerror(e) {
			if (o = e, e && p) {
				let t = p;
				p = null, e(t);
			}
		},
		terminate() {
			s = !0, i.length = 0, p = null, r.terminate();
		}
	};
}
function m(e, t) {
	let n = a(e, t);
	return n === "" || n !== ".." && !n.startsWith(`..${s}`) && !i(n);
}
function h(e, t, n) {
	let r;
	try {
		r = new URL(e);
	} catch {
		return {
			matched: !1,
			localPath: null
		};
	}
	if (r.origin !== t.origin || !r.pathname.startsWith(t.pathname)) return {
		matched: !1,
		localPath: null
	};
	let i = [];
	for (let e of r.pathname.slice(t.pathname.length).split("/")) {
		let t;
		try {
			t = decodeURIComponent(e);
		} catch {
			return {
				matched: !0,
				localPath: null
			};
		}
		if (t === "." || t === ".." || t.includes("/") || t.includes("\\") || t.includes("\0")) return {
			matched: !0,
			localPath: null
		};
		t && i.push(t);
	}
	let a = o(n, ...i);
	return {
		matched: !0,
		localPath: m(n, a) ? a : null
	};
}
function g(e, t) {
	if (!e) return null;
	try {
		let i = n(e);
		return m(t, i) && r(i).isFile() ? i : null;
	} catch {
		return null;
	}
}
function _(e) {
	if (l) throw Error("Node worker host is already installed; dispose it first");
	l = !0;
	try {
		return v(e);
	} catch (e) {
		throw l = !1, e;
	}
}
function v(r) {
	let i = globalThis.fetch, a = r.baseFetch ?? i, o = new URL(r.assetBaseUrl.endsWith("/") ? r.assetBaseUrl : `${r.assetBaseUrl}/`);
	o.search = "", o.hash = "";
	let s = n(r.publicDir), c = (async (e, n) => {
		let r = typeof e == "string" ? e : e instanceof Request ? e.url : e.toString(), i = h(r, o, s);
		if (i.matched) {
			let e = g(i.localPath, s), n = e !== null;
			return f("fetch local", n ? "HIT" : "404", r), n ? new Response(t(e)) : new Response(null, { status: 404 });
		}
		return f("fetch cdn", r), a(e, n);
	}), u = e((e) => {
		let t = h(e, o, s), n = t.matched ? g(t.localPath, s) : null;
		if (!n) throw Error(`worker asset is outside publicDir or missing: ${e}`);
		let r = new URL(e).search, i = new URLSearchParams(r).get("engine") === "checkpoint" && g(n.replace(/\.worker\.js$/, "-checkpoint.js"), s) ? g(n.replace(/\.worker\.js$/, "-checkpoint.wasm"), s) : null, a = i ?? g(n.replace(/\.worker\.js$/, ".wasm"), s);
		if (!a) throw Error(`WASM asset is outside publicDir or missing: ${e}`);
		return p(n, a, i ? r : "");
	});
	try {
		globalThis.fetch = c;
	} catch (e) {
		throw u(), e;
	}
	let d = !1;
	return { dispose() {
		if (!d) {
			d = !0;
			try {
				globalThis.fetch === c && (globalThis.fetch = i);
			} finally {
				u(), l = !1;
			}
		}
	} };
}
//#endregion
export { _ as installNodeWorkerHost };

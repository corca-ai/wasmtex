import { isAssetResponse as e } from "./asset-response.js";
import { readResponseWithProgress as t } from "./fetch-gz.js";
import { PRELOAD_FILES as n } from "./texlive-manifest.js";
//#region src/engine/transport-prefetch.ts
var r = 128, i = 8388608, a = 1048576, o = 8, s = /^(?:cm(?:r|mi|sy)(?:5|7|10)|cmex10|cmbx(?:10|12)|cmti10|msbm10)\.pfb$/, c = n.filter((e) => e.format === 32 ? s.test(e.filename) : e.format !== 26 || !/^(?:article\.cls|ams.*\.sty)$/.test(e.filename));
function l(e) {
	let t = e.replace(/(^|[^\\])(?:\\\\)*%[^\n]*/g, "$1"), n = [];
	for (let e of t.matchAll(/\\(documentclass|LoadClass(?:WithOptions)?|usepackage|RequirePackage(?:WithOptions)?)\s*(?:\[[^\]]*\]\s*)?\{([^{}]*)\}/g)) {
		let t = /class/i.test(e[1]) ? ".cls" : ".sty";
		for (let r of e[2].split(",").map((e) => e.trim())) /^[A-Za-z0-9][A-Za-z0-9_.-]*$/.test(r) && n.push({
			format: 26,
			filename: r + t
		});
	}
	for (let e of t.matchAll(/\\(?:input|InputIfFileExists|@input)\s*\{?([A-Za-z0-9][A-Za-z0-9_.-]*\.(?:sty|cls|def|clo|fd|cfg))(?=[\s}])/g)) n.push({
		format: 26,
		filename: e[1]
	});
	return n;
}
async function u(s, u, d, f = /* @__PURE__ */ new Set()) {
	let p = [], m = /* @__PURE__ */ new Set(), h = (e) => {
		for (let t of e) {
			let e = `${t.format}/${t.filename}`;
			m.size >= r || m.has(e) || f.has(e) || (m.add(e), p.push(t));
		}
	}, g = !1;
	for (let e of s) h(l(e)), g ||= /\$|\\(?:\[|\(|begin\s*\{(?:equation|align|gather)|(?:usepackage|RequirePackage)\s*(?:\[[^\]]*\])?\s*\{[^}]*ams)/.test(e);
	f.size === 0 && h(g ? c : n.filter((e) => [
		"l3backend-pdftex.def",
		"size10.clo",
		"cmr10.pfb"
	].includes(e.filename)));
	let _ = [], v = 0, y = () => !d.aborted && v < i;
	async function b(n) {
		let r = await fetch(`${u}pdftex/${n.format}/${n.filename}`, { signal: d });
		if (!e(r)) {
			await r.body?.cancel();
			return;
		}
		let o = (await t(r, void 0, (e) => {
			if (e > a) throw RangeError("Speculative response exceeds byte limit");
		}, d)).buffer;
		!y() || o.byteLength > a || v + o.byteLength > i || (v += o.byteLength, _.push({
			...n,
			data: o,
			fileId: r.headers.get("fileid")
		}), n.format === 26 && h(l(new TextDecoder().decode(o))));
	}
	async function x() {
		for (; p.length && y();) {
			let e = p.shift();
			try {
				await b(e);
			} catch {}
		}
	}
	return await Promise.all(Array.from({ length: o }, () => x())), _;
}
//#endregion
export { l as declaredTexFiles, u as prefetchTexliveResponses };

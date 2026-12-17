import { stripTexComments as e } from "./tex-comments.js";
import { isAssetResponse as t } from "./asset-response.js";
import { readResponseWithProgress as n } from "./fetch-gz.js";
import { PRELOAD_FILES as r } from "./texlive-manifest.js";
//#region src/engine/transport-prefetch.ts
var i = 128, a = 8388608, o = 1048576, s = 8, c = /^(?:cm(?:r|mi|sy)(?:5|7|10)|cmex10|cmbx(?:10|12)|cmti10|msbm10)\.pfb$/, l = r.filter((e) => e.format === 32 ? c.test(e.filename) : e.format !== 26 || !/^(?:article\.cls|ams.*\.sty)$/.test(e.filename));
function u(t) {
	let n = e(t), r = [];
	for (let e of n.matchAll(/\\(documentclass|LoadClass(?:WithOptions)?|usepackage|RequirePackage(?:WithOptions)?)\s*(?:\[[^\]]*\]\s*)?\{([^{}]*)\}/g)) {
		let t = /class/i.test(e[1]) ? ".cls" : ".sty";
		for (let n of e[2].split(",").map((e) => e.trim())) /^[A-Za-z0-9][A-Za-z0-9_.-]*$/.test(n) && r.push({
			format: 26,
			filename: n + t
		});
	}
	for (let e of n.matchAll(/\\(?:input|InputIfFileExists|@input)\s*\{?([A-Za-z0-9][A-Za-z0-9_.-]*\.(?:sty|cls|def|clo|fd|cfg))(?=[\s}])/g)) r.push({
		format: 26,
		filename: e[1]
	});
	return r;
}
async function d(e, c, d, f = /* @__PURE__ */ new Set()) {
	let p = [], m = /* @__PURE__ */ new Set(), h = (e) => {
		for (let t of e) {
			let e = `${t.format}/${t.filename}`;
			m.size >= i || m.has(e) || f.has(e) || (m.add(e), p.push(t));
		}
	}, g = !1;
	for (let t of e) h(u(t)), g ||= /\$|\\(?:\[|\(|begin\s*\{(?:equation|align|gather)|(?:usepackage|RequirePackage)\s*(?:\[[^\]]*\])?\s*\{[^}]*ams)/.test(t);
	f.size === 0 && h(g ? l : r.filter((e) => [
		"l3backend-pdftex.def",
		"size10.clo",
		"cmr10.pfb"
	].includes(e.filename)));
	let _ = [], v = 0, y = () => !d.aborted && v < a;
	async function b(e) {
		let r = await fetch(`${c}pdftex/${e.format}/${e.filename}`, { signal: d });
		if (!t(r)) {
			await r.body?.cancel();
			return;
		}
		let i = (await n(r, void 0, (e) => {
			if (e > o) throw RangeError("Speculative response exceeds byte limit");
		}, d, o)).buffer;
		!y() || i.byteLength > o || v + i.byteLength > a || (v += i.byteLength, _.push({
			...e,
			data: i,
			fileId: r.headers.get("fileid")
		}), e.format === 26 && h(u(new TextDecoder().decode(i))));
	}
	async function x() {
		for (; p.length && y();) {
			let e = p.shift();
			try {
				await b(e);
			} catch {}
		}
	}
	return await Promise.all(Array.from({ length: s }, () => x())), _;
}
//#endregion
export { u as declaredTexFiles, d as prefetchTexliveResponses };

//#region src/engine/fetch-gz.ts
var e = class {
	hint;
	direct;
	overflow = [];
	loaded = 0;
	constructor(e) {
		this.hint = e;
	}
	append(e) {
		if (!e.length) return;
		let t = this.loaded + e.length;
		!this.loaded && t <= this.hint && this.hint <= 16777216 && (this.direct = new Uint8Array(this.hint)), this.direct && t <= this.direct.length ? this.direct.set(e, this.loaded) : this.overflow.push(e), this.loaded = t;
	}
	finish() {
		if (this.direct && this.direct.length === this.loaded) return this.direct;
		let e = new Uint8Array(this.loaded), t = this.loaded;
		for (let n = this.overflow.length - 1; n >= 0; n--) {
			let r = this.overflow[n];
			t -= r.length, e.set(r, t);
		}
		return this.direct && e.set(this.direct.subarray(0, t)), e;
	}
};
function t(e, t, n) {
	return !e.headers.has("Content-Encoding") && t <= n ? t : 0;
}
async function n(n, r, i, a, o = 16777216) {
	a?.throwIfAborted();
	let s = Number.parseInt(n.headers.get("Content-Length") || "0", 10);
	if (!n.body) {
		let e = new Uint8Array(await n.arrayBuffer());
		return a?.throwIfAborted(), e.length && i?.(e.length), a?.throwIfAborted(), e;
	}
	let c = n.body.getReader(), l = () => {
		c.cancel(a?.reason).catch(() => void 0);
	};
	a?.addEventListener("abort", l, { once: !0 });
	let u = new e(t(n, s, o)), d = 0;
	try {
		for (;;) {
			let { done: e, value: t } = await c.read();
			if (a?.throwIfAborted(), e) break;
			t.length && (d += t.length, i?.(d), a?.throwIfAborted(), u.append(t), Number.isFinite(s) && s > 0 && r?.(Math.min(100, Math.round(d / s * 100))));
		}
	} catch (e) {
		throw await c.cancel(e).catch(() => void 0), e;
	} finally {
		a?.removeEventListener("abort", l), c.releaseLock();
	}
	return u.finish();
}
//#endregion
export { n as readResponseWithProgress };

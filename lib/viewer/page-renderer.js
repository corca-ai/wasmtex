//#region src/viewer/page-renderer.ts
var e = 16 * 2 ** 20;
function t(e) {
	return e.width * e.height * 4;
}
function n(e) {
	e.width = 0, e.height = 0;
}
var r = class {
	canvasPool = [];
	destroyed = !1;
	async renderPage(e, t, r) {
		this.assertLive();
		let i = await e.getPage(t);
		this.assertLive();
		let a = i.getViewport({ scale: r }), o = document.createElement("div");
		o.className = "pdf-page-container", o.dataset.pageNum = String(t);
		let s = this.acquireCanvas(), c = window.devicePixelRatio || 1, l = Math.floor(a.width * c), u = Math.floor(a.height * c);
		(s.width !== l || s.height !== u) && (s.width = l, s.height = u), s.style.width = `${a.width}px`, s.style.height = `${a.height}px`, s.style.aspectRatio = `${a.width} / ${a.height}`;
		let d = s.getContext("2d");
		d.setTransform(c, 0, 0, c, 0, 0);
		try {
			return await i.render({
				canvasContext: d,
				viewport: a,
				canvas: s
			}).promise, this.assertLive(), o.appendChild(s), {
				wrapper: o,
				canvas: s,
				pageNum: t
			};
		} catch (e) {
			throw n(s), e;
		}
	}
	recycle(r) {
		for (let i of r) {
			let r = this.canvasPool.reduce((e, n) => e + t(n), 0);
			!this.destroyed && this.canvasPool.length < 2 && r + t(i) <= e ? this.canvasPool.push(i) : n(i);
		}
	}
	destroy() {
		this.destroyed = !0;
		for (let e of this.canvasPool) n(e);
		this.canvasPool = [];
	}
	assertLive() {
		if (this.destroyed) throw Error("Page renderer has been destroyed");
	}
	acquireCanvas() {
		return this.canvasPool.pop() ?? document.createElement("canvas");
	}
};
//#endregion
export { r as PageRenderer };

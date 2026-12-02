//#region src/engine/rerun-controller.ts
function e(e) {
	return e.includes("Rerun to get cross-references right") || e.includes("Rerun to get citations correct") || e.includes("Rerun to get outlines right") || e.includes("Rerun LaTeX") || e.includes("Please rerun LaTeX") || e.includes("Label(s) may have changed. Rerun") || e.includes("Please (re)run Biber") || e.includes("Please (re)run BibTeX");
}
var t = class {
	maxReruns;
	count = 0;
	lastSignature = null;
	constructor(e = 5) {
		this.maxReruns = e;
	}
	reset() {
		this.count = 0, this.lastSignature = null;
	}
	decide(t, n, r = !1) {
		return !e(t) && !r ? (this.count = 0, this.lastSignature = null, { rerun: !1 }) : this.count >= this.maxReruns ? {
			rerun: !1,
			stopped: "limit"
		} : !r && this.lastSignature !== null && n === this.lastSignature ? {
			rerun: !1,
			stopped: "no-progress"
		} : (this.count++, this.lastSignature = n, { rerun: !0 });
	}
};
function n(e) {
	return e ?? "";
}
//#endregion
export { t as RerunController, e as needsRerun, n as signatureOf };

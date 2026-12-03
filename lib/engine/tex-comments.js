//#region src/engine/tex-comments.ts
function e(e) {
	if (!e.includes("%")) return e;
	let n = "", r = 0, i = !1;
	for (let a = 0; a < e.length; a++) {
		let o = e[a];
		if (o === "\\") {
			i = !i;
			continue;
		}
		if (o === "%" && !i) {
			n += e.slice(r, a);
			do
				a++;
			while (a < e.length && !t(e[a]));
			r = a;
		}
		i = !1;
	}
	return n + e.slice(r);
}
function t(e) {
	return e === "\n" || e === "\r" || e === "\u2028" || e === "\u2029";
}
//#endregion
export { e as stripTexComments };

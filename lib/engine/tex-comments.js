//#region src/engine/tex-comments.ts
function e(e, t) {
	let n = t;
	for (; n > 0 && e.charCodeAt(n - 1) === 92;) n--;
	return (t - n) % 2 == 1;
}
function t(t) {
	let n = t.indexOf("%");
	if (n < 0) return t;
	let r = /[\r\n\u2028\u2029]/g, i = "", a = 0;
	for (; n >= 0;) {
		if (e(t, n)) {
			n = t.indexOf("%", n + 1);
			continue;
		}
		i += t.slice(a, n), r.lastIndex = n + 1;
		let o = r.exec(t);
		if (!o) return i;
		a = o.index, n = t.indexOf("%", a + 1);
	}
	return a ? i + t.slice(a) : t;
}
function n(t, n, r) {
	let i = /[\r\n]/g;
	for (let a = n.exec(t); a; a = n.exec(t)) if (!e(t, a.index)) {
		if (a[0] !== "%") {
			if (!r(a)) return;
			continue;
		}
		if (i.lastIndex = n.lastIndex, !i.test(t)) return;
		n.lastIndex = i.lastIndex;
	}
}
//#endregion
export { n as activeCommands, t as stripTexComments };

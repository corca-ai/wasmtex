import { buildLineStarts as e, offsetToLineCol as t } from "./source-position.js";
//#region src/lsp/bib-parser.ts
function n(e, t) {
	let n = /* @__PURE__ */ new Map();
	for (let t of e.listFiles()) {
		if (!t.endsWith(".bib")) continue;
		let r = e.readFile(t);
		typeof r == "string" && n.set(t, d(r, t));
	}
	t.replaceBibFiles(n);
}
var r = (e) => e >= "a" && e <= "z" || e >= "A" && e <= "Z", i = (e) => e === " " || e === "	" || e === "\n" || e === "\r" || e === "\f" || e === "\v" || e > "" && /\s/.test(e), a = (e) => r(e) || e >= "0" && e <= "9" || e === "_" || e === "-" || e === ":" || e === ".";
function o(e) {
	let t = /* @__PURE__ */ new Map(), n = /* @__PURE__ */ new Map(), r = 0;
	for (let i = 0; i < e.length; i++) {
		let a = e[i];
		if (a === "\\") i++;
		else if (a === "{") r++;
		else if (a === "}") r--;
		else if (a === "\"") {
			let e = n.get(r);
			e !== void 0 && t.set(e, i), n.set(r, i);
		}
	}
	return t;
}
var s = class {
	src;
	pos = 0;
	strings = /* @__PURE__ */ new Map();
	stringDefinitions = [];
	entries = [];
	quoteEnds = null;
	constructor(e) {
		this.src = e;
	}
	parse() {
		for (; this.pos < this.src.length && this.skipToAt();) this.readEntryOrCommand();
		return this.entries;
	}
	getStrings() {
		return this.stringDefinitions;
	}
	skipToAt() {
		for (; this.pos < this.src.length && this.src[this.pos] !== "@";) this.pos++;
		return this.pos < this.src.length;
	}
	skipWs() {
		for (; this.pos < this.src.length && i(this.src[this.pos]);) this.pos++;
	}
	readName() {
		let e = this.pos;
		for (; this.pos < this.src.length && a(this.src[this.pos]);) this.pos++;
		return this.src.slice(e, this.pos);
	}
	readEntryOrCommand() {
		this.pos++;
		let e = this.readName().toLowerCase();
		this.skipWs();
		let t = this.src[this.pos];
		if (t !== "{" && t !== "(") return;
		let n = t === "{" ? "}" : ")";
		this.pos++, e === "string" ? this.readString(n) : e === "preamble" ? (this.readValue(), this.skipBalanced(n)) : e === "comment" ? this.skipBalanced(n) : this.readEntry(e, n);
	}
	readString(e) {
		this.skipWs();
		let t = this.pos, n = this.readName().toLowerCase();
		if (this.skipWs(), this.src[this.pos] === "=") {
			this.pos++;
			let e = this.readValue();
			this.strings.set(n, e), n && this.stringDefinitions.push({
				name: n,
				value: e,
				nameOffset: t
			});
		}
		this.skipBalanced(e);
	}
	readEntry(e, t) {
		this.skipWs();
		let n = this.pos, r = {
			type: e,
			key: this.readUntil([",", t]).trim(),
			keyOffset: n,
			fields: {}
		};
		this.src[this.pos] === "," && this.pos++, this.readFields(r, t), r.key && this.entries.push(r);
	}
	readFields(e, t) {
		for (; this.pos < this.src.length;) {
			if (this.skipWs(), this.src[this.pos] === t || this.pos >= this.src.length) {
				this.pos++;
				return;
			}
			let n = this.readName().toLowerCase();
			this.skipWs(), this.src[this.pos] === "=" ? (this.pos++, e.fields[n] = this.readValue()) : n || this.pos++, this.skipWs(), this.src[this.pos] === "," && this.pos++;
		}
	}
	readValue() {
		let e = [];
		for (;;) {
			this.skipWs();
			let t = this.src[this.pos];
			if (t === "{" || t === "\"") e.push(this.readDelimited());
			else if (t !== void 0 && a(t)) e.push(this.readBareValue());
			else break;
			if (this.skipWs(), this.src[this.pos] === "#") this.pos++;
			else break;
		}
		return e.join("");
	}
	finishDelimited(e, t) {
		if (t) {
			this.quoteEnds ??= o(this.src);
			let t = this.quoteEnds.get(e - 1);
			t !== void 0 && (this.pos = t);
		}
		let n = this.src.slice(e, this.pos);
		return this.pos < this.src.length && this.pos++, n;
	}
	readDelimited() {
		let e = this.src[this.pos] === "{" ? "}" : "\"", t = this.pos + 1;
		this.pos++;
		let n = +(e === "}");
		for (; this.pos < this.src.length;) {
			let t = this.src[this.pos];
			if (t === "\\") {
				this.pos += 2;
				continue;
			}
			if (t === "{" ? n++ : t === "}" && n--, t === e && (e === "\"" || n === 0)) break;
			this.pos++;
		}
		return this.finishDelimited(t, e === "\"" && n > 0);
	}
	readBareValue() {
		let e = this.readName();
		return this.strings.get(e.toLowerCase()) ?? e;
	}
	readUntil(e) {
		let t = this.pos;
		for (; this.pos < this.src.length && !e.includes(this.src[this.pos]);) this.pos++;
		return this.src.slice(t, this.pos);
	}
	skipBalanced(e) {
		let t = e === "}" ? "{" : "(", n = 1;
		for (; this.pos < this.src.length && n > 0;) {
			let r = this.src[this.pos];
			r === t ? n++ : r === e && n--, this.pos++;
		}
	}
};
function c(e) {
	let t = new Map(e.map((e) => [e.key.toLowerCase(), e])), n = (e) => e ? t.get(e.toLowerCase()) : void 0;
	for (let t of e) l(t, n(t.fields.crossref)), l(t, n(t.fields.xdata));
}
function l(e, t) {
	if (t) for (let [n, r] of Object.entries(t.fields)) n in e.fields || (e.fields[n] = r);
}
function u(e) {
	return e.replace(/[{}]/g, "").replace(/\s+/g, " ").trim();
}
function d(n, r) {
	let i = new s(n), a = i.parse();
	c(a);
	let o = e(n);
	return {
		entries: a.filter((e) => e.type !== "string" && e.type !== "preamble" && e.type !== "comment").map((e) => {
			let { line: n, column: i } = t(o, e.keyOffset), a = {};
			for (let [t, n] of Object.entries(e.fields)) a[t] = u(n);
			let s = {
				key: e.key,
				type: e.type,
				location: {
					file: r,
					line: n,
					column: i
				},
				fields: a
			};
			a.title && (s.title = a.title), a.author && (s.author = a.author), a.year && (s.year = a.year);
			let c = a.journal ?? a.booktitle ?? a.publisher;
			return c && (s.journal = c), s;
		}),
		strings: i.getStrings().map((e) => {
			let { line: n, column: i } = t(o, e.nameOffset);
			return {
				name: e.name,
				value: u(e.value),
				location: {
					file: r,
					line: n,
					column: i
				}
			};
		})
	};
}
function f(e, t) {
	return d(e, t).entries;
}
function p(e) {
	let t = [e.author, e.year ? `(${e.year})` : ""].filter(Boolean).join(" "), n = [];
	return t && n.push(t), e.title && n.push(`*${e.title}*`), e.journal && n.push(e.journal), n.join(". ");
}
//#endregion
export { p as formatReference, f as parseBibFile, d as parseBibFileData, n as rebuildBibIndex };

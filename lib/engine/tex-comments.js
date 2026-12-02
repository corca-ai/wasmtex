//#region src/engine/tex-comments.ts
function e(e) {
	return e.includes("%") ? e.replace(/(^|[^\\])((?:\\\\)*)%.*$/gm, "$1$2") : e;
}
//#endregion
export { e as stripTexComments };

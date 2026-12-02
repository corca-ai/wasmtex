//#region src/fs/save-outgoing.ts
function e(e, t, n) {
	return typeof e.getFile(t)?.content == "string" && (e.writeFile(t, n), !0);
}
//#endregion
export { e as saveOutgoingFile };

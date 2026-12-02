import { VirtualFS } from './virtual-fs.js';
/**
 * Persist the active text buffer back to the VFS when switching or exporting —
 * but ONLY if that path still contains text. A selected binary preview does not own
 * the hidden editor model. Saving a path that was deleted out from under the
 * editor (e.g. deleting the currently-open file, which then opens mainFile while
 * `currentFile` is still the deleted path) would RESURRECT it in the VFS with the editor's
 * stale content, so the deletion silently would not take effect. Returns whether a write
 * happened, so the caller can also skip the project-index update for a vanished file.
 */
export declare function saveOutgoingFile(fs: VirtualFS, path: string, value: string): boolean;

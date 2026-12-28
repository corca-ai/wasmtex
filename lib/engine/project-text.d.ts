import { VirtualFS } from '../fs/virtual-fs.js';
/** Internal immutable view, replaced on the first VFS mutation after publication. */
export declare function projectText(fs: VirtualFS): Map<string, string>;
export declare function snapshotWithMain(files: Map<string, string>, main: string, source: string): Map<string, string>;

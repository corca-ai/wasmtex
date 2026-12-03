import { completionFileDigest } from './completion-snapshot.js';
import { BinaryStore } from './persistent-cache.js';
export interface PreambleCacheIdentity {
    engineBuildId: string;
    /** Present only with an explicit format-source override; absence preserves legacy keys. */
    formatUrl?: string;
    mirrorRevision: string;
    texliveUrl: string;
    texliveYear: string;
}
export interface PreambleProjectDependency {
    path: string;
    sha256: string;
}
export interface DurablePreambleSnapshot {
    key: string;
    workerHash: string;
    format: ArrayBuffer;
    inputFiles: string[];
    projectDependencies: PreambleProjectDependency[];
}
export interface PreambleSnapshotCacheOptions {
    store?: BinaryStore;
    maxBytes?: number;
    now?: () => number;
}
export declare const preambleSha256: typeof completionFileDigest;
export declare function durablePreambleKey(identity: PreambleCacheIdentity, preamble: string): Promise<string>;
/** Bounded persistent store for document-specific pdfLaTeX preamble formats. */
export declare class PreambleSnapshotCache {
    private readonly store;
    private readonly maxBytes;
    private readonly now;
    private operationChain;
    private generation;
    constructor(options?: PreambleSnapshotCacheOptions);
    private indexKey;
    private metaKey;
    private formatKey;
    private readIndex;
    private writeIndex;
    private enqueue;
    load(key: string): Promise<DurablePreambleSnapshot | null>;
    private doLoad;
    save(snapshot: DurablePreambleSnapshot): Promise<void>;
    /** Reject persistence prepared before clear(), including asynchronous dependency hashes. */
    saveFrom(read: () => Promise<DurablePreambleSnapshot>): Promise<void>;
    private doSave;
    private evict;
    private delete;
    clear(): Promise<void>;
}

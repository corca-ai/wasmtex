import { AssetDownloadEvent } from './engine/asset-download.js';
import { AccessibleExportOptions } from './engine/accessible-export.js';
import { BackendRegistry } from './engine/backend-registry.js';
import { EngineDetection, EngineOption } from './engine/engine-select.js';
import { EpsConverter } from './engine/eps-graphics.js';
import { HeapCheckpointOptions } from './engine/heap-checkpoints.js';
import { TikzExternalizationOptions } from './engine/tikz-externalization.js';
import { ProjectIndex } from './lsp/project-index.js';
import { AccessibleExportResult, CompileResult, CompilerRetentionStats, CompletionSnapshotState, LoadProgressEvent, PagePreviewResult, PreviewCompileResult, TexliveVersion, WarmupCache } from './types.js';
export type { AssetDownloadEvent } from './engine/asset-download.js';
export type { EpsConversionRequest, EpsConverter } from './engine/eps-graphics.js';
export type { BackendStageContract, ToolBackend, WasmTexBackendStages } from './backend-api.js';
export * from './backend-api.js';
export { BackendRegistry, BIBER_STAGE, BIBTEX_STAGE, INDEX_STAGE } from './backend-api.js';
export type { AccessibleExportOptions } from './engine/accessible-export.js';
export { COMPLETION_SNAPSHOT_MAX_ESTIMATED_BYTES, COMPLETION_SNAPSHOT_SCHEMA_VERSION, } from './engine/completion-snapshot.js';
export type { EngineDetection } from './engine/engine-select.js';
export type { AccessibleExportResult, CompilePhaseTimings, CompilerRetentionStats, CompletionSnapshot, CompletionSnapshotCollection, CompletionSnapshotCommand, CompletionSnapshotEngine, CompletionSnapshotEvidence, CompletionSnapshotFieldName, CompletionSnapshotFields, CompletionSnapshotIdentity, CompletionSnapshotKey, CompletionSnapshotKeyFamily, CompletionSnapshotProfile, CompletionSnapshotResource, CompletionSnapshotState, CompletionSnapshotValue, DependencyManifest, DependencyManifestCoverage, DependencyManifestIncompleteReason, DependencyManifestSource, DependencyManifestStage, PagePreviewResult, PdfPreviewParts, PreviewCompileResult, } from './types.js';
/**
 * One-shot accessible export without an interactive compiler: builds a compiler from
 * `options` (typically the TeX Live 2026 profile, whatever profile the editor uses), compiles
 * the project once with the tagging declaration in the main file, and disposes it. For hosts
 * whose preview profile predates the tagging kernel.
 */
export declare function compileAccessiblePdf(options: WasmTexCompilerOptions, exportOptions?: AccessibleExportOptions): Promise<AccessibleExportResult>;
/** Best-effort placement for a heap checkpoint during an already-needed full pass. */
export interface CompileOptions {
    /** Optional provisional full-document PDF from the first successful pass, before
     * bibliography/index/reference settling. Display only: never export or publish as
     * canonical output. Bytes are independently owned; observer exceptions are ignored.
     * No extra engine pass is run, and the final compile result remains authoritative. */
    onProgressPdf?: (frame: {
        pdf: Uint8Array;
        compileTime: number;
    }) => void;
    incrementalPreparation?: {
        path: string;
        offset: number;
    };
}
export interface WasmTexCompilerOptions {
    /** TeX Live version to use. Defaults to '2025'. */
    texliveVersion?: TexliveVersion;
    /** TexLive server endpoint. Defaults to the public CDN. */
    texliveUrl?: string;
    /** Base URL for WASM/static assets. */
    assetBaseUrl?: string;
    /** Optional base for compatible published .fmt assets; workers keep assetBaseUrl. */
    formatAssetBaseUrl?: string;
    /** Main TeX file name. Defaults to 'main.tex'. */
    mainFile?: string;
    /** Initial project files. Keys are file paths, values are content. */
    files?: Record<string, string | Uint8Array>;
    /** If true, do not attempt to preload the base .fmt file from the server. */
    skipFormatPreload?: boolean;
    /** If true, disable precompiled preamble snapshots and always run a full
     *  compile. An escape hatch for documents incompatible with preamble
     *  precompilation. Defaults to false (snapshots enabled). */
    disablePreambleSnapshot?: boolean;
    /** Enable the built-in persistent (IndexedDB) cache of fetched TeX Live assets.
     *  Silently no-ops where IndexedDB is unavailable. Defaults to false. */
    persistentCache?: boolean;
    /** Persist pdfLaTeX's document-specific preamble format in IndexedDB across
     *  compiler sessions. Requires `completionProfile.mirrorRevision`; otherwise
     *  it fails closed to the normal in-worker snapshot. Defaults to false. */
    persistentPreambleCache?: boolean;
    /** Pre-fetched TeX Live files from `warmup()`. */
    warmupCache?: WarmupCache;
    /** Called as the engine loads: the format download percentage and every TeX Live
     *  file fetched on demand. Hosts render a progress bar or the current file name
     *  instead of a blank wait. Warmup has its own `onProgress` (files done / total). */
    onAssetDownload?: (event: AssetDownloadEvent) => void;
    onLoadProgress?: (event: LoadProgressEvent) => void;
    /** Which TeX engine to use. `'auto'` (default) detects the engine from the main
     *  file (a `% !TEX program` comment, or fontspec/unicode-math/CJK/lua packages),
     *  falling back to pdfLaTeX. Set an explicit engine to override detection. */
    engine?: EngineOption;
    /** Observe each newly selected engine before initialization, including Auto changes.
     *  Optional host preparation must not mutate compiler inputs. Returned promises are
     *  not awaited; observer failures are reported without failing compilation. */
    onEngineSelected?: (selection: Readonly<EngineDetection>) => void | Promise<void>;
    /** Enable incremental compilation via mid-document checkpoints (#55, pdfLaTeX only):
     *  body edits after a page break re-typeset just the tail and splice it onto a cached
     *  head PDF — much faster on long documents. Needs the optional `pdf-lib` peer for
     *  splicing; falls back to a full compile when unavailable or unsafe (preamble or
     *  cross-reference changes). Defaults to false. */
    incremental?: boolean;
    /** Allow the Asyncify engine for arbitrary-line checkpoints when incremental is on.
     * Set false to use the plain engine and page-break checkpoints on memory-constrained
     * browser runtimes. Defaults to true; Node always uses the plain engine. */
    heapCheckpoints?: boolean;
    /** Retained arbitrary-line checkpoint limits; omitted values keep SDK defaults.
     * Applies to the browser pdfLaTeX heap path, not legacy page-break checkpoints.
     * A checkpoint exceeding the budget is dropped; full compilation still works. */
    heapCheckpointOptions?: Pick<HeapCheckpointOptions, 'maxCheckpoints' | 'maxBytes' | 'minHeadBytes'>;
    /** Heap checkpoints for LuaLaTeX: canonical compiles and page previews resume from the
     * paragraph before an edit. Loads the LuaHBTeX checkpoint build, which costs each frame a
     * few percent. A single image over `maxBytes` is refused before it is copied; a new image
     * that fits is held beside the retained ones until eviction. Omitted values keep the
     * heap-checkpoint defaults (4 / 320 MiB / 512 head bytes). Off unless set; independent
     * of `incremental`. */
    luatexHeapCheckpoints?: Pick<HeapCheckpointOptions, 'maxCheckpoints' | 'maxBytes' | 'minHeadBytes'> | undefined;
    /** TikZ/pgfplots figure externalization (#82). By default (`mode: 'document'`) a document
     *  that calls `\tikzexternalize` gets its figures rendered by a pool of sibling compilers
     *  and cached by the library's own MD5, so a text edit recompiles no picture — instead of
     *  today's per-figure shell-escape error and inline fallback. `mode: 'auto'` extends this to
     *  documents that load TikZ but never call `\tikzexternalize`; `mode: 'off'` disables it. */
    tikzExternalization?: TikzExternalizationOptions;
    /** Per-stage backend registry (execution-model principle 3). The default for every
     *  stage is client/local, so nothing leaves the device. Register a **server** backend
     *  for a stage — e.g. a remote BibTeX/Biber for the `bibliography` stage — to offload
     *  that stage to an endpoint running the same deterministic engine; the client-first
     *  default stays intact for any stage left unregistered. */
    backends?: BackendRegistry;
    /** Convert EPS graphics on demand with a host-provided local or remote tool.
     * Absent by default. Shell escape stays disabled. */
    epsConverter?: EpsConverter;
    /** Stable identity for the compile profile that produced runtime completion evidence.
     *  Bind `mirrorRevision` when the TeX Live endpoint is immutable/catalog-backed. */
    completionProfile?: {
        id: string;
        mirrorRevision: string | null;
    };
}
type FileContent = string | Uint8Array;
/** A bounded, disposable sibling with no diagnostics, metadata or export authority. */
export interface PagePreviewSession {
    setFile(path: string, content: string | Uint8Array): void;
    previewPages(pageLimit: number, options?: PagePreviewOptions): Promise<PagePreviewResult | null>;
    dispose(): void;
}
/** `placement: true` lets a preview hold a span of the full PDF other than its first
 *  pages (an edited chapter alone) and always reports `firstPage`. */
export interface PagePreviewOptions {
    placement?: boolean;
}
export declare class WasmTexCompiler {
    private engine;
    private engineKind;
    private detection;
    /** Set when the document needs an engine whose artifact is not available. */
    private unavailable;
    private bibtexEngine;
    private makeindexEngine;
    /** Last successful index request; one root, bounded by the current .idx size. */
    private indexInput;
    /** Last generated bibliography request; a pass asking for the same one keeps its `.bbl`. */
    private bibliographyRequest;
    /** The request behind each secondary output, by output path. */
    private readonly secondaryRequests;
    private readonly secondaryBibliographies;
    /** The `\\bibcite` lines of each extra list's aux, which LaTeX's own rerun check can miss. */
    private readonly secondaryLabels;
    /** Incremental (checkpoint) compiler, set when `incremental` is on and the active
     *  engine is pdfLaTeX. Null otherwise (XeLaTeX/LuaLaTeX always do a full compile). */
    private incremental;
    /** Arbitrary-line checkpoints on the Asyncify engine build (#81); null when the engine
     *  cannot take them, in which case `incremental` (page-break checkpoints, #55) applies. */
    private heap;
    /** Checkpoint preparation shares the one pdfTeX worker with compile(). */
    private prebuildInFlight;
    private compileInFlight;
    private pagePreviewBaseline;
    private pagePreviewErrors;
    private pagePreviewRequiresCheckpoint;
    /** Whether a full compile has finished; until then an initial preview may run. */
    private compiled;
    /** Secondary sources edited since the baseline full compile (LuaLaTeX/XeLaTeX). */
    private previewEdits;
    private readonly operations;
    private initInFlight;
    private replacingProject;
    private disposalRevision;
    private inputRevision;
    private fs;
    private projectIndex;
    private completionDigests;
    private mainFile;
    private assetBaseUrl;
    private opts;
    private initialized;
    /** Outputs generated by auxiliary stages. They live in the VFS so LaTeX can read
     *  them, but are derived artifacts rather than host-editable project inputs. */
    private generatedFiles;
    private readonly projectEps;
    /** Worker-owned PDF bytes. The SDK retains only their paths and budget accounting. */
    private readonly preparedEps;
    /** Provenance is keyed by generated output so switching main files cannot attach
     *  one root's bibliography/index request to another root's derived artifact. */
    private generatedDependencyObservations;
    /** Stages attempted in the current compile, including failures with no output. */
    private currentAuxiliaryDependencies;
    /** The last successful full result's manifest seeds only the informational input
     *  list on an incremental result; the incremental manifest remains incomplete. */
    private lastFullDependencyManifest;
    /** Union of every compile's resolver evidence since init — a preamble-snapshot compile
     *  resolves only body files, so the per-compile set alone would shrink after the first
     *  compile and a host persisting it would lose the preamble's files. */
    private sessionDependencies;
    /** Sibling compilers rendering externalized TikZ figures (#82); created on first use. */
    private tikzPool;
    /** `mode: 'auto'` switched itself off for this session after a figure job failed. */
    private tikzAutoDisabled;
    /** Why `mode: 'auto'` left the current document inline (for telemetry). */
    private tikzAutoBlocker;
    /** Sibling compiler for accessible (tagged PDF) exports (#84); created on first export so
     *  the interactive engine and its snapshot are never disturbed. */
    private exportCompiler;
    private exportInFlight;
    private exportSynced;
    constructor(options?: WasmTexCompilerOptions);
    /** Engine options shared by every engine kind (binary-specific bits are set
     *  by the factory). */
    /** Forward the engine's load callbacks to the host as `LoadProgressEvent`s. */
    private assetCompileAttemptStarted;
    private ownsAssetAttempt;
    private assetDownloads;
    private attachLoadProgress;
    private engineBaseOpts;
    /** Current main-file content as a string (for engine detection). */
    private mainSource;
    /** All project `.tex` sources (path → content), for multi-file incremental compile. */
    /** Every engine writes its job's outputs beside the working directory root, however deep
     *  the main file is. */
    private get jobBase();
    /** The text a document's own macros can come from. */
    private projectSources;
    private projectTexFiles;
    /** The engine and budget for heap checkpoints (#81), if any. LuaLaTeX resumes canonical
     * compiles and page previews from its own checkpoint build when the host opts in; the
     * #55 page-break path and preview forks stay pdfTeX-only. */
    private heapEngine;
    /**
     * Ensure `this.engine` matches the engine the current main source requires.
     * On a kind change (or first call) it (re)creates and initializes the engine and
     * does a full resync. If a Unicode engine's artifact is unavailable, it records
     * `this.unavailable` instead of throwing (pdfLaTeX failures still throw).
     */
    private ensureEngine;
    init(): Promise<void>;
    compile(options?: CompileOptions): Promise<CompileResult>;
    /** Opt in to independent PDF parts for final page-break incremental results. */
    compilePreview(options?: CompileOptions): Promise<PreviewCompileResult>;
    /** Keep foreground page previews independent of a long canonical compile.
     * Captures one same-build checkpoint; unsupported engines return null. The
     * caller owns and disposes the sibling, including after project transitions.
     */
    /** Whether {@link createPagePreviewSession} can fork at all with the current engine:
     *  only pdfTeX with heap checkpoints can. Hosts use it to plan a second lane. */
    supportsPagePreviewSessions(): boolean;
    createPagePreviewSession(hint?: CompileOptions['incrementalPreparation'], signal?: AbortSignal): Promise<PagePreviewSession | null>;
    /** Render a PDF prefix using the last full pass's references. This leaves full
     * compile metadata and auxiliary outputs unchanged. Null means unsupported or
     * unsafe: run compile() instead. Always reconcile with compile() after edits. */
    previewPages(pageLimit: number, options?: PagePreviewOptions): Promise<PagePreviewResult | null>;
    /**
     * Before the first full compile, typeset the first pages of a cold document from the
     * format, on any engine, without references: a provisional view of a long document
     * whose first full pass is still far off. Errors return null, as does any call after
     * a full compile. Working files and caches are left for the full compile; pdfTeX
     * builds no preamble format here, so the full compile's own build is the one kept.
     */
    previewColdPages(pageLimit: number): Promise<PagePreviewResult | null>;
    private previewColdPagesIdle;
    private previewPagesIdle;
    /** A LuaTeX or XeTeX prefix starts from the format and stops after the requested pages,
     * so it previews edits to any existing source. With placement, an edit confined to one
     * chapter typesets that chapter alone. LuaTeX with heap checkpoints first resumes from
     * the one covering the edit; any refusal falls back to those jobs. */
    private previewFormatPages;
    /** A LuaTeX prefix resumed from the heap checkpoint covering the edit, if any. */
    private previewFromHeap;
    private acceptedPreview;
    /**
     * The one `\include`d chapter edited since the full pass, when nothing else changed.
     * Omitted chapters restore only their counters, so an author `\includeonly`, or an
     * earlier chapter that changes other state (`\appendix`, `\mainmatter`, page styles,
     * definitions, lengths), keeps ordinary prefixes.
     */
    private previewChapter;
    getRetentionStats(): CompilerRetentionStats;
    private compileOperation;
    private emitProgressPdf;
    private compileIdle;
    /** LaTeX rereads its lists (`.toc`, `.lof`, …) without asking for another pass. A cited
     *  document always got one when its `.bbl` was regenerated, so it keeps one whenever a
     *  pass changes them. The returned check compares each pass with the one before. */
    /** Whether a pass left work for another one. The lists are read after every pass,
     *  even one whose auxiliary stages already ask for another, so each comparison is
     *  against the previous pass. */
    private afterPass;
    private trackLists;
    private hasGeneratedLists;
    /** Compare the fixed extension order directly, including missing lists. */
    private readLists;
    private rerunSignature;
    /**
     * Build the incremental checkpoint nearest an expected edit while the compiler is idle.
     * Calling this after a successful full compile moves the one-time checkpoint build out of
     * the next interactive compile. `offset` is a UTF-16 offset in `path`; included-file paths
     * warm the checkpoint before their `\include`/`\input` command.
     *
     * Returns false when incremental mode is disabled/ineligible, project writes are pending,
     * a compile owns the worker, or the checkpoint is already warm. A compile started while a
     * preparation is running waits for it before using the worker.
     */
    prepareIncrementalCompile(path?: string, offset?: number): Promise<boolean>;
    /** Arm a heap checkpoint before the cursor's paragraph with one idle full compile, unless
     *  one already covers it. Included files map to their `\input` position like #55. */
    private prepareHeapCheckpoint;
    private heapPreparationOffset;
    /** Checkpoint arms for the full compile about to run (none without the heap engine). */
    private heapArms;
    /** Resume from a heap checkpoint when the edit allows an exact result; null otherwise. */
    private tryHeapResume;
    /** A discovery resume must not replay a prefix that already included a figure or an
     * untracked project resource. TeX sources are checked by the checkpoint manager;
     * ordinary generated aux files keep its existing reference/reconciliation contract. */
    private acceptTikzCheckpointInputs;
    /** Map an incremental (checkpoint) result to a CompileResult. The tail log carries this pass's
     *  diagnostics; head errors can't recur (the head is unchanged), and metadata/cross-refs are
     *  unchanged for a `final` result, so the last full compile's project index still holds. The raw
     *  `synctex` is null (the tail compiled in isolation), but `synctexData` carries the tail SyncTeX
     *  spliced onto the last full compile's head — exact for the spliced PDF (#99 P2). */
    private toCompileResult;
    setFile(path: string, content: FileContent): void;
    private noteSecondarySource;
    loadProject(files: Record<string, FileContent>): Promise<void>;
    private replaceProject;
    getFile(path: string): FileContent | null;
    listFiles(): string[];
    getMainFile(): string;
    setMainFile(path: string): void;
    getProjectIndex(): ProjectIndex;
    getCompletionSnapshotState(): CompletionSnapshotState;
    readOutput(path: string): Promise<string | null>;
    flushCache(): Promise<void>;
    /**
     * Clear the built-in persistent TeX Live asset cache (IndexedDB) for the
     * active TeX Live mirror namespace. No-op when the persistent cache is unavailable.
     */
    clearCache(): Promise<void>;
    dispose(): void;
    private assertNoProjectReplacement;
    private assertRevision;
    private invalidateOperation;
    private retireEngines;
    /** Siblings own their entry path, project files and generated output cache. */
    private retireSiblingCompilers;
    private dropGeneratedFile;
    private auxiliaryDependencyObservations;
    /** Attach the manifest only here, above every engine and auxiliary backend. The
     * engine layer alone cannot distinguish host project files from generated VFS
     * artifacts or account for server/client stage requests. */
    /** Union the TeX passes' resolver evidence into the exact prefetch manifest a host
     *  can replay through `warmup({ dependencies })` next session (#80). */
    private attachTexliveDependencies;
    private attachDependencyManifest;
    private completionProfile;
    private attachCompletionSnapshot;
    private syncAllFilesToEngine;
    /** Content the engine sees for `path`: the main file may carry the TikZ externalization
     *  switches (same line count as the project source, so SyncTeX and diagnostics line up). */
    private engineContent;
    private tikzExternalizationKind;
    /**
     * Incremental fast path (pdfLaTeX): serve a safe body edit from a checkpoint — re-typeset
     * only the tail and splice onto the cached head PDF. Only when the result is `final` (no
     * cross-reference changes); otherwise the caller falls through to a full compile, which also
     * reconciles labels and refreshes metadata. Externalized figures live in the engine FS and
     * are included by the main job; the checkpoint path compiles tails in isolation, so it is
     * skipped for them.
     */
    private tryIncrementalFastPath;
    /** Run figure jobs for `result` and, when any rendered, run the main job again so it
     *  includes them (the figure telemetry carries over to the final result). */
    /** Externalize after the first pass when switched on; otherwise record why auto left the
     *  document inline. */
    private applyTikzExternalization;
    private externalizeTikzFigures;
    /**
     * Render the figures the main job listed as missing or stale (#82). Figure jobs are ordinary
     * compiles of the same document on sibling compilers, selected through the `external`
     * library's own grab mode; see `engine/tikz-externalization.ts`. Returns null when the
     * document lists no figures.
     */
    private runTikzFigureJobs;
    /** The figure pool, loaded on first use (most documents never externalize). */
    private ensureTikzPool;
    /** The figure list the main job wrote, under whichever real job name it ran as: the
     *  preamble snapshot's, or the main file's when snapshots are off. */
    private readTikzFigureList;
    private projectFileEntries;
    /**
     * Compile the project as a tagged, PDF/UA-declared PDF (#84) on a sibling compiler: the
     * main file gets `\DocumentMetadata{lang=…, pdfstandard=ua-2, tagging=on}` in front of
     * `\documentclass` (unless it declares its own), everything else is the project as written.
     * The interactive `compile()` path is untouched. Needs the TeX Live 2026 profile (the 2025
     * kernel predates `tagging=on`); the result says so instead of failing silently.
     */
    exportAccessiblePdf(options?: AccessibleExportOptions): Promise<AccessibleExportResult>;
    /** Compile `mainSource` with the project's other files on the export sibling. */
    private compileForExport;
    /** The export compiler: same profile, plain compile (no checkpoints, no externalization —
     *  the tagging kernel wants the pictures in the document). */
    private spawnExportCompiler;
    /** A sibling compiler for figure jobs: same profile, no externalization of its own. */
    private spawnFigureCompiler;
    private syncModifiedFilesToEngine;
    private hasManagedEps;
    private preparedEpsHasOutput;
    private compileFullPass;
    private compileWithManagedEps;
    private prepareEpsGraphics;
    private installConvertedEps;
    private convertEpsGraphics;
    private noteConvertedEpsInputs;
    private ensureEngineDirectories;
    private updateIndexForFile;
    private updateBibIndex;
    private updateMetadata;
    /** Run the auto aux stages (bibliography, then index) after a LaTeX pass. Returns whether
     *  any stage injected a changed artifact this pass — if so the caller runs another LaTeX pass
     *  so the engine reads it (a `\printindex`-only document emits no rerun marker). A document
     *  is classic-BibTeX *or* biblatex (never both), so the two bibliography paths gate on
     *  mutually exclusive triggers and at most one fires. */
    private runAuxStages;
    /** Indexes and bibliographies past the first: nomencl, glossaries, named indexes, multibib,
     *  bibunits and chapterbib. Each keeps its output until its own input changes. */
    private runSecondaryStages;
    private forgetSecondaryOutput;
    private forgetSecondaryOutputs;
    /** One entry per output: a document's lists share a stage, and each may fail alone. */
    private noteSecondaryStage;
    private keepSecondaryOutput;
    private runSecondaryIndex;
    private runClientIndexJob;
    private runSecondaryBibliography;
    /** @returns whether a changed `.bbl` was injected this pass (forces one more LaTeX pass). */
    private maybeRunBibtex;
    /** The aux content BibTeX would read, or null when this stage has nothing to do. */
    private bibtexAux;
    /**
     * The biblatex counterpart of {@link maybeRunBibtex}. A biblatex document does **not** write
     * the classic `\bibdata{}`/`\citation{}` markers to the `.aux` (it uses `\abx@aux@cite` and a
     * `.bcf` control file), so {@link maybeRunBibtex}'s gate never fires for it. Here we route the
     * `.bcf` the first LaTeX pass emitted: when `backend=biber` and a local or server Biber backend is
     * registered, run it on `{ bcf, bibFiles }` (full fidelity); otherwise fall back to the bundled
     * biblatex-lite (cite keys parsed from the `.bcf`, entries from the project `.bib`s). Inject the
     * `.bbl` so the next pass resolves `\cite`s.
     * @returns whether a changed `.bbl` was injected this pass (forces one more LaTeX pass).
     */
    private maybeRunBiblatex;
    /** An authored `.bbl`/`.ind` stays authoritative; only generated outputs are rebuilt. */
    private authoredOutput;
    private matchesBibliographyRequest;
    /** Record the request and inject its `.bbl`. A failed backend leaves the file the pass
     *  already read and records no request, so the next compile retries. */
    private injectBibliography;
    /** Record a stage's output. An unchanged file needs no further pass: the pass that asked
     *  for it already read it. A changed one reaches both file systems and drops checkpoints
     *  that may have typeset the old file (some books put an index or bibliography first). */
    private injectGeneratedOutput;
    /** A stage whose request is unchanged keeps its output and the inputs it recorded. */
    private reuseGeneratedOutput;
    /** Bundled biblatex-lite for the bibliography stage → `.bbl`: parse the cited keys from the
     *  `.bcf` and the entries from the project `.bib`s, then generate the documented-subset `.bbl`.
     *  The client default when no Biber backend is registered (so a biblatex document still
     *  gets a bibliography fully on-device). */
    private runClientBiblatexLite;
    /**
     * Auto-run the index stage for `\printindex` (analogous to {@link maybeRunBibtex}): when
     * the LaTeX pass emitted a changed `.idx`, turn it into `.ind`
     * — via a registered **server** backend for the `index` stage (makeindex/xindy), else the
     * bundled makeindex WASM (client-first, fully on-device) — and inject it so `\printindex`
     * resolves on the next pass. Gated on the source actually using `\makeindex`+`\printindex`
     * so a stale `.idx` in a reused engine can't add a phantom index.
     * An unchanged request keeps the prior artifact; changed requests need another TeX
     * pass only when the generated .ind differs. Authored .ind inputs stay authoritative.
     * @returns whether a changed `.ind` was injected (forces one more LaTeX pass).
     */
    private maybeRunMakeindex;
    private matchesIndexInput;
    private buildIndex;
    /** Resolve the project-local custom `.bst` named by `\bibliographystyle` (read from the
     *  VFS), or null when the style is bundled / absent. Shared by the client + server paths. */
    private resolveProjectBst;
    /** Gather the project's `.bib` databases (path → content) for the bibliography stage. */
    private collectBibFiles;
    /** Run the bundled client BibTeX (WASM) engine for the bibliography stage → `.bbl`, or
     *  null if it produced none. The default when no server backend is registered. */
    private runClientBibtex;
    /** Shared constructor options for the bundled aux-stage engines (BibTeX, makeindex):
     *  same asset base / TeX Live version / endpoint as the main engine. */
    private auxEngineOpts;
    /** Run the bundled client makeindex (WASM) engine for the index stage → `.ind`, or null
     *  if it produced none. The default when no server backend is registered for `index`. */
    private runClientMakeindex;
    private ensureAuxEngine;
    private ensureInitialized;
}

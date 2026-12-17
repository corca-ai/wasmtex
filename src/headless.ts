import {
  AssetDownloadError,
  type AssetDownloadEvent,
  AssetDownloadSession,
} from './engine/asset-download'

export type { AssetDownloadEvent } from './engine/asset-download'

import type { AccessibleExportOptions, DocumentMetadataInjection } from './engine/accessible-export'
import {
  type BackendRegistry,
  BIBER_STAGE,
  BIBTEX_STAGE,
  type ToolBackend,
} from './engine/backend-registry'
import { runBiberBackend } from './engine/biber-backend'
import {
  type BibliographyStageRequest,
  detectBiblatexSort,
  generateBiblatexBbl,
  isBiberAuxiliary,
  parseBcfCitedKeys,
  resolveBstFile,
  runRemoteBibliography,
} from './engine/bibliography-backend'
import {
  type BibliographyInput,
  bibtexControl,
  collectBibliographyInputs,
  flattenAuxInputs,
  sameBibliographyInput,
} from './engine/bibliography-inputs'
import { BibtexEngine } from './engine/bibtex-engine'
import { includePositions } from './engine/checkpoint-boundaries'
import {
  type CompileEngine,
  createCompileEngine,
  unavailableEngineResult,
} from './engine/compile-engine'
import { CompilerOperations } from './engine/compiler-operation'
import { CompletionFileDigestCache, createCompletionSnapshot } from './engine/completion-snapshot'
import {
  type AuxiliaryDependencyObservation,
  buildDependencyManifest,
  buildIncrementalDependencyManifest,
  normalizeProjectDependencyPath,
} from './engine/dependency-manifest'
import {
  type EngineDetection,
  type EngineOption,
  resolveEngine,
  type TexEngine,
} from './engine/engine-select'
import {
  EPS_CONVERSION_FAILED,
  type EpsConverter,
  epsConversionFailure,
  epsSidecar,
  MAX_CONVERTED_EPS_BYTES,
  MAX_EPS_BYTES,
  MAX_EPS_GRAPHICS,
  requestedEpsGraphics,
  validConvertedEps,
} from './engine/eps-graphics'

export type { EpsConversionRequest, EpsConverter } from './engine/eps-graphics'

import type { HeapCheckpointCompiler, HeapCheckpointOptions } from './engine/heap-checkpoints'
import { IncrementalCompiler, type PreviewIncrementalResult } from './engine/incremental'
import {
  INDEX_STAGE,
  type IndexStageRequest,
  projectUsesIndex,
  runRemoteIndex,
} from './engine/index-backend'
import { WasmTexLuatexEngine } from './engine/luatex-engine'
import { MakeindexEngine } from './engine/makeindex-engine'
import { buildDiagnostics, isOverfullBox, parseTexErrors } from './engine/parse-errors'
import { extractPreamble } from './engine/preamble-utils'
import { previewErrorsCovered } from './engine/preview-diagnostics'
import { needsRerun, RerunController, signatureOf } from './engine/rerun-controller'
import {
  type IndexJob,
  opensListInPreamble,
  secondaryAuxBases,
  secondaryIndexJobs,
  usesBibunits,
} from './engine/secondary-stages'
import { stripTexComments } from './engine/tex-comments'
import {
  buildTexliveDependencySet,
  mergeTexliveDependencySets,
} from './engine/texlive-dependencies'
import {
  AUTO_MIN_PICTURES,
  type AutoExternalizationBlocker,
  defaultFigureWorkers,
  detectAutoBlocker,
  detectTikzExternalization,
  figureJobSource,
  mainJobSource,
  PREAMBLE_SNAPSHOT_JOBNAME,
  parseFigureList,
  parseFigureMd5,
  type TikzExternalizationKind,
  type TikzExternalizationOptions,
} from './engine/tikz-externalization'
import type { TikzFigurePool } from './engine/tikz-figure-pool'
import { type WasmTexEngineOptions, WasmTexPdftexEngine } from './engine/wasmtex-engine'
import { WasmTexXetexEngine } from './engine/xetex-engine'
import { syncAllFilesToEngine } from './fs/engine-sync'
import { VirtualFS } from './fs/virtual-fs'
import { parseAuxFiles, readAuxFiles } from './lsp/aux-files'
import { parseBibFile, rebuildBibIndex } from './lsp/bib-parser'
import { ProjectIndex } from './lsp/project-index'
import { parseTraceFile } from './lsp/trace-parser'
import type {
  AccessibleExportResult,
  CompileResult,
  CompilerRetentionStats,
  CompletionSnapshotProfile,
  CompletionSnapshotState,
  DependencyManifest,
  LoadProgressEvent,
  PagePreviewResult,
  PreviewCompileResult,
  ResolverEvidenceReport,
  TexError,
  TexliveDependencySet,
  TexliveVersion,
  TikzExternalizationTelemetry,
  WarmupCache,
} from './types'

export type { BackendStageContract, ToolBackend, WasmTexBackendStages } from './backend-api'
// Per-stage backend toolkit (execution-model principle 3), re-exported so a headless
// (server/CI) integrator can wire a server backend for the `backends` option without
// also pulling in the browser-component entry.
export * from './backend-api'
export { BackendRegistry, BIBER_STAGE, BIBTEX_STAGE, INDEX_STAGE } from './backend-api'
export type { AccessibleExportOptions } from './engine/accessible-export'
export {
  COMPLETION_SNAPSHOT_MAX_ESTIMATED_BYTES,
  COMPLETION_SNAPSHOT_SCHEMA_VERSION,
} from './engine/completion-snapshot'
export type { EngineDetection } from './engine/engine-select'
export type {
  AccessibleExportResult,
  CompilePhaseTimings,
  CompilerRetentionStats,
  CompletionSnapshot,
  CompletionSnapshotCollection,
  CompletionSnapshotCommand,
  CompletionSnapshotEngine,
  CompletionSnapshotEvidence,
  CompletionSnapshotFieldName,
  CompletionSnapshotFields,
  CompletionSnapshotIdentity,
  CompletionSnapshotKey,
  CompletionSnapshotKeyFamily,
  CompletionSnapshotProfile,
  CompletionSnapshotResource,
  CompletionSnapshotState,
  CompletionSnapshotValue,
  DependencyManifest,
  DependencyManifestCoverage,
  DependencyManifestIncompleteReason,
  DependencyManifestSource,
  DependencyManifestStage,
  PagePreviewResult,
  PdfPreviewParts,
  PreviewCompileResult,
} from './types'

/** Picture errors live in the figure logs, so re-surface the cached ones on every compile: a
 *  broken picture stays broken (and reported) until its source changes. */
function cachedPictureErrors(pool: TikzFigurePool, names: string[]): TexError[] {
  const errors: TexError[] = []
  for (const name of names) {
    const log = pool.cache.get(name)?.log
    if (log) errors.push(...pictureErrors(log))
  }
  return errors
}

/** TeX errors from a figure-job log. Cross-reference warnings are dropped: a figure job
 *  typesets the whole body with whatever `.aux` it was handed, so its "undefined reference"
 *  notes say nothing the main job's own log does not say better. */
function pictureErrors(log: string): TexError[] {
  return parseTexErrors(log).filter(
    (e) =>
      !/Reference .* undefined|Citation .* undefined|There were undefined (?:references|citations)|Label\(s\) may have changed|Rerun to get/i.test(
        e.message,
      ),
  )
}

/**
 * One-shot accessible export without an interactive compiler: builds a compiler from
 * `options` (typically the TeX Live 2026 profile, whatever profile the editor uses), compiles
 * the project once with the tagging declaration in the main file, and disposes it. For hosts
 * whose preview profile predates the tagging kernel.
 */
export async function compileAccessiblePdf(
  options: WasmTexCompilerOptions,
  exportOptions: AccessibleExportOptions = {},
): Promise<AccessibleExportResult> {
  const mainFile = options.mainFile ?? 'main.tex'
  const original = options.files?.[mainFile]
  const source = typeof original === 'string' ? original : ''
  const { injectDocumentMetadata, documentClassOf, CLASS_SUPPORT } = await loadAccessibleExport()
  const declaration = injectDocumentMetadata(source, exportOptions)
  const documentClass = documentClassOf(source)
  const classSupport = (documentClass && CLASS_SUPPORT[documentClass]) || 'unknown'
  const notes = exportNotes(documentClass, classSupport, declaration.injected)
  const compiler = new WasmTexCompiler({
    ...options,
    files: { ...options.files, [mainFile]: declaration.source },
    incremental: false,
    luatexHeapCheckpoints: undefined,
    tikzExternalization: { mode: 'off' },
  })
  try {
    await compiler.init()
    const result = await compiler.compile()
    return await describeAccessibleExport(result, declaration, documentClass, classSupport, notes)
  } finally {
    compiler.dispose()
  }
}

async function describeAccessibleExport(
  result: CompileResult,
  declaration: DocumentMetadataInjection,
  documentClass: string | null,
  classSupport: AccessibleExportResult['classSupport'],
  notes: string[],
): Promise<AccessibleExportResult> {
  const { kernelLacksTagging, inspectPdfTagging } = await loadAccessibleExport()
  const kernelSupported = !kernelLacksTagging(result.log)
  if (!kernelSupported) {
    notes.push(
      "This engine's LaTeX kernel predates tagging support (TeX Live 2025); use the TeX Live 2026 profile for accessible export.",
    )
  }
  const tagging = result.pdf ? await inspectPdfTagging(result.pdf) : null
  if (tagging) notes.push(...taggingNotes(tagging, kernelSupported))
  return {
    result,
    declaration: {
      lang: declaration.lang,
      standard: declaration.standard,
      injected: declaration.injected,
    },
    documentClass,
    classSupport,
    kernelSupported,
    tagging,
    notes,
  }
}

/** The export module is loaded on first export: most sessions never export, and hosts
 *  keep the headless compiler in their startup bundle. */
function loadAccessibleExport() {
  return import('./engine/accessible-export')
}

function exportNotes(
  documentClass: string | null,
  classSupport: AccessibleExportResult['classSupport'],
  injected: boolean,
): string[] {
  const notes: string[] = []
  if (classSupport === 'unsupported') {
    notes.push(
      `Document class '${documentClass}' is known not to work with the LaTeX tagging kernel; the export may fail or come out untagged.`,
    )
  } else if (classSupport === 'partial') {
    notes.push(
      `Document class '${documentClass}' produces a structure tree but logs tagging errors; check the exported PDF.`,
    )
  } else if (classSupport === 'unknown' && documentClass) {
    notes.push(`Document class '${documentClass}' has not been verified with the tagging kernel.`)
  }
  if (!injected) {
    notes.push('The document declares its own \\DocumentMetadata; it was exported as written.')
  }
  return notes
}

function taggingNotes(
  tagging: NonNullable<AccessibleExportResult['tagging']>,
  kernelSupported: boolean,
): string[] {
  const notes: string[] = []
  if (!tagging.tagged && kernelSupported) {
    notes.push('The compile produced no structure tree; the PDF is not tagged.')
  }
  if (tagging.figures > tagging.figuresWithAlt) {
    notes.push(
      `${tagging.figures - tagging.figuresWithAlt} of ${tagging.figures} figures have no text alternative (alt={…}).`,
    )
  }
  return notes
}

function isNodeRuntime(): boolean {
  const proc = (globalThis as { process?: { versions?: { node?: string } } }).process
  return typeof proc?.versions?.node === 'string'
}

function withTikzTelemetry(
  result: CompileResult,
  telemetry: TikzExternalizationTelemetry,
): CompileResult {
  result.telemetry ??= { diagnostics: buildDiagnostics(result.log) }
  result.telemetry.tikzExternalization = telemetry
  return result
}

function collectConversionInputs(inputs: Set<string>, result: CompileResult): void {
  for (const input of result.pdfConversionInputs ?? []) inputs.add(input)
}

function attachConversionInputs(result: CompileResult, inputs: Set<string>): void {
  if (inputs.size) result.pdfConversionInputs = [...inputs].sort()
}

/** A picture error does not fail its figure job (TeX keeps going and ships the page), so the
 *  figure logs are the only place those diagnostics exist; merge them into the result. */
function mergePictureErrors(result: CompileResult, errors: TexError[]): number {
  const key = (e: TexError) => `${e.file ?? ''}:${e.line ?? ''}:${e.message}`
  const seen = new Set(result.errors.map(key))
  for (const error of errors) {
    if (seen.has(key(error))) continue
    seen.add(key(error))
    result.errors.push(error)
  }
  return errors.length
}

function emptyTikzTelemetry(mode: 'document' | 'auto'): TikzExternalizationTelemetry {
  return {
    mode,
    figures: 0,
    compiled: 0,
    reused: 0,
    failed: [],
    workers: 0,
    figureTimeMs: 0,
    pictureErrors: 0,
  }
}

// Overfull boxes and missing glyphs (`overfull-box` and `missing-glyph` diagnostics)
// are never evidence that another pass is needed: convergence is judged by the
// remaining rerun requests, injected artifacts and reference warnings. Any other
// entry of `result.errors`, such as an undefined citation, still withholds it.
function describesPageOnly(error: CompileResult['errors'][number]): boolean {
  return error.code === 'missing-glyph' || isOverfullBox(error.message)
}

function canonicalReferencesSettled(result: CompileResult, finished: boolean): boolean {
  return finished && result.success && !!result.pdf && result.errors.every(describesPageOnly)
}

/** Best-effort placement for a heap checkpoint during an already-needed full pass. */
export interface CompileOptions {
  /** Optional provisional full-document PDF from the first successful pass, before
   * bibliography/index/reference settling. Display only: never export or publish as
   * canonical output. Bytes are independently owned; observer exceptions are ignored.
   * No extra engine pass is run, and the final compile result remains authoritative. */
  onProgressPdf?: (frame: { pdf: Uint8Array; compileTime: number }) => void
  incrementalPreparation?: { path: string; offset: number }
}

export interface WasmTexCompilerOptions {
  /** TeX Live version to use. Defaults to '2025'. */
  texliveVersion?: TexliveVersion
  /** TexLive server endpoint. Defaults to the public CDN. */
  texliveUrl?: string
  /** Base URL for WASM/static assets. */
  assetBaseUrl?: string
  /** Optional base for compatible published .fmt assets; workers keep assetBaseUrl. */
  formatAssetBaseUrl?: string
  /** Main TeX file name. Defaults to 'main.tex'. */
  mainFile?: string
  /** Initial project files. Keys are file paths, values are content. */
  files?: Record<string, string | Uint8Array>
  /** If true, do not attempt to preload the base .fmt file from the server. */
  skipFormatPreload?: boolean
  /** If true, disable precompiled preamble snapshots and always run a full
   *  compile. An escape hatch for documents incompatible with preamble
   *  precompilation. Defaults to false (snapshots enabled). */
  disablePreambleSnapshot?: boolean
  /** Enable the built-in persistent (IndexedDB) cache of fetched TeX Live assets.
   *  Silently no-ops where IndexedDB is unavailable. Defaults to false. */
  persistentCache?: boolean
  /** Persist pdfLaTeX's document-specific preamble format in IndexedDB across
   *  compiler sessions. Requires `completionProfile.mirrorRevision`; otherwise
   *  it fails closed to the normal in-worker snapshot. Defaults to false. */
  persistentPreambleCache?: boolean
  /** Pre-fetched TeX Live files from `warmup()`. */
  warmupCache?: WarmupCache
  /** Called as the engine loads: the format download percentage and every TeX Live
   *  file fetched on demand. Hosts render a progress bar or the current file name
   *  instead of a blank wait. Warmup has its own `onProgress` (files done / total). */
  onAssetDownload?: (event: AssetDownloadEvent) => void
  onLoadProgress?: (event: LoadProgressEvent) => void
  /** Which TeX engine to use. `'auto'` (default) detects the engine from the main
   *  file (a `% !TEX program` comment, or fontspec/unicode-math/CJK/lua packages),
   *  falling back to pdfLaTeX. Set an explicit engine to override detection. */
  engine?: EngineOption
  /** Observe each newly selected engine before initialization, including Auto changes.
   *  Optional host preparation must not mutate compiler inputs. Returned promises are
   *  not awaited; observer failures are reported without failing compilation. */
  onEngineSelected?: (selection: Readonly<EngineDetection>) => void | Promise<void>
  /** Enable incremental compilation via mid-document checkpoints (#55, pdfLaTeX only):
   *  body edits after a page break re-typeset just the tail and splice it onto a cached
   *  head PDF — much faster on long documents. Needs the optional `pdf-lib` peer for
   *  splicing; falls back to a full compile when unavailable or unsafe (preamble or
   *  cross-reference changes). Defaults to false. */
  incremental?: boolean
  /** Allow the Asyncify engine for arbitrary-line checkpoints when incremental is on.
   * Set false to use the plain engine and page-break checkpoints on memory-constrained
   * browser runtimes. Defaults to true; Node always uses the plain engine. */
  heapCheckpoints?: boolean
  /** Retained arbitrary-line checkpoint limits; omitted values keep SDK defaults.
   * Applies to the browser pdfLaTeX heap path, not legacy page-break checkpoints.
   * A checkpoint exceeding the budget is dropped; full compilation still works. */
  heapCheckpointOptions?: Pick<
    HeapCheckpointOptions,
    'maxCheckpoints' | 'maxBytes' | 'minHeadBytes'
  >
  /** Heap checkpoints for LuaLaTeX: canonical compiles and page previews resume from the
   * paragraph before an edit. Loads the LuaHBTeX checkpoint build, which costs each frame a
   * few percent. A single image over `maxBytes` is refused before it is copied; a new image
   * that fits is held beside the retained ones until eviction. Omitted values keep the
   * heap-checkpoint defaults (4 / 320 MiB / 512 head bytes). Off unless set; independent
   * of `incremental`. */
  luatexHeapCheckpoints?:
    | Pick<HeapCheckpointOptions, 'maxCheckpoints' | 'maxBytes' | 'minHeadBytes'>
    | undefined
  /** TikZ/pgfplots figure externalization (#82). By default (`mode: 'document'`) a document
   *  that calls `\tikzexternalize` gets its figures rendered by a pool of sibling compilers
   *  and cached by the library's own MD5, so a text edit recompiles no picture — instead of
   *  today's per-figure shell-escape error and inline fallback. `mode: 'auto'` extends this to
   *  documents that load TikZ but never call `\tikzexternalize`; `mode: 'off'` disables it. */
  tikzExternalization?: TikzExternalizationOptions
  /** Per-stage backend registry (execution-model principle 3). The default for every
   *  stage is client/local, so nothing leaves the device. Register a **server** backend
   *  for a stage — e.g. a remote BibTeX/Biber for the `bibliography` stage — to offload
   *  that stage to an endpoint running the same deterministic engine; the client-first
   *  default stays intact for any stage left unregistered. */
  backends?: BackendRegistry
  /** Convert EPS graphics on demand with a host-provided local or remote tool.
   * Absent by default. Shell escape stays disabled. */
  epsConverter?: EpsConverter
  /** Stable identity for the compile profile that produced runtime completion evidence.
   *  Bind `mirrorRevision` when the TeX Live endpoint is immutable/catalog-backed. */
  completionProfile?: {
    id: string
    mirrorRevision: string | null
  }
}

type FileContent = string | Uint8Array

function resolveAssetBase(provided?: string): string {
  if (!provided) return '/'
  return provided.endsWith('/') ? provided : `${provided}/`
}

/** Auxiliary files LaTeX probes through kpathsea before opening them in the work
 *  directory; never a mirror object, so never a prefetch entry. */
const GENERATED_AUX_EXTENSIONS = [
  'aux',
  'toc',
  'lof',
  'lot',
  'out',
  'bbl',
  'ind',
  'nav',
  'snm',
  'vrb',
  'glo',
  'gls',
  'acn',
  'acr',
  'nls',
  'loa',
  'thm',
  'xdy',
] as const

/** Files LaTeX writes at the end of a pass and reads back at the next, without a
 *  rerun warning when they change. */
const LATEX_LIST_EXTENSIONS = ['toc', 'lof', 'lot', 'loa', 'thm', 'nav', 'snm'] as const
const MAX_BIBUNITS = 200

/** The bibliography request behind a generated `.bbl`. */
interface BibliographyRequest {
  path: string
  input: BibliographyInput
  backend: { readonly version?: string } | null
  version: string | undefined
}

/** A bounded, disposable sibling with no diagnostics, metadata or export authority. */
export interface PagePreviewSession {
  setFile(path: string, content: string | Uint8Array): void
  previewPages(pageLimit: number, options?: PagePreviewOptions): Promise<PagePreviewResult | null>
  dispose(): void
}

/** `placement: true` lets a preview hold a span of the full PDF other than its first
 *  pages (an edited chapter alone) and always reports `firstPage`. */
export interface PagePreviewOptions {
  placement?: boolean
}

/** Commands in an earlier chapter whose effect an omitted chapter's counters cannot
 *  restore. */
const CHAPTER_STATE_COMMANDS =
  /\\(?:appendix|frontmatter|mainmatter|backmatter|pagenumbering|pagestyle|(?:re|provide|new)command|[gex]?def|let|(?:set|addto)length|newtheorem|newcounter|markboth|markright|setcounter\s*\{(?:secnumdepth|tocdepth)\})(?![a-zA-Z])/

/** Engines whose page preview reruns from the format as a separate job. */
function startsFromFormat(
  engine: CompileEngine | null,
): engine is WasmTexLuatexEngine | WasmTexXetexEngine {
  return engine instanceof WasmTexLuatexEngine || engine instanceof WasmTexXetexEngine
}

export class WasmTexCompiler {
  private engine: CompileEngine | null = null
  private engineKind: TexEngine = 'pdflatex'
  private detection: EngineDetection = {
    engine: 'pdflatex',
    reason: 'default',
    forced: false,
  }
  /** Set when the document needs an engine whose artifact is not available. */
  private unavailable: EngineDetection | null = null
  private bibtexEngine: BibtexEngine | null = null
  private makeindexEngine: MakeindexEngine | null = null
  /** Last successful index request; one root, bounded by the current .idx size. */
  private indexInput: {
    path: string
    idx: string
    backend: ToolBackend<IndexStageRequest, string> | null
    version: string | undefined
  } | null = null
  /** Last generated bibliography request; a pass asking for the same one keeps its `.bbl`. */
  private bibliographyRequest: BibliographyRequest | null = null
  /** The request behind each secondary output, by output path. */
  private readonly secondaryRequests = new Map<string, string>()
  private readonly secondaryBibliographies = new Map<string, BibliographyInput>()
  /** The `\\bibcite` lines of each extra list's aux, which LaTeX's own rerun check can miss. */
  private readonly secondaryLabels = new Map<string, string>()
  /** Incremental (checkpoint) compiler, set when `incremental` is on and the active
   *  engine is pdfLaTeX. Null otherwise (XeLaTeX/LuaLaTeX always do a full compile). */
  private incremental: IncrementalCompiler | null = null
  /** Arbitrary-line checkpoints on the Asyncify engine build (#81); null when the engine
   *  cannot take them, in which case `incremental` (page-break checkpoints, #55) applies. */
  private heap: HeapCheckpointCompiler | null = null
  /** Checkpoint preparation shares the one pdfTeX worker with compile(). */
  private prebuildInFlight: Promise<boolean> | null = null
  private compileInFlight = false
  private pagePreviewBaseline: string | null = null
  private pagePreviewErrors: CompileResult['errors'] = []
  private pagePreviewRequiresCheckpoint = false
  /** Whether a full compile has finished; until then an initial preview may run. */
  private compiled = false
  /** Secondary sources edited since the baseline full compile (LuaLaTeX/XeLaTeX). */
  private previewEdits = new Set<string>()
  private readonly operations = new CompilerOperations()
  private initInFlight: Promise<void> | null = null
  private replacingProject = false
  private disposalRevision = 0
  private inputRevision = 0
  private fs: VirtualFS
  private projectIndex = new ProjectIndex()
  private completionDigests = new CompletionFileDigestCache()
  private mainFile: string
  private assetBaseUrl: string
  private opts: Omit<WasmTexCompilerOptions, 'files'>
  private initialized = false
  /** Outputs generated by auxiliary stages. They live in the VFS so LaTeX can read
   *  them, but are derived artifacts rather than host-editable project inputs. */
  private generatedFiles = new Set<string>()
  private readonly projectEps = new Set<string>()
  /** Worker-owned PDF bytes. The SDK retains only their paths and budget accounting. */
  private readonly preparedEps = new Map<string, { path: string; bytes: number }>()

  /** Provenance is keyed by generated output so switching main files cannot attach
   *  one root's bibliography/index request to another root's derived artifact. */
  private generatedDependencyObservations = new Map<string, AuxiliaryDependencyObservation>()
  /** Stages attempted in the current compile, including failures with no output. */
  private currentAuxiliaryDependencies = new Map<string, AuxiliaryDependencyObservation>()
  /** The last successful full result's manifest seeds only the informational input
   *  list on an incremental result; the incremental manifest remains incomplete. */
  private lastFullDependencyManifest: DependencyManifest | undefined
  /** Union of every compile's resolver evidence since init — a preamble-snapshot compile
   *  resolves only body files, so the per-compile set alone would shrink after the first
   *  compile and a host persisting it would lose the preamble's files. */
  private sessionDependencies: TexliveDependencySet | undefined
  /** Sibling compilers rendering externalized TikZ figures (#82); created on first use. */
  private tikzPool: TikzFigurePool | null = null
  /** `mode: 'auto'` switched itself off for this session after a figure job failed. */
  private tikzAutoDisabled = false
  /** Why `mode: 'auto'` left the current document inline (for telemetry). */
  private tikzAutoBlocker: AutoExternalizationBlocker | null = null
  /** Sibling compiler for accessible (tagged PDF) exports (#84); created on first export so
   *  the interactive engine and its snapshot are never disturbed. */
  private exportCompiler: WasmTexCompiler | null = null
  private exportInFlight = false
  private exportSynced = new Map<string, string | Uint8Array>()

  constructor(options: WasmTexCompilerOptions = {}) {
    for (const value of [
      ...Object.values(options.heapCheckpointOptions ?? {}),
      ...Object.values(options.luatexHeapCheckpoints ?? {}),
    ]) {
      if (value !== undefined && (!Number.isSafeInteger(value) || value < 0)) {
        throw new RangeError('Invalid heap checkpoint budget')
      }
    }
    // Initial inputs belong to the VFS. Keeping their constructor map here would
    // retain replaced/deleted binary buffers for the entire compiler lifetime.
    const { files, ...configuration } = options
    this.opts = configuration
    this.mainFile = options.mainFile ?? 'main.tex'
    this.assetBaseUrl = resolveAssetBase(options.assetBaseUrl)
    this.fs = new VirtualFS({ empty: true })

    for (const [path, content] of Object.entries(files ?? {})) {
      this.fs.writeFile(path, content)
      this.updateIndexForFile(path, content)
    }
    // The engine is created lazily by ensureEngine(), once the main source (and
    // therefore the required engine) is known.
  }

  /** Engine options shared by every engine kind (binary-specific bits are set
   *  by the factory). */
  /** Forward the engine's load callbacks to the host as `LoadProgressEvent`s. */
  private assetCompileAttemptStarted = false
  private ownsAssetAttempt = true
  private assetDownloads = new AssetDownloadSession((event) => this.opts.onAssetDownload?.(event))

  private attachLoadProgress(engine: CompileEngine): void {
    engine.setAssetDownloadSession?.(this.assetDownloads)
    engine.onAssetDownload = (event) => this.opts.onAssetDownload?.(event)
    const listener = this.opts.onLoadProgress
    if (!listener) return
    let count = 0
    engine.onProgress = (percent) => listener({ phase: 'format', percent })
    engine.onFileDownload = (file) => {
      count += 1
      listener({ phase: 'file', file, count })
    }
  }

  private engineBaseOpts(): WasmTexEngineOptions {
    const opts: WasmTexEngineOptions = {
      assetBaseUrl: this.assetBaseUrl,
      ...(this.opts.formatAssetBaseUrl === undefined
        ? {}
        : { formatAssetBaseUrl: this.opts.formatAssetBaseUrl }),
      skipFormatPreload: !!this.opts.skipFormatPreload,
      disablePreambleSnapshot: !!this.opts.disablePreambleSnapshot,
      persistentCache: !!this.opts.persistentCache,
      persistentPreambleCache: !!this.opts.persistentPreambleCache,
      preambleCacheIdentity: {
        mirrorRevision: this.opts.completionProfile?.mirrorRevision ?? null,
      },
      resolverProfile: this.completionProfile(),
      texliveVersion: this.opts.texliveVersion ?? '2025',
      // The checkpoint (Asyncify) engine build is a browser-worker asset; Node hosts keep
      // the plain build and the page-break checkpoints.
      heapCheckpoints:
        !!this.opts.incremental && this.opts.heapCheckpoints !== false && !isNodeRuntime(),
      ...(this.opts.warmupCache ? { warmupCache: this.opts.warmupCache } : {}),
    }
    if (this.opts.texliveUrl) opts.texliveUrl = this.opts.texliveUrl
    return opts
  }

  /** Current main-file content as a string (for engine detection). */
  private mainSource(): string {
    const content = this.fs.readFile(this.mainFile)
    return typeof content === 'string' ? content : ''
  }

  /** All project `.tex` sources (path → content), for multi-file incremental compile. */
  /** Every engine writes its job's outputs beside the working directory root, however deep
   *  the main file is. */
  private get jobBase(): string {
    return this.mainFile.replace(/\.tex$/i, '').slice(this.mainFile.lastIndexOf('/') + 1)
  }

  /** The text a document's own macros can come from. */
  private projectSources(): string[] {
    return this.fs
      .listFiles()
      .filter((path) => /\.(?:tex|sty|cls|ltx)$/i.test(path))
      .map((path) => this.fs.readFile(path))
      .filter((content) => typeof content === 'string')
  }

  private projectTexFiles(): Map<string, string> {
    const files = new Map<string, string>()
    for (const path of this.fs.listFiles()) {
      if (!path.endsWith('.tex')) continue
      const content = this.fs.readFile(path)
      if (typeof content === 'string') files.set(path, content)
    }
    return files
  }

  /** The engine and budget for heap checkpoints (#81), if any. LuaLaTeX resumes canonical
   * compiles and page previews from its own checkpoint build when the host opts in; the
   * #55 page-break path and preview forks stay pdfTeX-only. */
  private heapEngine(): {
    engine: WasmTexPdftexEngine | WasmTexLuatexEngine
    options: WasmTexCompilerOptions['heapCheckpointOptions']
  } | null {
    if (
      this.opts.incremental &&
      this.opts.heapCheckpoints !== false &&
      this.engine instanceof WasmTexPdftexEngine
    )
      return { engine: this.engine, options: this.opts.heapCheckpointOptions }
    if (this.opts.luatexHeapCheckpoints && this.engine instanceof WasmTexLuatexEngine)
      return { engine: this.engine, options: this.opts.luatexHeapCheckpoints }
    return null
  }

  /**
   * Ensure `this.engine` matches the engine the current main source requires.
   * On a kind change (or first call) it (re)creates and initializes the engine and
   * does a full resync. If a Unicode engine's artifact is unavailable, it records
   * `this.unavailable` instead of throwing (pdfLaTeX failures still throw).
   */
  private async ensureEngine(): Promise<void> {
    this.detection = resolveEngine(this.mainSource(), this.opts.engine)
    if (this.engine && this.detection.engine === this.engineKind) return

    this.engine?.terminate()
    this.preparedEps.clear()
    this.retireSiblingCompilers()
    this.engineKind = this.detection.engine
    this.engine = createCompileEngine(this.detection.engine, {
      ...this.engineBaseOpts(),
      luatexHeapCheckpoints:
        this.detection.engine === 'lualatex' && !!this.opts.luatexHeapCheckpoints,
    })
    this.attachLoadProgress(this.engine)
    // The engine options (including warmup inputs) are fixed before notifying hosts.
    // Pass a detached value so a consumer cannot rewrite our selection state.
    if (this.opts.onEngineSelected) {
      const report = (error: unknown) => console.error('Engine selection observer failed', error)
      try {
        void Promise.resolve(this.opts.onEngineSelected({ ...this.detection })).catch(report)
      } catch (error) {
        report(error)
      }
    }
    this.operations.assertCurrent()
    // Incremental checkpoints are a pdfLaTeX-only feature (the worker commands live in
    // the pdfTeX worker); other engines always take the full path.
    this.incremental =
      this.opts.incremental && this.engine instanceof WasmTexPdftexEngine
        ? new IncrementalCompiler(this.engine, { mainFile: this.mainFile })
        : null
    // The heap checkpoint controller only matters once compiles run; load it beside the
    // engine so hosts that never enable incremental compiles never ship it (#81).
    const heapEngine = this.heapEngine()
    this.heap = heapEngine
      ? new ((
          await this.operations.observe(import('./engine/heap-checkpoints'))
        ).resume().HeapCheckpointCompiler)(heapEngine.engine, {
          mainFile: this.mainFile,
          ...heapEngine.options,
        })
      : null
    try {
      ;(await this.operations.observe(this.engine.init())).resume()
      this.unavailable = null
      ;(await this.operations.observe(this.syncAllFilesToEngine())).resume()
    } catch (err) {
      this.operations.assertCurrent()
      if (this.detection.engine === 'pdflatex' || err instanceof AssetDownloadError) throw err
      // Unicode engine artifact missing/broken — surface an actionable result.
      this.unavailable = this.detection
    }
  }

  async init(): Promise<void> {
    if (this.initInFlight) return this.initInFlight
    if (this.initialized) return
    this.assertNoProjectReplacement()
    const task = this.operations.run(async () => {
      this.sessionDependencies = undefined
      try {
        await this.ensureEngine()
        this.operations.assertCurrent()
        this.initialized = true
      } catch (error) {
        this.retireEngines()
        throw error
      }
    })
    this.initInFlight = task
    try {
      await task
    } finally {
      if (this.initInFlight === task) this.initInFlight = null
    }
  }

  async compile(options?: CompileOptions): Promise<CompileResult> {
    return this.compileOperation(false, options)
  }

  /** Opt in to independent PDF parts for final page-break incremental results. */
  async compilePreview(options?: CompileOptions): Promise<PreviewCompileResult> {
    return this.compileOperation(true, options)
  }

  /** Keep foreground page previews independent of a long canonical compile.
   * Captures one same-build checkpoint; unsupported engines return null. The
   * caller owns and disposes the sibling, including after project transitions.
   */
  /** Whether {@link createPagePreviewSession} can fork at all with the current engine:
   *  only pdfTeX with heap checkpoints can. Hosts use it to plan a second lane. */
  supportsPagePreviewSessions(): boolean {
    return this.engine instanceof WasmTexPdftexEngine && !!this.heap
  }

  async createPagePreviewSession(
    hint?: CompileOptions['incrementalPreparation'],
    signal?: AbortSignal,
  ): Promise<PagePreviewSession | null> {
    this.ensureInitialized()
    this.assertNoProjectReplacement()
    const engine = this.engine
    if (
      !(engine instanceof WasmTexPdftexEngine) ||
      !this.heap ||
      this.compileInFlight ||
      this.prebuildInFlight ||
      this.operations.busy ||
      this.pagePreviewBaseline === null ||
      this.hasManagedEps() ||
      this.fs.getModifiedFiles().length ||
      this.tikzExternalizationKind()
    )
      return null
    const checkpoint = hint
      ? this.heap.previewCheckpointForEdit(
          this.mainSource(),
          this.projectTexFiles(),
          hint.path,
          hint.offset,
        )
      : this.heap.previewCheckpoint(this.mainSource(), this.projectTexFiles())
    if (!checkpoint) return null
    // Keep the nearby state fast, with an independently proven earlier state
    // for edits that invalidate its consumed prefix. The worker bounds both.
    const fallback = hint
      ? this.heap.previewCheckpointForEdit(this.mainSource(), this.projectTexFiles(), hint.path, 0)
      : undefined
    const proof = this.heap.cloneForEngine(engine, [checkpoint, fallback])
    const baseline = this.pagePreviewBaseline
    const errors = this.pagePreviewErrors.map((error) => ({ ...error }))
    const mainFile = this.mainFile
    const disposal = this.disposalRevision
    const filesystem = this.fs
    const detection = { ...this.detection }
    const options = { ...this.opts }
    delete options.onAssetDownload
    delete options.onLoadProgress
    delete options.onEngineSelected
    const files: Record<string, string | Uint8Array> = {}
    for (const path of this.fs.listFiles()) {
      const value = this.fs.readFile(path)
      if (value !== null) files[path] = typeof value === 'string' ? value : value.slice()
    }
    const fork = await engine.forkForPagePreview(checkpoint, signal, fallback)
    if (!fork) return null
    if (
      this.disposalRevision !== disposal ||
      this.fs !== filesystem ||
      this.engine !== engine ||
      signal?.aborted
    ) {
      fork.terminate()
      signal?.throwIfAborted()
      return null
    }
    // The parent's retained state was proven inline above. A fork must not
    // restart an automatic figure experiment the parent has already declined.
    const child = new WasmTexCompiler({
      ...options,
      files,
      mainFile,
      tikzExternalization: { mode: 'off' },
    })
    child.engine = fork
    child.engineKind = 'pdflatex'
    child.detection = detection
    child.initialized = true
    child.compiled = true
    child.fs.markSynced()
    child.heap = proof.cloneForEngine(fork, [checkpoint, fork.pagePreviewFallbackId])
    child.pagePreviewBaseline = baseline
    child.pagePreviewErrors = errors
    return {
      setFile: (path, content) => child.setFile(path, content),
      previewPages: (limit, options) => child.previewPages(limit, options),
      dispose: () => child.dispose(),
    }
  }

  /** Render a PDF prefix using the last full pass's references. This leaves full
   * compile metadata and auxiliary outputs unchanged. Null means unsupported or
   * unsafe: run compile() instead. Always reconcile with compile() after edits. */
  async previewPages(
    pageLimit: number,
    options: PagePreviewOptions = {},
  ): Promise<PagePreviewResult | null> {
    if (!Number.isSafeInteger(pageLimit) || pageLimit < 1 || pageLimit > 10000)
      throw new RangeError('Invalid preview page limit')
    this.ensureInitialized()
    this.assertNoProjectReplacement()
    if (this.compileInFlight) throw new Error('Compile already in progress')
    if (
      this.pagePreviewBaseline === null ||
      this.hasManagedEps() ||
      extractPreamble(this.pagePreviewBaseline)?.preamble !==
        extractPreamble(this.mainSource())?.preamble ||
      this.tikzExternalizationKind()
    )
      return null
    this.compileInFlight = true
    const revision = this.inputRevision
    try {
      if (this.prebuildInFlight) await this.prebuildInFlight
      this.assertRevision(revision)
      const result = await this.operations.run(() =>
        this.previewPagesIdle(pageLimit, options.placement === true),
      )
      this.assertRevision(revision)
      return result && options.placement ? { firstPage: 1, ...result } : result
    } finally {
      this.compileInFlight = false
    }
  }

  /**
   * Before the first full compile, typeset the first pages of a cold document from the
   * format, on any engine, without references: a provisional view of a long document
   * whose first full pass is still far off. Errors return null, as does any call after
   * a full compile. Working files and caches are left for the full compile; pdfTeX
   * builds no preamble format here, so the full compile's own build is the one kept.
   */
  async previewColdPages(pageLimit: number): Promise<PagePreviewResult | null> {
    if (!Number.isSafeInteger(pageLimit) || pageLimit < 1 || pageLimit > 10000)
      throw new RangeError('Invalid preview page limit')
    this.ensureInitialized()
    this.assertNoProjectReplacement()
    if (this.compileInFlight) throw new Error('Compile already in progress')
    if (this.compiled || this.hasManagedEps() || this.tikzExternalizationKind()) return null
    this.compileInFlight = true
    const revision = this.inputRevision
    try {
      if (this.prebuildInFlight) await this.prebuildInFlight
      this.assertRevision(revision)
      const result = await this.operations.run(() => this.previewColdPagesIdle(pageLimit))
      this.assertRevision(revision)
      return result
    } finally {
      this.compileInFlight = false
    }
  }

  private async previewColdPagesIdle(pageLimit: number): Promise<PagePreviewResult | null> {
    ;(await this.operations.observe(this.ensureEngine())).resume()
    const engine = this.engine
    if (!startsFromFormat(engine) && !(engine instanceof WasmTexPdftexEngine)) return null
    ;(await this.operations.observe(this.syncModifiedFilesToEngine())).resume()
    if (engine instanceof WasmTexPdftexEngine) engine.setPreambleSnapshot(false)
    const result = (
      await this.operations.observe(
        startsFromFormat(engine)
          ? engine.compilePagePreview(pageLimit, { cold: true })
          : engine.compilePagePreview(pageLimit),
      )
    ).resume()
    if (!result?.success || !result.pdf || !previewErrorsCovered([], result.errors)) return null
    return { pdf: result.pdf, synctex: result.synctex, compileTime: result.compileTime, pageLimit }
  }

  private async previewPagesIdle(
    pageLimit: number,
    placement: boolean,
  ): Promise<PagePreviewResult | null> {
    ;(await this.operations.observe(this.ensureEngine())).resume()
    const engine = this.engine
    if (startsFromFormat(engine)) return this.previewFormatPages(engine, pageLimit, placement)
    if (!(engine instanceof WasmTexPdftexEngine)) return null
    ;(await this.operations.observe(this.syncModifiedFilesToEngine())).resume()
    const checkpoint = this.heap?.previewCheckpoint(this.mainSource(), this.projectTexFiles())
    if (this.pagePreviewRequiresCheckpoint && !checkpoint) return null
    const result = (
      await this.operations.observe(engine.compilePagePreview(pageLimit, checkpoint))
    ).resume()
    if (
      !result?.success ||
      !result.pdf ||
      !previewErrorsCovered(this.pagePreviewErrors, result.errors)
    )
      return null
    return { pdf: result.pdf, synctex: result.synctex, compileTime: result.compileTime, pageLimit }
  }

  /** A LuaTeX or XeTeX prefix starts from the format and stops after the requested pages,
   * so it previews edits to any existing source. With placement, an edit confined to one
   * chapter typesets that chapter alone. LuaTeX with heap checkpoints first resumes from
   * the one covering the edit; any refusal falls back to those jobs. */
  private async previewFormatPages(
    engine: WasmTexLuatexEngine | WasmTexXetexEngine,
    pageLimit: number,
    placement: boolean,
  ): Promise<PagePreviewResult | null> {
    if (this.pagePreviewRequiresCheckpoint) return null
    ;(await this.operations.observe(this.syncModifiedFilesToEngine())).resume()
    if (engine instanceof WasmTexLuatexEngine) {
      const preview = (
        await this.operations.observe(this.previewFromHeap(engine, pageLimit))
      ).resume()
      if (preview) return preview
    }
    const chapter = placement ? this.previewChapter() : null
    if (chapter) {
      const result = (
        await this.operations.observe(engine.compilePagePreview(pageLimit, { chapter }))
      ).resume()
      const preview = this.acceptedPreview(result, pageLimit)
      if (preview) return { ...preview, firstPage: result?.firstPage ?? 1 }
      // A chapter that ran but cannot preview alone (e.g. it needs a definition from
      // an omitted chapter) falls back to a prefix until the next full pass. No result
      // means it was not placeable here, such as one starting past the page limit,
      // and stays available once the viewer reaches it.
      if (result) engine.refuseChapter(chapter)
    }
    return this.acceptedPreview(
      (await this.operations.observe(engine.compilePagePreview(pageLimit))).resume(),
      pageLimit,
    )
  }

  /** A LuaTeX prefix resumed from the heap checkpoint covering the edit, if any. */
  private async previewFromHeap(
    engine: WasmTexLuatexEngine,
    pageLimit: number,
  ): Promise<PagePreviewResult | null> {
    const checkpoint = this.heap?.enabled
      ? this.heap.previewCheckpoint(this.mainSource(), this.projectTexFiles())
      : undefined
    if (!checkpoint) return null
    const result = (
      await this.operations.observe(engine.compileHeapPreview(pageLimit, checkpoint))
    ).resume()
    const preview = this.acceptedPreview(result, pageLimit)
    // The worker no longer holds it (evicted, or lost with a crash): stop asking.
    if (!preview && result && !result.success && !result.pdf) this.heap?.forget(checkpoint)
    return preview
  }

  private acceptedPreview(result: CompileResult | null, pageLimit: number) {
    if (
      !result?.success ||
      !result.pdf ||
      !previewErrorsCovered(this.pagePreviewErrors, result.errors)
    )
      return null
    return { pdf: result.pdf, synctex: null, compileTime: result.compileTime, pageLimit }
  }

  /**
   * The one `\include`d chapter edited since the full pass, when nothing else changed.
   * Omitted chapters restore only their counters, so an author `\includeonly`, or an
   * earlier chapter that changes other state (`\appendix`, `\mainmatter`, page styles,
   * definitions, lengths), keeps ordinary prefixes.
   */
  private previewChapter(): string | null {
    const source = this.mainSource()
    if (this.previewEdits.size !== 1 || source === undefined || source !== this.pagePreviewBaseline)
      return null
    const [path] = this.previewEdits
    const code = stripTexComments(source)
    if (code.includes('\\includeonly')) return null
    for (const match of code.matchAll(/\\include\{([^}]+)\}/g)) {
      // The name goes into `\\includeonly` and keys the transcript as written.
      const name = match[1]!.trim()
      if (normalizeProjectDependencyPath(name) !== name || !/^[\w./-]+$/.test(name)) return null
      if (`${name}.tex` === path) return name
      const earlier = this.fs.readFile(`${name}.tex`)
      if (typeof earlier !== 'string' || CHAPTER_STATE_COMMANDS.test(stripTexComments(earlier)))
        return null
    }
    return null
  }

  getRetentionStats(): CompilerRetentionStats {
    return (
      this.incremental?.getRetentionStats() ?? {
        checkpointCount: 0,
        checkpointFormatBytes: 0,
        checkpointPdfBytes: 0,
        synctexBytes: 0,
      }
    )
  }

  private async compileOperation(preview: false, options?: CompileOptions): Promise<CompileResult>
  private async compileOperation(
    preview: true,
    options?: CompileOptions,
  ): Promise<PreviewCompileResult>
  private async compileOperation(
    preview: boolean,
    options?: CompileOptions,
  ): Promise<PreviewCompileResult> {
    this.ensureInitialized()
    this.assertNoProjectReplacement()
    if (this.compileInFlight) throw new Error('Compile already in progress')
    this.compileInFlight = true
    const revision = this.inputRevision
    try {
      // Reserve this call before waiting: another compile must not queue behind it.
      if (this.prebuildInFlight) await this.prebuildInFlight
      this.assertRevision(revision)
      const result = await this.operations.run(() => {
        // Initialization and the first compile share one allowance. Only a new
        // public call renews it; automatic passes and auxiliary tools never do.
        if (this.ownsAssetAttempt && this.assetCompileAttemptStarted)
          this.assetDownloads.beginAttempt()
        this.assetCompileAttemptStarted = true
        return this.compileIdle(preview, options)
      })
      this.assertRevision(revision)
      this.compiled = true
      this.pagePreviewBaseline = result.success && result.pdf ? this.mainSource() : null
      this.previewEdits.clear()
      this.pagePreviewErrors =
        this.pagePreviewBaseline === null ? [] : result.errors.map((error) => ({ ...error }))
      this.pagePreviewRequiresCheckpoint = false
      return result
    } finally {
      this.compileInFlight = false
    }
  }

  private emitProgressPdf(
    result: CompileResult,
    options: CompileOptions | undefined,
    started: number,
  ): void {
    if (!options?.onProgressPdf || !result.success || !result.pdf) return
    try {
      options.onProgressPdf({ pdf: result.pdf.slice(), compileTime: performance.now() - started })
    } catch {
      // A display observer cannot invalidate an otherwise successful canonical compile.
    }
  }

  private async compileIdle(
    preview: boolean,
    options?: CompileOptions,
  ): Promise<PreviewCompileResult> {
    const started = performance.now()
    this.currentAuxiliaryDependencies.clear()
    ;(await this.operations.observe(this.ensureEngine())).resume()
    if (this.unavailable || !this.engine) {
      const unavailable = unavailableEngineResult(this.unavailable ?? this.detection)
      this.attachDependencyManifest(unavailable)
      return unavailable
    }
    const engine = this.engine
    ;(await this.operations.observe(this.syncModifiedFilesToEngine())).resume()

    // `\makeindex` opens the `.idx` write stream in the preamble; a precompiled-preamble
    // snapshot dumps the preamble into a format that can't carry an open stream, so the
    // `.idx` is silently never written and the index comes out empty. Disable the snapshot
    // for index documents (set per-compile, since the engine is reused across edits).
    if (engine.setPreambleSnapshot) {
      const sources = this.projectSources()
      const wantSnapshot =
        !this.opts.disablePreambleSnapshot &&
        !projectUsesIndex(sources) &&
        !opensListInPreamble(sources)
      engine.setPreambleSnapshot(wantSnapshot)
    }

    const externalization = this.tikzExternalizationKind()
    const fast = (
      await this.operations.observe(this.tryIncrementalFastPath(externalization, preview))
    ).resume()
    if (fast) return fast

    const listsChanged = (await this.operations.observe(this.trackLists(engine))).resume()

    // Heap checkpoints (#81): resume the last run from before the edit when the engine holds
    // a valid checkpoint (a complete compile comes out of it), else a full compile that arms
    // checkpoints for the edited region.
    let result =
      (
        await this.operations.observe(
          this.tryHeapResume(externalization, listsChanged, options?.incrementalPreparation),
        )
      ).resume() ??
      (
        await this.operations.observe(
          this.compileWithManagedEps(engine, this.heapArms(options?.incrementalPreparation)),
        )
      ).resume()
    // Resolver evidence is per pass; the prefetch manifest is their union (#80).
    const conversionInputs = new Set(result.pdfConversionInputs ?? [])
    const resolverReports = [result.telemetry?.resolver]
    result = await this.prepareEpsGraphics(engine, result, resolverReports)
    result = (
      await this.operations.observe(
        this.applyTikzExternalization(result, externalization, resolverReports),
      )
    ).resume()
    collectConversionInputs(conversionInputs, result)
    const tikzTelemetry = result.telemetry?.tikzExternalization
    this.emitProgressPdf(result, options, started)
    this.operations.assertCurrent()
    let auxInjected = await this.afterPass(result, listsChanged)

    // Auto-rerun for cross-references, guaranteed to terminate: the controller
    // caps reruns and stops once the cross-reference state stops changing. An aux
    // stage that just produced a new `.bbl`/`.ind` also forces one more pass so the
    // engine reads it — a `\printindex`-only document emits no rerun marker (unlike
    // `\cite`), and the injection guards make that force one-shot, so it still terminates.
    const controller = new RerunController()
    let referencesSettled = false
    while (result.success || result.pdf) {
      const signature = (await this.operations.observe(this.rerunSignature(result))).resume()
      const decision = controller.decide(result.log, signature, auxInjected)
      if (!decision.rerun) {
        referencesSettled = !decision.stopped
        break
      }
      // A checkpoint may have consumed the old aux/outline state before its
      // source boundary. Capture the settling pass afresh instead of keeping
      // that prefix merely because the project sources are unchanged.
      this.incremental?.reset()
      this.heap?.reset()
      ;(await this.operations.observe(this.syncModifiedFilesToEngine())).resume()
      result = await this.compileFullPass(
        engine,
        resolverReports,
        this.heapArms(options?.incrementalPreparation),
      )
      collectConversionInputs(conversionInputs, result)
      auxInjected = await this.afterPass(result, listsChanged)
    }
    this.heap?.noteFull(this.mainSource(), this.projectTexFiles(), result)
    // Cross-reference reruns replace `result`; the figure telemetry describes this compile.
    if (tikzTelemetry) {
      result.telemetry ??= { diagnostics: buildDiagnostics(result.log) }
      result.telemetry.tikzExternalization = tikzTelemetry
    }
    attachConversionInputs(result, conversionInputs)
    this.noteConvertedEpsInputs(result)
    this.attachTexliveDependencies(result, resolverReports)
    result.telemetry ??= { diagnostics: buildDiagnostics(result.log) }
    result.telemetry.referencesSettled = canonicalReferencesSettled(result, referencesSettled)

    // Update project metadata once on the final result. Intermediate aux graphs
    // establish rerun progress but never replace the host's completion index.
    ;(await this.operations.observe(this.updateMetadata(result))).resume()
    // Record the fully stabilized state (after any cross-reference reruns) as the baseline the
    // next incremental compile diffs against + seeds checkpoints from. The SyncTeX is the head
    // merge-base so the next fast paint can return exact `synctexData` (#99 P2).
    this.attachDependencyManifest(result)
    ;(await this.operations.observe(this.attachCompletionSnapshot(result))).resume()
    this.incremental?.noteFull(this.mainSource(), this.projectTexFiles(), result.synctex)
    return result
  }

  /** LaTeX rereads its lists (`.toc`, `.lof`, …) without asking for another pass. A cited
   *  document always got one when its `.bbl` was regenerated, so it keeps one whenever a
   *  pass changes them. The returned check compares each pass with the one before. */
  /** Whether a pass left work for another one. The lists are read after every pass,
   *  even one whose auxiliary stages already ask for another, so each comparison is
   *  against the previous pass. */
  private async afterPass(
    result: CompileResult,
    listsChanged: () => Promise<boolean>,
  ): Promise<boolean> {
    const injected = (await this.operations.observe(this.runAuxStages(result))).resume()
    const changed = await listsChanged()
    return injected || changed
  }

  private async trackLists(engine: CompileEngine): Promise<() => Promise<boolean>> {
    // A fresh compiler learns its bibliography request only after the first pass, so
    // the baseline is always taken and the request checked when a pass ends.
    let lists = await this.readLists(engine)
    return async () => {
      const next = (await this.operations.observe(this.readLists(engine))).resume()
      const changed = next.some((value, i) => value !== lists[i])
      lists = next
      return changed && this.hasGeneratedLists()
    }
  }

  private hasGeneratedLists(): boolean {
    return (
      !!this.bibliographyRequest ||
      !!this.indexInput ||
      this.secondaryRequests.size > 0 ||
      this.secondaryBibliographies.size > 0
    )
  }

  /** Compare the fixed extension order directly, including missing lists. */
  private async readLists(engine: CompileEngine): Promise<Array<string | null>> {
    const mainBase = this.jobBase
    return Promise.all(
      LATEX_LIST_EXTENSIONS.map((extension) => engine.readFile(`${mainBase}.${extension}`)),
    )
  }

  private async rerunSignature(result: CompileResult): Promise<string | null> {
    const trace = result.semanticTrace ?? result.log
    if (!needsRerun(result.log)) return signatureOf(trace)
    // Command names do not describe changing reference values or biblatex's
    // BBL checksums. Include the complete bounded aux graph before concluding
    // that a requested rerun made no progress. Incomplete evidence can only
    // stop at the existing pass limit, never establish equal state.
    const engine = this.engine!
    const aux = (
      await this.operations.observe(
        readAuxFiles(`${this.jobBase}.aux`, async (path) =>
          (await this.operations.observe(engine.readFile(path))).resume(),
        ),
      )
    ).resume()
    if (!parseAuxFiles(aux).complete) return null
    const out = result.log.includes('Rerun to get outlines right')
      ? (await this.operations.observe(engine.readFile(`${this.jobBase}.out`))).resume()
      : null
    return JSON.stringify([trace, aux.files, out])
  }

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
  async prepareIncrementalCompile(path = this.mainFile, offset?: number): Promise<boolean> {
    this.ensureInitialized()
    const incremental = this.incremental
    if (
      !incremental ||
      this.unavailable ||
      !this.engine ||
      this.compileInFlight ||
      this.replacingProject ||
      this.fs.getModifiedFiles().length > 0
    ) {
      return false
    }
    if (this.prebuildInFlight) return this.prebuildInFlight
    const content = this.fs.readFile(path)
    if (typeof content !== 'string' || !path.toLowerCase().endsWith('.tex')) return false
    const source = this.mainSource()
    const files = this.projectTexFiles()
    if (this.operations.busy && !this.prebuildInFlight) return false
    const task = this.operations.run(async () => {
      return (
        await this.operations.observe(
          this.heap?.enabled
            ? this.prepareHeapCheckpoint(source, files, path, offset ?? content.length)
            : incremental.prebuildForEdit(source, files, path, offset ?? content.length),
        )
      ).resume()
    })
    this.prebuildInFlight = task
    try {
      return await task
    } finally {
      if (this.prebuildInFlight === task) this.prebuildInFlight = null
    }
  }

  /** Arm a heap checkpoint before the cursor's paragraph with one idle full compile, unless
   *  one already covers it. Included files map to their `\input` position like #55. */
  private async prepareHeapCheckpoint(
    source: string,
    files: Map<string, string>,
    path: string,
    offset: number,
  ): Promise<boolean> {
    const heap = this.heap
    const engine = this.engine
    if (!heap || !engine || !(engine instanceof WasmTexPdftexEngine)) return false
    const mainOffset = this.heapPreparationOffset(path, offset)
    if (mainOffset === undefined) return false
    const arms = heap.armsForFullCompile(source, files, mainOffset, { path, offset })
    if (arms.length === 0) return false
    const result = (await this.operations.observe(engine.compile({ checkpoints: arms }))).resume()
    heap.noteFull(source, files, result)
    return (result.heapCheckpoints?.length ?? 0) > 0
  }

  private heapPreparationOffset(path: string, offset: number): number | undefined {
    const content = this.fs.readFile(path)
    if (typeof content !== 'string' || !path.toLowerCase().endsWith('.tex')) return undefined
    if (!Number.isSafeInteger(offset) || offset < 0 || offset > content.length) return undefined
    if (path === this.mainFile) return offset
    const source = this.mainSource()
    const name = path.replace(/\.tex$/, '')
    const position = includePositions(source).get(name)
    if (position !== undefined) return position
    const at = source.indexOf(`{${name}}`)
    return at < 0 ? undefined : at
  }

  /** Checkpoint arms for the full compile about to run (none without the heap engine). */
  private heapArms(
    hint?: CompileOptions['incrementalPreparation'],
  ): { checkpoints?: Array<{ id: string; line: number; path?: string }> } | undefined {
    if (!this.heap?.enabled) return undefined
    const arms = this.heap.armsForFullCompile(
      this.mainSource(),
      this.projectTexFiles(),
      hint ? this.heapPreparationOffset(hint.path, hint.offset) : undefined,
      hint,
    )
    return arms.length ? { checkpoints: arms } : undefined
  }

  /** Resume from a heap checkpoint when the edit allows an exact result; null otherwise. */
  private async tryHeapResume(
    externalization: TikzExternalizationKind | null,
    listsChanged: () => Promise<boolean>,
    hint?: CompileOptions['incrementalPreparation'],
  ): Promise<CompileResult | null> {
    if (!this.heap?.enabled) return null
    const resume = (
      await this.operations.observe(
        this.heap.tryResume(
          this.mainSource(),
          this.projectTexFiles(),
          externalization ? (paths) => this.acceptTikzCheckpointInputs(paths) : undefined,
          hint ? this.heapPreparationOffset(hint.path, hint.offset) : undefined,
          hint,
        ),
      )
    ).resume()
    if (!resume?.result.pdf) return null
    if (!resume.final) {
      // Refresh local index and list inputs before the mandatory full pass.
      // Keep external tools and progress callbacks on canonical work only.
      if (resume.result.success && !externalization && !this.hasManagedEps()) {
        ;(await this.operations.observe(this.maybeRunMakeindex(resume.result, true))).resume()
        await listsChanged()
      }
      // An earlier prefix can contain references resolved against old aux data.
      this.incremental?.reset()
      this.heap.reset()
      return null
    }
    if (this.heap.resumeRecordsInputs) return resume.result
    // Older workers reopen the renamed recorder under its first name after a
    // restored heap, so the job's .fls lists only what was flushed before the
    // checkpoint: a resume in chapter 12 of 24 reported chapters 1-11. A
    // complete manifest would let a host reuse this PDF after an edit to a later
    // chapter and never compile it.
    return { ...resume.result, inputFilesComplete: false }
  }

  /** A discovery resume must not replay a prefix that already included a figure or an
   * untracked project resource. TeX sources are checked by the checkpoint manager;
   * ordinary generated aux files keep its existing reference/reconciliation contract. */
  private acceptTikzCheckpointInputs(paths: readonly string[]): boolean {
    const sources = this.projectTexFiles()
    return (
      paths.length > 0 &&
      paths.every((raw) => {
        if (raw.startsWith('/tex/')) return true
        const path = raw.replace(/^(?:\/work\/|\.\/)/, '')
        if (path === this.mainFile) return true
        if (path === '_preamble.tex') return !this.fs.getFile(path)
        if (path.startsWith('__')) return path === '__strace.tex' && !this.fs.getFile(path)
        // Match the checkpoint manager's projectPath() hashing eligibility.
        if (path.startsWith('.') || path.startsWith('/')) return false
        return (
          sources.has(path) ||
          (!this.fs.getFile(path) &&
            (path === 'texmf.cnf' ||
              path === 'pdflatex.fmt' ||
              path === 'wasmtex-luatex.fmt' ||
              path === 'luaotfload.conf' ||
              path.endsWith('.aux')))
        )
      })
    )
  }

  /** Map an incremental (checkpoint) result to a CompileResult. The tail log carries this pass's
   *  diagnostics; head errors can't recur (the head is unchanged), and metadata/cross-refs are
   *  unchanged for a `final` result, so the last full compile's project index still holds. The raw
   *  `synctex` is null (the tail compiled in isolation), but `synctexData` carries the tail SyncTeX
   *  spliced onto the last full compile's head — exact for the spliced PDF (#99 P2). */
  private toCompileResult(r: PreviewIncrementalResult, compileTime: number): PreviewCompileResult {
    const result: PreviewCompileResult = {
      success: r.success,
      pdf: r.pdf,
      log: r.log,
      errors: parseTexErrors(r.log),
      compileTime: Math.round(compileTime),
      synctex: null,
      synctexData: r.synctexData ?? null,
      telemetry: { diagnostics: buildDiagnostics(r.log) },
    }
    result.telemetry!.dependencyManifest = buildIncrementalDependencyManifest(
      this.mainFile,
      this.lastFullDependencyManifest,
    )
    return result
  }

  setFile(path: string, content: FileContent): void {
    this.assertNoProjectReplacement()
    const previewBaseline = this.pagePreviewBaseline
    if (path !== this.mainFile) this.pagePreviewBaseline = null
    this.invalidateOperation()
    // A host may reuse a Uint8Array after changing its bytes. Its identity is
    // not evidence that sibling workers still contain the current input.
    this.exportSynced.delete(path)
    this.tikzPool?.forgetSyncedFile(path)
    if (this.preparedEps.has(path) || this.preparedEpsHasOutput(path)) this.retireEngines()
    this.projectIndex.invalidateCompletionSnapshot()
    const existed = !!this.fs.getFile(path)
    this.fs.writeFile(path, content)
    // A host write replaces any same-named generated artifact with a real project file.
    const dependencyPath = normalizeProjectDependencyPath(path) ?? path
    this.generatedFiles.delete(dependencyPath)
    this.generatedDependencyObservations.delete(dependencyPath)
    if (this.indexInput?.path === path) this.indexInput = null
    if (this.bibliographyRequest?.path === path) this.bibliographyRequest = null
    this.forgetSecondaryOutput(path)
    // Generated `.bbl`/`.ind` files stay: each stage compares its actual request after
    // every TeX pass and reruns, forcing another pass, only when its output changes.
    this.currentAuxiliaryDependencies.clear()
    if (path !== this.mainFile && path.endsWith('.tex'))
      this.noteSecondarySource(path, content, existed, previewBaseline)
    if (!path.endsWith('.tex')) {
      // A non-.tex file (image/data asset, .bib, .bst) can be baked into a checkpoint head
      // (e.g. \includegraphics{logo.png} on a title page) yet isn't tracked by the .tex-only
      // incremental diff. Drop checkpoints so the change forces a fresh full compile (whose
      // aux stages compare their requests again) rather than splicing a stale head.
      this.incremental?.reset()
      this.heap?.reset()
    }
    this.updateIndexForFile(path, content)
  }

  private noteSecondarySource(
    path: string,
    content: FileContent,
    existed: boolean,
    previewBaseline: string | null,
  ): void {
    // New workers include preamble reads in checkpoint evidence. Retain only
    // checkpoints that prove this secondary source had not been read yet.
    if (existed) this.heap?.invalidateFile(path, content)
    else this.heap?.reset() // A new file can change an earlier negative lookup.
    if (!existed || previewBaseline === null) return
    if (startsFromFormat(this.engine)) {
      // A LuaLaTeX or XeLaTeX prefix starts from the format and reads every source afresh;
      // a LuaLaTeX checkpoint only shortens it. A preamble input still needs a full
      // compile, like the main file's preamble.
      if (!this.engine.readsInPreamble(path)) {
        this.pagePreviewBaseline = previewBaseline
        this.previewEdits.add(path)
      }
    } else if (this.heap?.previewCheckpoint(this.mainSource(), this.projectTexFiles())) {
      // On pdfTeX only a retained checkpoint with complete unread-input proof can carry
      // a secondary-source preview. Never fall back to the unchecked full prefix.
      this.pagePreviewBaseline = previewBaseline
      this.pagePreviewRequiresCheckpoint = true
    }
  }

  async loadProject(files: Record<string, FileContent>): Promise<void> {
    this.assertNoProjectReplacement()
    this.replacingProject = true
    const revision = this.disposalRevision
    try {
      await this.invalidateOperation()
      if (revision !== this.disposalRevision)
        throw new DOMException('Compiler disposed', 'AbortError')
      await this.operations.run(() => this.replaceProject(files))
    } finally {
      this.replacingProject = false
    }
  }

  private async replaceProject(files: Record<string, FileContent>): Promise<void> {
    this.retireSiblingCompilers()
    this.pagePreviewBaseline = null
    this.previewEdits.clear()
    this.compiled = false
    this.fs = new VirtualFS({ empty: true })
    this.projectIndex = new ProjectIndex()
    this.generatedFiles.clear()
    this.projectEps.clear()
    this.preparedEps.clear()
    this.indexInput = null
    this.bibliographyRequest = null
    this.forgetSecondaryOutputs()
    this.generatedDependencyObservations.clear()
    this.currentAuxiliaryDependencies.clear()
    this.lastFullDependencyManifest = undefined
    // New document → the checkpoint manager's diff baseline + cached checkpoints are stale.
    this.incremental?.reset()
    this.heap?.reset()
    for (const [path, content] of Object.entries(files)) {
      this.fs.writeFile(path, content)
      this.updateIndexForFile(path, content)
    }
    if (this.initialized) {
      this.bibtexEngine?.terminate()
      this.bibtexEngine = null
      this.makeindexEngine?.terminate()
      this.makeindexEngine = null
      if (this.engine && !this.unavailable) {
        // Reuse the warm engine when its kind still fits (keeps the TeX Live
        // package cache hot); compile()'s ensureEngine() will swap kinds if the
        // new main source needs a different engine.
        ;(await this.operations.observe(this.engine.flushCache())).resume()
        ;(await this.operations.observe(this.syncAllFilesToEngine())).resume()
      } else {
        // No usable engine yet — force ensureEngine() to rebuild on next compile.
        this.engine?.terminate()
        this.engine = null
      }
    }
  }

  getFile(path: string): FileContent | null {
    return this.fs.readFile(path)
  }

  listFiles(): string[] {
    return this.fs.listFiles()
  }

  getMainFile(): string {
    return this.mainFile
  }

  setMainFile(path: string): void {
    this.assertNoProjectReplacement()
    const changed = path !== this.mainFile
    if (!changed) return
    this.pagePreviewBaseline = null
    this.previewEdits.clear()
    this.compiled = false
    this.projectIndex.invalidateCompletionSnapshot()
    if (changed) {
      this.invalidateOperation()
      this.retireSiblingCompilers()
    }
    this.mainFile = path
    this.currentAuxiliaryDependencies.clear()
    this.lastFullDependencyManifest = undefined
    if (changed) {
      this.indexInput = null
      this.bibliographyRequest = null
      this.forgetSecondaryOutputs()
      // Re-point (not just reset) the incremental compiler: its mainFile is wired into the
      // diff baseline / snapshot bookkeeping, so a bare reset() would leave it diffing the
      // wrong file after the active main changes. Hosts that re-assert the same main file
      // before every compile keep their checkpoints: nothing about the head changed.
      this.incremental?.setMainFile(path)
      this.heap?.reset()
    }
    if (this.initialized && this.engine && !this.unavailable) this.engine.setMainFile(path)
  }

  getProjectIndex(): ProjectIndex {
    return this.projectIndex
  }

  getCompletionSnapshotState(): CompletionSnapshotState {
    return this.projectIndex.getCompletionSnapshotState()
  }

  async readOutput(path: string): Promise<string | null> {
    this.ensureInitialized()
    this.assertNoProjectReplacement()
    return this.operations.run(
      async () => (await this.operations.observe(this.engine?.readFile(path))).resume() ?? null,
    )
  }

  async flushCache(): Promise<void> {
    this.ensureInitialized()
    this.assertNoProjectReplacement()
    await this.operations.run(async () => {
      ;(await this.operations.observe(this.engine?.flushCache())).resume()
      this.retireSiblingCompilers()
      this.preparedEps.clear()
      this.fs.markAllModified()
      this.incremental?.reset()
      this.heap?.reset()
    })
  }

  /**
   * Clear the built-in persistent TeX Live asset cache (IndexedDB) for the
   * active TeX Live mirror namespace. No-op when the persistent cache is unavailable.
   */
  async clearCache(): Promise<void> {
    this.assertNoProjectReplacement()
    await this.operations.run(async () => {
      ;(await this.operations.observe(this.engine?.clearCache())).resume()
    })
  }

  dispose(): void {
    this.disposalRevision += 1
    this.inputRevision += 1
    void this.operations.cancel()
    this.retireEngines()
    this.projectIndex.invalidateCompletionSnapshot()
    this.initialized = false
  }

  private assertNoProjectReplacement(): void {
    if (this.replacingProject) throw new Error('Project replacement in progress')
  }

  private assertRevision(revision: number): void {
    if (revision !== this.inputRevision)
      throw new DOMException('Compiler input changed', 'AbortError')
  }

  private invalidateOperation(): Promise<void> {
    this.inputRevision += 1
    const busy = this.operations.busy
    const settled = this.operations.cancel()
    if (busy) this.retireEngines()
    return settled
  }

  private retireEngines(): void {
    this.incremental = null
    this.heap = null
    this.engine?.terminate()
    this.engine = null
    this.preparedEps.clear()
    this.retireSiblingCompilers()
    this.bibtexEngine?.terminate()
    this.bibtexEngine = null
    this.makeindexEngine?.terminate()
    this.makeindexEngine = null
    this.lastFullDependencyManifest = undefined
    this.unavailable = null
    for (const path of [...this.generatedFiles]) this.dropGeneratedFile(path)
    this.currentAuxiliaryDependencies.clear()
    this.fs.markAllModified()
  }

  /** Siblings own their entry path, project files and generated output cache. */
  private retireSiblingCompilers(): void {
    this.tikzPool?.dispose()
    this.tikzPool = null
    this.exportCompiler?.dispose()
    this.exportCompiler = null
    this.exportSynced.clear()
  }

  private dropGeneratedFile(path: string): void {
    if (this.indexInput?.path === path) this.indexInput = null
    if (this.bibliographyRequest?.path === path) this.bibliographyRequest = null
    this.forgetSecondaryOutput(path)
    this.fs.deleteFile(path)
    const dependencyPath = normalizeProjectDependencyPath(path) ?? path
    this.generatedFiles.delete(dependencyPath)
    this.generatedDependencyObservations.delete(dependencyPath)
  }

  private auxiliaryDependencyObservations(result: CompileResult): AuxiliaryDependencyObservation[] {
    const observations = [...this.currentAuxiliaryDependencies.values()]
    for (const input of result.inputFiles ?? []) {
      const path = normalizeProjectDependencyPath(input)
      if (!path) continue
      const observation = this.generatedDependencyObservations.get(path)
      if (observation) observations.push(observation)
    }
    // A document's extra lists share a stage, so one observation must not hide another.
    const byStage = new Map<
      AuxiliaryDependencyObservation['stage'],
      AuxiliaryDependencyObservation
    >()
    for (const observation of observations) {
      const known = byStage.get(observation.stage)
      byStage.set(observation.stage, {
        stage: observation.stage,
        projectInputs: [
          ...new Set([...(known?.projectInputs ?? []), ...observation.projectInputs]),
        ],
        complete: (known?.complete ?? true) && observation.complete,
      })
    }
    return [...byStage.values()]
  }

  /** Attach the manifest only here, above every engine and auxiliary backend. The
   * engine layer alone cannot distinguish host project files from generated VFS
   * artifacts or account for server/client stage requests. */
  /** Union the TeX passes' resolver evidence into the exact prefetch manifest a host
   *  can replay through `warmup({ dependencies })` next session (#80). */
  private attachTexliveDependencies(
    result: CompileResult,
    reports: ReadonlyArray<ResolverEvidenceReport | undefined>,
  ): void {
    const excludeNames = new Set<string>()
    for (const path of this.fs.listFiles()) excludeNames.add(path.slice(path.lastIndexOf('/') + 1))
    const mainBase = this.jobBase
    for (const ext of GENERATED_AUX_EXTENSIONS) excludeNames.add(`${mainBase}.${ext}`)
    const set = buildTexliveDependencySet(
      this.opts.texliveVersion ?? '2025',
      this.completionProfile(),
      reports,
      { excludeNames },
    )
    if (!set) return
    this.sessionDependencies = mergeTexliveDependencySets(this.sessionDependencies, set)
    result.telemetry ??= { diagnostics: buildDiagnostics(result.log) }
    result.telemetry.texliveDependencies = this.sessionDependencies
  }

  private attachDependencyManifest(result: CompileResult): void {
    result.telemetry ??= { diagnostics: buildDiagnostics(result.log) }
    const manifest = buildDependencyManifest({
      engine: this.engineKind,
      root: this.mainFile,
      projectFiles: this.fs.listFiles(),
      generatedFiles: this.generatedFiles,
      auxiliaryStages: this.auxiliaryDependencyObservations(result),
      result,
    })
    result.telemetry.dependencyManifest = manifest
    this.lastFullDependencyManifest = result.success && result.pdf ? manifest : undefined
  }

  private completionProfile(): CompletionSnapshotProfile {
    const texliveYear = this.opts.texliveVersion ?? '2025'
    return {
      id:
        this.opts.completionProfile?.id ??
        `wasmtex:${texliveYear}:${this.opts.texliveUrl ?? 'default-mirror'}`,
      texliveYear,
      mirrorRevision: this.opts.completionProfile?.mirrorRevision ?? null,
    }
  }

  private async attachCompletionSnapshot(result: CompileResult): Promise<void> {
    if (!result.success || !this.engine) return
    if (this.fs.getModifiedFiles().length > 0) return
    const engine = this.engine
    const root = this.mainFile
    const projectFiles = (
      await this.operations.observe(
        Promise.all(
          this.fs
            .listFiles()
            .filter((path) => !this.generatedFiles.has(path))
            .flatMap((path) => {
              const file = this.fs.getFile(path)
              return file ? [file] : []
            })
            .map(async (file) => ({
              path: file.path,
              content: file.content,
              digest: (
                await this.operations.observe(this.completionDigests.digest(file, file.content))
              ).resume(),
            })),
        ),
      )
    ).resume()
    const engineObservation = engine.getCompletionObservation?.()
    const snapshot = (
      await this.operations.observe(
        createCompletionSnapshot({
          engine: this.engineKind,
          root,
          profile: this.completionProfile(),
          projectFiles,
          ...(result.engineCommands ? { engineCommands: result.engineCommands } : {}),
          engineCommandsComplete: result.engineCommandsComplete === true,
          ...(result.engineCommandsDropped !== undefined
            ? { engineCommandsDropped: result.engineCommandsDropped }
            : {}),
          ...(engineObservation ? { engineObservation } : {}),
          ...(result.inputFiles ? { inputFiles: result.inputFiles } : {}),
          inputFilesComplete: result.inputFilesComplete === true,
        }),
      )
    ).resume()
    // A concurrent host write remains modified and belongs to a later project revision.
    if (root !== this.mainFile || engine !== this.engine || this.fs.getModifiedFiles().length > 0) {
      return
    }
    result.telemetry ??= { diagnostics: buildDiagnostics(result.log) }
    result.telemetry.completionSnapshot = snapshot
    this.projectIndex.updateCompletionSnapshot(snapshot)
  }

  private async syncAllFilesToEngine(): Promise<void> {
    const engine = this.engine
    if (!engine || this.unavailable)
      return // Shared with the UI host so the two full-sync paths can't drift; it marks only
      // the files actually written as synced (by identity), protecting a host edit that
      // replaces a map entry mid-sync. (Same protection as syncModifiedFilesToEngine.)
    ;(
      await this.operations.observe(
        syncAllFilesToEngine(
          this.fs,
          {
            writeFile: (path, content) => engine.writeFile(path, this.engineContent(path, content)),
            setMainFile: (mainFile) => engine.setMainFile(mainFile),
          },
          (paths) => this.ensureEngineDirectories(paths),
          this.mainFile,
        ),
      )
    ).resume()
  }

  /** Content the engine sees for `path`: the main file may carry the TikZ externalization
   *  switches (same line count as the project source, so SyncTeX and diagnostics line up). */
  private engineContent(path: string, content: string | Uint8Array): string | Uint8Array {
    if (path !== this.mainFile || typeof content !== 'string') return content
    const kind = this.tikzExternalizationKind(content)
    return kind ? mainJobSource(content, kind) : content
  }

  private tikzExternalizationKind(source = this.mainSource()): TikzExternalizationKind | null {
    const kind = detectTikzExternalization(
      source,
      this.opts.tikzExternalization?.mode ?? 'document',
    )
    if (kind !== 'inject') return kind
    // Auto mode: only pictures the library can externalize faithfully, only when there are
    // enough of them to pay for a figure worker, and never again after a figure job failed.
    if (this.tikzAutoDisabled) return null
    this.tikzAutoBlocker = detectAutoBlocker(source, this.projectTexFiles().values())
    return this.tikzAutoBlocker ? null : kind
  }

  /**
   * Incremental fast path (pdfLaTeX): serve a safe body edit from a checkpoint — re-typeset
   * only the tail and splice onto the cached head PDF. Only when the result is `final` (no
   * cross-reference changes); otherwise the caller falls through to a full compile, which also
   * reconciles labels and refreshes metadata. Externalized figures live in the engine FS and
   * are included by the main job; the checkpoint path compiles tails in isolation, so it is
   * skipped for them.
   */
  private async tryIncrementalFastPath(
    externalization: TikzExternalizationKind | null,
    preview: boolean,
  ): Promise<PreviewCompileResult | null> {
    if (!this.incremental || externalization || this.hasManagedEps()) return null
    const t0 = performance.now()
    const source = this.mainSource()
    const files = this.projectTexFiles()
    if (!this.incremental.canFastServe(source, files)) return null
    const fast = (
      await this.operations.observe(
        preview
          ? this.incremental.tryIncremental(source, files, true)
          : this.incremental.tryIncremental(source, files),
      )
    ).resume()
    if (fast?.final && fast.pdf) return this.toCompileResult(fast, performance.now() - t0)
    return null
  }

  /** Run figure jobs for `result` and, when any rendered, run the main job again so it
   *  includes them (the figure telemetry carries over to the final result). */
  /** Externalize after the first pass when switched on; otherwise record why auto left the
   *  document inline. */
  private async applyTikzExternalization(
    result: CompileResult,
    kind: TikzExternalizationKind | null,
    resolverReports: Array<ResolverEvidenceReport | undefined>,
  ): Promise<CompileResult> {
    if (result.errors.some((error) => error.code === EPS_CONVERSION_FAILED)) return result
    if (kind && (result.success || result.pdf)) {
      return this.externalizeTikzFigures(result, kind, resolverReports)
    }
    // The injected list-and-make main pass can itself fail before any figure
    // jobs exist. Auto mode must recover this case just like a failed figure:
    // restore the author's source and leave this compiler inline thereafter.
    // Exceptions and cancelled operations never reach this result-only path.
    if (kind === 'inject' && this.engine) {
      this.tikzAutoDisabled = true
      ;(
        await this.operations.observe(this.engine.writeFile(this.mainFile, this.mainSource()))
      ).resume()
      const inline = await this.compileFullPass(this.engine, resolverReports)
      return withTikzTelemetry(inline, { ...emptyTikzTelemetry('auto'), fallback: true })
    }
    if (this.opts.tikzExternalization?.mode === 'auto' && this.tikzAutoBlocker) {
      result.telemetry ??= { diagnostics: buildDiagnostics(result.log) }
      result.telemetry.tikzExternalization = {
        ...emptyTikzTelemetry('auto'),
        blocked: this.tikzAutoBlocker,
      }
    }
    return result
  }

  private async externalizeTikzFigures(
    result: CompileResult,
    kind: TikzExternalizationKind,
    resolverReports: Array<ResolverEvidenceReport | undefined>,
  ): Promise<CompileResult> {
    const engine = this.engine
    if (!engine) return result
    const snapshot = !!engine.setPreambleSnapshot && !this.opts.disablePreambleSnapshot
    const jobs = (
      await this.operations.observe(this.runTikzFigureJobs(result, kind, snapshot))
    ).resume()
    if (!jobs) {
      if (!result.phaseTimings?.checkpointResume) return result
      return this.compileFullPass(engine, resolverReports)
    }
    const { telemetry, errors, failureLog } = jobs
    // Auto mode promised "no worse than inline": a failed figure job means this document is
    // outside what the library handles (and too few pictures are not worth a worker), so
    // compile it inline now and keep it inline.
    if (kind === 'inject' && (jobs.inline || telemetry.failed.length > 0)) {
      this.tikzAutoDisabled = true
      if (!jobs.inline) telemetry.fallback = true
      ;(await this.operations.observe(engine.writeFile(this.mainFile, this.mainSource()))).resume()
      const inline = await this.compileFullPass(engine, resolverReports)
      return withTikzTelemetry(inline, telemetry)
    }
    const next =
      telemetry.compiled > 0 || result.phaseTimings?.checkpointResume
        ? await this.compileFullPass(engine, resolverReports)
        : result
    telemetry.pictureErrors = mergePictureErrors(next, errors)
    if (failureLog) next.log += failureLog
    return withTikzTelemetry(next, telemetry)
  }

  /**
   * Render the figures the main job listed as missing or stale (#82). Figure jobs are ordinary
   * compiles of the same document on sibling compilers, selected through the `external`
   * library's own grab mode; see `engine/tikz-externalization.ts`. Returns null when the
   * document lists no figures.
   */
  private async runTikzFigureJobs(
    result: CompileResult,
    kind: TikzExternalizationKind,
    snapshot: boolean,
  ): Promise<{
    telemetry: TikzExternalizationTelemetry
    errors: TexError[]
    failureLog: string
    /** Auto mode must redo this compile inline (and stay inline). */
    inline?: boolean
  } | null> {
    const engine = this.engine
    if (!engine) return null
    const mainBase = this.jobBase
    const listed = (
      await this.operations.observe(this.readTikzFigureList(mainBase, snapshot))
    ).resume()
    if (!listed) return null
    const { realJob, names } = listed
    // Auto mode with too few pictures to pay for a figure worker: the static check could not
    // tell (loops), so the first compile's figure list decides. Fall back to inline.
    if (kind === 'inject' && names.length < AUTO_MIN_PICTURES) {
      const telemetry = { ...emptyTikzTelemetry('auto'), figures: names.length }
      telemetry.blocked = 'too-few-pictures'
      result.telemetry ??= { diagnostics: buildDiagnostics(result.log) }
      result.telemetry.tikzExternalization = telemetry
      return { telemetry, errors: [], failureLog: '', inline: true }
    }
    const nav = globalThis.navigator as (Navigator & { deviceMemory?: number }) | undefined
    const workers =
      this.opts.tikzExternalization?.workers ??
      defaultFigureWorkers(nav?.hardwareConcurrency, nav?.deviceMemory)
    const pool = (await this.operations.observe(this.ensureTikzPool(workers))).resume()
    pool.retain(names)
    const md5s = (
      await this.operations.observe(
        Promise.all(names.map((name) => engine.readFile(`${name}.md5`))),
      )
    ).resume()
    const jobs = names
      .map((name, i) => ({ name, md5: parseFigureMd5(md5s[i]) }))
      .filter((job) => !pool.isCurrent(job.name, job.md5))
    const telemetry: TikzExternalizationTelemetry = {
      ...emptyTikzTelemetry(kind === 'inject' ? 'auto' : 'document'),
      figures: names.length,
      reused: names.length - jobs.length,
      workers: Math.min(workers, Math.max(1, jobs.length)),
    }
    telemetry.discoveryCheckpointResume = result.phaseTimings?.checkpointResume === true
    result.telemetry ??= { diagnostics: buildDiagnostics(result.log) }
    result.telemetry.tikzExternalization = telemetry
    if (jobs.length === 0)
      return { telemetry, errors: cachedPictureErrors(pool, names), failureLog: '' }
    const source = this.mainSource()
    // The library resolves `\ref`/`\pageref` inside a picture from the real job's `.aux`
    // (it renames `\jobname` to the real job in figure mode), so hand the main job's aux to
    // the figure workers under that name.
    // `\include`d chapters keep their own `.aux`, which the main aux `\@input`s.
    const auxEntries: Array<[string, string]> = []
    const aux = (await this.operations.observe(engine.readFile(`${mainBase}.aux`))).resume()
    if (aux !== null) auxEntries.push([`${realJob}.aux`, aux])
    for (const path of this.projectTexFiles().keys()) {
      if (path === this.mainFile) continue
      const chapterAux = `${path.replace(/\.tex$/i, '')}.aux`
      const content = (await this.operations.observe(engine.readFile(chapterAux))).resume()
      if (content !== null) auxEntries.push([chapterAux, content])
    }
    const files = (): Iterable<[string, string | Uint8Array]> => [
      ...this.projectFileEntries(),
      ...auxEntries,
    ]
    const run = (
      await this.operations.observe(
        pool.render(jobs, (figure) => figureJobSource(source, kind, realJob, figure), files),
      )
    ).resume()
    telemetry.compiled = run.rendered.size
    telemetry.failed = run.failures.map((f) => f.name)
    telemetry.figureTimeMs = Math.round(run.elapsedMs)
    const errors = cachedPictureErrors(pool, names)
    let failureLog = ''
    for (const failure of run.failures) {
      errors.push(...pictureErrors(failure.log))
      failureLog += `\n[wasmtex] TikZ figure job '${failure.name}' failed:\n${failure.log.slice(-2000)}\n`
    }
    const paths: string[] = []
    for (const name of run.rendered.keys()) paths.push(`${name}.pdf`)
    ;(await this.operations.observe(this.ensureEngineDirectories(paths))).resume()
    ;(
      await this.operations.observe(
        Promise.all(
          [...run.rendered].flatMap(([name, figure]) => [
            engine.writeFile(`${name}.pdf`, figure.pdf),
            ...(figure.dpth !== null ? [engine.writeFile(`${name}.dpth`, figure.dpth)] : []),
          ]),
        ),
      )
    ).resume()
    return { telemetry, errors, failureLog }
  }

  /** The figure pool, loaded on first use (most documents never externalize). */
  private async ensureTikzPool(workers: number): Promise<TikzFigurePool> {
    if (!this.tikzPool) {
      const { TikzFigurePool } = (
        await this.operations.observe(import('./engine/tikz-figure-pool'))
      ).resume()
      this.tikzPool = new TikzFigurePool(
        () => this.spawnFigureCompiler(),
        workers,
        this.mainFile,
        this.opts.tikzExternalization?.idleMs,
      )
    }
    return this.tikzPool
  }

  /** The figure list the main job wrote, under whichever real job name it ran as: the
   *  preamble snapshot's, or the main file's when snapshots are off. */
  private async readTikzFigureList(
    mainBase: string,
    snapshot: boolean,
  ): Promise<{ realJob: string; names: string[] } | null> {
    const engine = this.engine
    if (!engine) return null
    const candidates = snapshot
      ? [PREAMBLE_SNAPSHOT_JOBNAME, mainBase]
      : [mainBase, PREAMBLE_SNAPSHOT_JOBNAME]
    for (const realJob of candidates) {
      const names = parseFigureList(
        (await this.operations.observe(engine.readFile(`${realJob}.figlist`))).resume(),
      )
      if (names.length > 0) return { realJob, names }
    }
    return null
  }

  private *projectFileEntries(): Iterable<[string, string | Uint8Array]> {
    for (const path of this.fs.listFiles()) {
      if (this.generatedFiles.has(path)) continue
      const file = this.fs.getFile(path)
      if (file) yield [path, file.content]
    }
  }

  /**
   * Compile the project as a tagged, PDF/UA-declared PDF (#84) on a sibling compiler: the
   * main file gets `\DocumentMetadata{lang=…, pdfstandard=ua-2, tagging=on}` in front of
   * `\documentclass` (unless it declares its own), everything else is the project as written.
   * The interactive `compile()` path is untouched. Needs the TeX Live 2026 profile (the 2025
   * kernel predates `tagging=on`); the result says so instead of failing silently.
   */
  async exportAccessiblePdf(
    options: AccessibleExportOptions = {},
  ): Promise<AccessibleExportResult> {
    this.ensureInitialized()
    this.assertNoProjectReplacement()
    if (this.exportInFlight) throw new Error('Accessible export already in progress')
    this.exportInFlight = true
    try {
      const revision = this.inputRevision
      const source = this.mainSource()
      const { injectDocumentMetadata, documentClassOf, CLASS_SUPPORT } =
        await loadAccessibleExport()
      this.assertRevision(revision)
      const declaration = injectDocumentMetadata(source, options)
      const documentClass = documentClassOf(source)
      const classSupport = (documentClass && CLASS_SUPPORT[documentClass]) || 'unknown'
      const notes = exportNotes(documentClass, classSupport, declaration.injected)
      const result = await this.compileForExport(declaration.source)
      this.assertRevision(revision)
      const described = await describeAccessibleExport(
        result,
        declaration,
        documentClass,
        classSupport,
        notes,
      )
      this.assertRevision(revision)
      return described
    } finally {
      this.exportInFlight = false
    }
  }

  /** Compile `mainSource` with the project's other files on the export sibling. */
  private async compileForExport(mainSource: string): Promise<CompileResult> {
    if (!this.exportCompiler) this.exportCompiler = this.spawnExportCompiler()
    const compiler = this.exportCompiler
    for (const [path, content] of this.projectFileEntries()) {
      if (path === this.mainFile) continue
      if (this.exportSynced.get(path) === content) continue
      compiler.setFile(path, content)
      this.exportSynced.set(path, content)
    }
    compiler.setFile(this.mainFile, mainSource)
    await compiler.init()
    return compiler.compile()
  }

  /** The export compiler: same profile, plain compile (no checkpoints, no externalization —
   *  the tagging kernel wants the pictures in the document). */
  private spawnExportCompiler(): WasmTexCompiler {
    this.exportSynced.clear()
    return new WasmTexCompiler({
      ...this.opts,
      mainFile: this.mainFile,
      engine: this.engineKind,
      incremental: false,
      luatexHeapCheckpoints: undefined,
      tikzExternalization: { mode: 'off' },
    })
  }

  /** A sibling compiler for figure jobs: same profile, no externalization of its own. */
  private spawnFigureCompiler(): WasmTexCompiler {
    const { backends: _backends, ...base } = this.opts
    const compiler = new WasmTexCompiler({
      ...base,
      mainFile: this.mainFile,
      engine: this.engineKind,
      incremental: false,
      luatexHeapCheckpoints: undefined,
      tikzExternalization: { mode: 'off' },
    })
    compiler.assetDownloads = this.assetDownloads
    compiler.ownsAssetAttempt = false
    return compiler
  }

  private async syncModifiedFilesToEngine(): Promise<void> {
    const engine = this.engine
    if (!engine || this.unavailable) return
    const modified = this.fs.getModifiedFiles()
    ;(
      await this.operations.observe(this.ensureEngineDirectories(modified.map((file) => file.path)))
    ).resume()
    ;(
      await this.operations.observe(
        Promise.all(
          modified.map((file) =>
            engine.writeFile(file.path, this.engineContent(file.path, file.content)),
          ),
        ),
      )
    ).resume()
    // Only clear the files we synced; edits that landed during the awaits above
    // replaced their map entries and must remain modified for the next cycle.
    this.fs.markSynced(modified)
    engine.setMainFile(this.mainFile)
  }

  private hasManagedEps(): boolean {
    return this.projectEps.size > 0
  }

  private preparedEpsHasOutput(path: string): boolean {
    if (!/-eps-converted-to\.pdf$/i.test(path)) return false
    return [...this.preparedEps].some(
      ([source, entry]) => entry.path === path || epsSidecar(source) === path,
    )
  }

  private async compileFullPass(
    engine: CompileEngine,
    resolverReports: Array<ResolverEvidenceReport | undefined>,
    options?: Parameters<CompileEngine['compile']>[0],
  ): Promise<CompileResult> {
    const result = (
      await this.operations.observe(this.compileWithManagedEps(engine, options))
    ).resume()
    resolverReports.push(result.telemetry?.resolver)
    return this.prepareEpsGraphics(engine, result, resolverReports)
  }

  private compileWithManagedEps(
    engine: CompileEngine,
    options?: Parameters<CompileEngine['compile']>[0],
  ): Promise<CompileResult> {
    const convert = this.opts.epsConverter
    const signal = this.operations.signal
    if (!(engine instanceof WasmTexXetexEngine) || !convert || !signal || !this.hasManagedEps())
      return engine.compile(options)
    return engine.compileWithEpsPreparation(async (paths) => {
      for (const path of paths) {
        if (!this.projectEps.has(path) || this.preparedEps.has(path)) continue
        const error = await this.installConvertedEps(engine, path, path, convert, signal)
        if (error) return { path, error }
      }
      return undefined
    })
  }

  private async prepareEpsGraphics(
    engine: CompileEngine,
    result: CompileResult,
    resolverReports: Array<ResolverEvidenceReport | undefined>,
  ): Promise<CompileResult> {
    const convert = this.opts.epsConverter
    const signal = this.operations.signal
    if (!convert || !signal || !this.hasManagedEps()) return result
    while (true) {
      const requests = requestedEpsGraphics(result.log, this.engineKind).filter(({ path }) =>
        this.projectEps.has(path),
      )
      if (!requests.length) return result
      for (const { path, output } of requests) {
        const error = await this.installConvertedEps(engine, path, output, convert, signal)
        if (error) return epsConversionFailure(result, path, error)
      }
      // A discarded pass can contain missing-figure boxes or checkpoints that
      // have already consumed them. A fresh pass must render the conversion.
      this.incremental?.reset()
      this.heap?.reset()
      result = (await this.operations.observe(this.compileWithManagedEps(engine))).resume()
      resolverReports.push(result.telemetry?.resolver)
    }
  }

  private async installConvertedEps(
    engine: CompileEngine,
    path: string,
    output: string,
    convert: EpsConverter,
    signal: AbortSignal,
  ): Promise<string | null> {
    if (this.preparedEps.has(path)) return 'the graphics driver did not use the converted PDF'
    if (this.preparedEps.size >= MAX_EPS_GRAPHICS)
      return 'the compile exceeded its EPS conversion limit'
    try {
      const pdf = await this.convertEpsGraphics(path, output, convert, signal)
      const installed =
        engine instanceof WasmTexXetexEngine
          ? engine.writeConvertedEps(path, pdf)
          : engine.writeFile(output, pdf)
      ;(await this.operations.observe(installed)).resume()
      this.preparedEps.set(path, { path: output, bytes: pdf.length })
      return null
    } catch (error) {
      signal.throwIfAborted()
      return error instanceof Error ? error.message : 'converter error'
    }
  }

  private async convertEpsGraphics(
    path: string,
    output: string,
    convert: EpsConverter,
    signal: AbortSignal,
  ): Promise<Uint8Array> {
    const nativeSidecar = output !== path
    const existing = this.fs.readFile(nativeSidecar ? output : epsSidecar(path))
    if (
      existing !== null &&
      (nativeSidecar || typeof existing !== 'object' || !validConvertedEps(existing))
    )
      throw new Error('the supplied PDF companion could not be used')
    const source = this.fs.readFile(path)
    if (source === null || !source.length || source.length > MAX_EPS_BYTES)
      throw new Error('the source exceeds the EPS input byte limit or is empty')
    const bytes =
      typeof source === 'string' ? new TextEncoder().encode(source) : new Uint8Array(source)
    if (bytes.length > MAX_EPS_BYTES) throw new Error('the source exceeds the EPS input byte limit')
    const pdf =
      existing ?? (await this.operations.observe(convert({ path, bytes, signal }))).resume()
    if (!validConvertedEps(pdf))
      throw new Error('the converter returned an invalid or oversized PDF')
    let stored = pdf.length
    for (const entry of this.preparedEps.values()) stored += entry.bytes
    if (stored > MAX_CONVERTED_EPS_BYTES)
      throw new Error('the compile exceeded its EPS output byte limit')
    return pdf
  }

  private noteConvertedEpsInputs(result: CompileResult): void {
    if (!result.success || !result.pdf || !this.preparedEps.size) return
    const sources = new Map([...this.preparedEps].map(([path, entry]) => [entry.path, path]))
    const used = new Set<string>()
    const inputFiles = (result.inputFiles ?? []).map((path) => {
      const source = sources.get(normalizeProjectDependencyPath(path) ?? '')
      if (!source) return path
      used.add(source)
      return source
    })
    for (const path of result.pdfConversionInputs ?? []) {
      const source = sources.get(normalizeProjectDependencyPath(path) ?? '')
      if (source) used.add(source)
    }
    if (used.size) {
      result.inputFiles = [...new Set([...inputFiles, ...used])]
      result.convertedEps = [...used].sort()
    }
  }

  private async ensureEngineDirectories(paths: string[]): Promise<void> {
    const engine = this.engine
    if (!engine) return
    const dirs = new Set<string>()
    for (const path of paths) {
      const parts = path.split('/')
      let dir = ''
      for (let i = 0; i < parts.length - 1; i++) {
        dir = dir ? `${dir}/${parts[i]!}` : parts[i]!
        dirs.add(dir)
      }
    }
    for (const dir of Array.from(dirs).sort()) {
      ;(await this.operations.observe(engine.mkdir(dir))).resume()
    }
  }

  private updateIndexForFile(path: string, content: FileContent): void {
    if (this.opts.epsConverter && /\.eps$/i.test(path)) this.projectEps.add(path)
    if (typeof content !== 'string') return
    if (/\.(?:tex|sty|cls|ltx)$/i.test(path)) this.projectIndex.updateFile(path, content)
    if (/\.bib$/i.test(path)) this.updateBibIndex()
  }

  private updateBibIndex(): void {
    rebuildBibIndex(this.fs, this.projectIndex)
  }

  private async updateMetadata(result: CompileResult): Promise<void> {
    if (!this.engine) return
    if (!result.success) {
      // Aux files may survive an early stop. Keep source symbols, but do not
      // publish those files or retained engine observations as current facts.
      this.projectIndex.updateAux('')
      this.projectIndex.updateEngineCommands([])
      this.projectIndex.updateSemanticTrace(parseTraceFile(''))
      return
    }
    const base = this.jobBase
    const engine = this.engine
    const aux = (
      await this.operations.observe(
        readAuxFiles(`${base}.aux`, async (path) =>
          (await this.operations.observe(engine.readFile(path))).resume(),
        ),
      )
    ).resume()
    this.projectIndex.updateAuxData(parseAuxFiles(aux))
    if (result.engineCommands?.length) {
      this.projectIndex.updateEngineCommands(result.engineCommands)
    }
    if (result.semanticTrace) {
      this.projectIndex.updateSemanticTrace(parseTraceFile(result.semanticTrace))
    }
    if (result.inputFiles?.length) {
      for (const path of result.inputFiles) {
        const projectPath = normalizeProjectDependencyPath(path)
        if (!projectPath) continue
        const file = this.fs.getFile(projectPath)
        if (file && typeof file.content === 'string') {
          this.projectIndex.updateFile(file.path, file.content)
        }
      }
    }
  }

  /** Run the auto aux stages (bibliography, then index) after a LaTeX pass. Returns whether
   *  any stage injected a changed artifact this pass — if so the caller runs another LaTeX pass
   *  so the engine reads it (a `\printindex`-only document emits no rerun marker). A document
   *  is classic-BibTeX *or* biblatex (never both), so the two bibliography paths gate on
   *  mutually exclusive triggers and at most one fires. */
  private async runAuxStages(result: CompileResult): Promise<boolean> {
    const bib =
      (await this.operations.observe(this.maybeRunBibtex(result))).resume() ||
      (await this.operations.observe(this.maybeRunBiblatex(result))).resume()
    const idx = (await this.operations.observe(this.maybeRunMakeindex(result))).resume()
    const secondary = (await this.operations.observe(this.runSecondaryStages(result))).resume()
    return bib || idx || secondary
  }

  /** Indexes and bibliographies past the first: nomencl, glossaries, named indexes, multibib,
   *  bibunits and chapterbib. Each keeps its output until its own input changes. */
  private async runSecondaryStages(result: CompileResult): Promise<boolean> {
    const engine = this.engine
    if (!engine || (!result.success && !result.pdf)) return false
    const mainBase = this.jobBase
    const sources = this.projectSources()
    const read = async (path: string) =>
      (await this.operations.observe(engine.readFile(path))).resume()
    const aux = (await read(`${mainBase}.aux`)) ?? ''
    let injected = false
    for (const job of secondaryIndexJobs(mainBase, sources, aux)) {
      if (await this.runSecondaryIndex(engine, job, read)) injected = true
    }
    const bases = secondaryAuxBases(sources, aux)
    if (usesBibunits(sources)) {
      for (let unit = 1; unit <= MAX_BIBUNITS && (await read(`bu${unit}.aux`)) !== null; unit++) {
        bases.push(`bu${unit}`)
      }
    }
    for (const base of bases) {
      if (await this.runSecondaryBibliography(engine, base, read)) injected = true
    }
    return injected
  }

  private forgetSecondaryOutput(path: string): void {
    this.secondaryRequests.delete(path)
    this.secondaryBibliographies.delete(path)
  }

  private forgetSecondaryOutputs(): void {
    this.secondaryRequests.clear()
    this.secondaryBibliographies.clear()
    this.secondaryLabels.clear()
  }

  /** One entry per output: a document's lists share a stage, and each may fail alone. */
  private noteSecondaryStage(output: string, observation: AuxiliaryDependencyObservation): void {
    this.currentAuxiliaryDependencies.set(`${observation.stage}:${output}`, observation)
  }

  private keepSecondaryOutput(output: string): false {
    const observation = this.generatedDependencyObservations.get(
      normalizeProjectDependencyPath(output) ?? output,
    )
    if (observation) this.noteSecondaryStage(output, observation)
    return false
  }

  private async runSecondaryIndex(
    engine: CompileEngine,
    job: IndexJob,
    read: (path: string) => Promise<string | null>,
  ): Promise<boolean> {
    if (this.authoredOutput(job.output)) return false
    const input = await read(job.input)
    if (input === null) return false
    if (!input.trim() && this.fs.readFile(job.output) === null) return false
    const style = job.style ? await read(job.style) : null
    const request = JSON.stringify([job, input, style])
    if (this.secondaryRequests.get(job.output) === request) {
      return this.keepSecondaryOutput(job.output)
    }
    const output = input.trim() ? await this.runClientIndexJob(job, input, style) : ''
    const observation: AuxiliaryDependencyObservation = {
      stage: 'index',
      projectInputs: job.style && this.fs.readFile(job.style) !== null ? [job.style] : [],
      complete: output !== null,
    }
    this.noteSecondaryStage(job.output, observation)
    if (output === null) return false
    this.secondaryRequests.set(job.output, request)
    return this.injectGeneratedOutput(engine, job.output, output, observation)
  }

  private async runClientIndexJob(
    job: IndexJob,
    input: string,
    style: string | null,
  ): Promise<string | null> {
    const aux = (await this.operations.observe(this.ensureAuxEngine('makeindexEngine'))).resume()
    ;(await this.operations.observe(aux.writeFile(job.input, input))).resume()
    if (job.style && style !== null) {
      ;(await this.operations.observe(aux.writeFile(job.style, style))).resume()
    }
    const base = job.input.replace(/\.[^.]*$/, '')
    const { success } = (
      await this.operations.observe((aux as MakeindexEngine).compile(base, job))
    ).resume()
    if (!success) return null
    return (await this.operations.observe(aux.readFile(job.output))).resume() ?? null
  }

  private async runSecondaryBibliography(
    engine: CompileEngine,
    base: string,
    read: (path: string) => Promise<string | null>,
  ): Promise<boolean> {
    const outputPath = `${base}.bbl`
    if (this.authoredOutput(outputPath)) return false
    const aux = await read(`${base}.aux`)
    if (!aux?.includes('\\bibdata{')) return false
    // multibib reads this aux itself, so LaTeX's end-of-document check never compares it.
    const labels = (aux.match(/^\\bibcite\{[^\n]*/gm) ?? []).join('\n')
    const labelsChanged = (this.secondaryLabels.get(base) ?? '') !== labels
    this.secondaryLabels.set(base, labels)
    const cites = aux.includes('\\citation{')
    if (!cites && this.fs.readFile(outputPath) === null) return labelsChanged
    const projectBibFiles = this.collectBibFiles()
    const { bibFiles } = (
      await this.operations.observe(collectBibliographyInputs(aux, projectBibFiles, read))
    ).resume()
    const bst = this.resolveProjectBst(aux)
    const input: BibliographyInput = {
      control: bibtexControl(aux),
      files: { ...bibFiles, ...(bst ? { [bst.path]: bst.content } : {}) },
    }
    const known = this.secondaryBibliographies.get(outputPath)
    if (known && sameBibliographyInput(known, input)) {
      this.keepSecondaryOutput(outputPath)
      return labelsChanged
    }
    const bbl = cites
      ? (await this.operations.observe(this.runClientBibtex(base, aux, bibFiles))).resume()
      : ''
    const observation: AuxiliaryDependencyObservation = {
      stage: 'bibliography',
      projectInputs: [...Object.keys(projectBibFiles), ...(bst ? [bst.path] : [])],
      complete: bbl !== null,
    }
    this.noteSecondaryStage(outputPath, observation)
    if (bbl === null) return labelsChanged
    this.secondaryBibliographies.set(outputPath, input)
    const injected = await this.injectGeneratedOutput(engine, outputPath, bbl, observation)
    return injected || labelsChanged
  }

  /** @returns whether a changed `.bbl` was injected this pass (forces one more LaTeX pass). */
  private async maybeRunBibtex(result: CompileResult): Promise<boolean> {
    const mainEngine = this.engine
    if (!mainEngine) return false
    if (!result.success && !result.pdf) return false
    const mainBase = this.jobBase
    const outputPath = `${mainBase}.bbl`
    const auxContent = (
      await this.operations.observe(this.bibtexAux(mainEngine, mainBase, outputPath))
    ).resume()
    if (auxContent === null) return false
    const cites = auxContent.includes('\\citation{')

    // Pluggable bibliography stage: if the integrator routed it to a server backend, use
    // that `.bbl` and skip the client BibTeX engine entirely. Default = client BibTeX.
    const projectBibFiles = this.collectBibFiles()
    const { bibFiles, hasGenerated } = (
      await this.operations.observe(
        collectBibliographyInputs(auxContent, projectBibFiles, (path) => mainEngine.readFile(path)),
      )
    ).resume()
    const request: BibliographyStageRequest = { aux: auxContent, bibFiles }
    // Forward a project-local custom `.bst` so a server backend can resolve it too (the
    // client path writes it directly in runClientBibtex).
    const bst = this.resolveProjectBst(auxContent)
    if (bst) request.bstFiles = { [bst.path]: bst.content }
    const registered = this.opts.backends?.resolve(BIBTEX_STAGE)
    const backend = registered?.location === 'server' ? registered : null
    const input = {
      control: bibtexControl(auxContent),
      files: { ...bibFiles, ...request.bstFiles },
    }
    if (this.matchesBibliographyRequest(outputPath, input, backend))
      return this.reuseGeneratedOutput(outputPath)
    // Removing the last citation must also remove the formerly generated bibliography.
    const bbl = !cites
      ? ''
      : ((
          await this.operations.observe(runRemoteBibliography(this.opts.backends, request))
        ).resume() ??
        (
          await this.operations.observe(this.runClientBibtex(mainBase, auxContent, bibFiles))
        ).resume())
    const observation: AuxiliaryDependencyObservation = {
      stage: 'bibliography',
      projectInputs: [
        ...Object.keys(projectBibFiles),
        ...Object.keys(request.bstFiles ?? {}),
        ...(hasGenerated ? this.projectTexFiles().keys() : []),
      ],
      complete: bbl !== null,
    }
    return this.injectBibliography(mainEngine, outputPath, bbl, observation, input, backend)
  }

  /** The aux content BibTeX would read, or null when this stage has nothing to do. */
  private async bibtexAux(
    engine: CompileEngine,
    mainBase: string,
    outputPath: string,
  ): Promise<string | null> {
    if (!this.fs.listFiles().some((path) => /\.bib$/i.test(path))) return null
    if (this.authoredOutput(outputPath)) return null
    // Chapters written by `\include` keep their citations in their own aux files.
    const aux = (
      await this.operations.observe(
        flattenAuxInputs(`${mainBase}.aux`, (path) => engine.readFile(path)),
      )
    ).resume()
    if (!aux?.includes('\\bibdata{')) return null
    // Without citations, only a formerly generated bibliography needs removing.
    if (!aux.includes('\\citation{') && this.fs.readFile(outputPath) === null) return null
    return aux
  }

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
  private async maybeRunBiblatex(result: CompileResult): Promise<boolean> {
    const mainEngine = this.engine
    if (!mainEngine) return false
    if (!result.success && !result.pdf) return false
    const mainBase = this.jobBase
    const outputPath = `${mainBase}.bbl`
    if (this.authoredOutput(outputPath)) return false
    // The emitted protocol handles class/package-loaded biblatex and backend
    // options that static source detection cannot resolve. A stale BCF alone
    // cannot select Biber after the document switches to BibTeX.
    const aux = (await this.operations.observe(mainEngine.readFile(`${mainBase}.aux`))).resume()
    if (!aux || !isBiberAuxiliary(aux)) return false
    // biblatex emits the `.bcf` only once `\usepackage{biblatex}` ran; bail until it exists so
    // a stale/absent control file can't drive an empty bibliography.
    const bcf = (await this.operations.observe(mainEngine.readFile(`${mainBase}.bcf`))).resume()
    if (!bcf?.trim()) return false

    const bibFiles = this.collectBibFiles()
    const backend = this.opts.backends?.resolve(BIBER_STAGE) ?? null
    const source = this.projectSources().join('\n')
    // biblatex-lite uses emitted data-list settings, with source sort hints as a fallback.
    const input = { control: `${detectBiblatexSort(source)}\n${bcf}`, files: bibFiles }
    if (this.matchesBibliographyRequest(outputPath, input, backend))
      return this.reuseGeneratedOutput(outputPath)
    // Explicit Biber executor (full fidelity) when wired for `backend=biber`; else bundled biblatex-lite.
    const bbl =
      (
        await this.operations.observe(
          runBiberBackend(
            this.opts.backends,
            { bcf, bibFiles },
            { signal: this.operations.signal },
          ),
        )
      ).resume() ?? this.runClientBiblatexLite(source, bcf, bibFiles)
    const observation: AuxiliaryDependencyObservation = {
      stage: 'bibliography',
      projectInputs: Object.keys(bibFiles),
      complete: !!bbl,
    }
    return this.injectBibliography(mainEngine, outputPath, bbl, observation, input, backend)
  }

  /** An authored `.bbl`/`.ind` stays authoritative; only generated outputs are rebuilt. */
  private authoredOutput(path: string): boolean {
    const dependencyPath = normalizeProjectDependencyPath(path) ?? path
    return this.fs.readFile(path) !== null && !this.generatedFiles.has(dependencyPath)
  }

  private matchesBibliographyRequest(
    path: string,
    input: BibliographyInput,
    backend: BibliographyRequest['backend'],
  ): boolean {
    const cached = this.bibliographyRequest
    return (
      this.fs.readFile(path) !== null &&
      !!cached &&
      cached.path === path &&
      cached.backend === backend &&
      cached.version === backend?.version &&
      sameBibliographyInput(cached.input, input)
    )
  }

  /** Record the request and inject its `.bbl`. A failed backend leaves the file the pass
   *  already read and records no request, so the next compile retries. */
  private async injectBibliography(
    engine: CompileEngine,
    path: string,
    bbl: string | null,
    observation: AuxiliaryDependencyObservation,
    input: BibliographyInput,
    backend: BibliographyRequest['backend'],
  ): Promise<boolean> {
    this.currentAuxiliaryDependencies.set('bibliography', observation)
    if (bbl === null) {
      this.bibliographyRequest = null
      return false
    }
    this.bibliographyRequest = { path, input, backend, version: backend?.version }
    return this.injectGeneratedOutput(engine, path, bbl, observation)
  }

  /** Record a stage's output. An unchanged file needs no further pass: the pass that asked
   *  for it already read it. A changed one reaches both file systems and drops checkpoints
   *  that may have typeset the old file (some books put an index or bibliography first). */
  private async injectGeneratedOutput(
    engine: CompileEngine,
    path: string,
    content: string,
    observation: AuxiliaryDependencyObservation,
  ): Promise<boolean> {
    const dependencyPath = normalizeProjectDependencyPath(path) ?? path
    const previous = this.fs.readFile(path)
    this.generatedFiles.add(dependencyPath)
    this.generatedDependencyObservations.set(dependencyPath, observation)
    if (previous === content) return false
    this.incremental?.reset()
    this.heap?.reset()
    this.fs.writeFile(path, content)
    ;(await this.operations.observe(engine.writeFile(path, content))).resume()
    return true
  }

  /** A stage whose request is unchanged keeps its output and the inputs it recorded. */
  private reuseGeneratedOutput(path: string): false {
    const dependencyPath = normalizeProjectDependencyPath(path) ?? path
    const observation = this.generatedDependencyObservations.get(dependencyPath)
    if (observation) this.currentAuxiliaryDependencies.set(observation.stage, observation)
    return false
  }

  /** Bundled biblatex-lite for the bibliography stage → `.bbl`: parse the cited keys from the
   *  `.bcf` and the entries from the project `.bib`s, then generate the documented-subset `.bbl`.
   *  The client default when no Biber backend is registered (so a biblatex document still
   *  gets a bibliography fully on-device). */
  private runClientBiblatexLite(
    source: string,
    bcf: string,
    bibFiles: Record<string, string>,
  ): string {
    const entries = Object.entries(bibFiles).flatMap(([path, content]) =>
      parseBibFile(content, path),
    )
    const citedKeys = parseBcfCitedKeys(bcf)
    // `\nocite{*}` records a `*` key in the .bcf — expand it to every entry, in .bib order.
    const keys = citedKeys.includes('*') ? entries.map((e) => e.key) : citedKeys
    return generateBiblatexBbl({ entries, citedKeys: keys, sort: detectBiblatexSort(source), bcf })
  }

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
  private async maybeRunMakeindex(result: CompileResult, localOnly = false): Promise<boolean> {
    const mainEngine = this.engine
    if (!mainEngine) return false
    if (!result.success && !result.pdf) return false
    if (!projectUsesIndex(this.projectSources())) return false

    const mainBase = this.jobBase
    const outputPath = `${mainBase}.ind`
    if (this.authoredOutput(outputPath)) return false
    const idx = (await this.operations.observe(mainEngine.readFile(`${mainBase}.idx`))).resume()
    if (idx === null) return false
    const registered = this.opts.backends?.resolve(INDEX_STAGE)
    const backend = registered?.location === 'server' ? registered : null
    if (localOnly && backend) return false
    if (this.matchesIndexInput(outputPath, idx, backend))
      return this.reuseGeneratedOutput(outputPath)
    if (!idx.trim() && this.fs.readFile(outputPath) === null) return false

    // Removing the last entry must also remove the formerly generated index.
    const ind = idx.trim() ? await this.buildIndex(mainBase, idx, localOnly) : ''
    const observation: AuxiliaryDependencyObservation = {
      stage: 'index',
      projectInputs: [],
      complete: ind !== null,
    }
    this.currentAuxiliaryDependencies.set('index', observation)
    if (ind === null) return false

    this.indexInput = { path: outputPath, idx, backend, version: backend?.version }
    return this.injectGeneratedOutput(mainEngine, outputPath, ind, observation)
  }

  private matchesIndexInput(
    path: string,
    idx: string,
    backend: ToolBackend<IndexStageRequest, string> | null,
  ): boolean {
    const cached = this.indexInput
    return (
      this.fs.readFile(path) !== null &&
      !!cached &&
      cached.path === path &&
      cached.idx === idx &&
      cached.backend === backend &&
      cached.version === backend?.version
    )
  }

  private async buildIndex(
    mainBase: string,
    idx: string,
    localOnly: boolean,
  ): Promise<string | null> {
    if (localOnly)
      return (await this.operations.observe(this.runClientMakeindex(mainBase, idx))).resume()
    const request: IndexStageRequest = { idx }
    return (
      (await this.operations.observe(runRemoteIndex(this.opts.backends, request))).resume() ??
      (await this.operations.observe(this.runClientMakeindex(mainBase, idx))).resume()
    )
  }

  /** Resolve the project-local custom `.bst` named by `\bibliographystyle` (read from the
   *  VFS), or null when the style is bundled / absent. Shared by the client + server paths. */
  private resolveProjectBst(auxContent: string): { path: string; content: string } | null {
    return resolveBstFile(auxContent, (p) => {
      const c = this.fs.readFile(p)
      return typeof c === 'string' ? c : null
    })
  }

  /** Gather the project's `.bib` databases (path → content) for the bibliography stage. */
  private collectBibFiles(): Record<string, string> {
    const bibFiles: Record<string, string> = {}
    for (const path of this.fs.listFiles()) {
      if (!/\.bib$/i.test(path)) continue
      const content = this.fs.readFile(path)
      if (typeof content === 'string') bibFiles[path] = content
    }
    return bibFiles
  }

  /** Run the bundled client BibTeX (WASM) engine for the bibliography stage → `.bbl`, or
   *  null if it produced none. The default when no server backend is registered. */
  private async runClientBibtex(
    mainBase: string,
    auxContent: string,
    bibFiles: Record<string, string>,
  ): Promise<string | null> {
    const engine = (await this.operations.observe(this.ensureAuxEngine('bibtexEngine'))).resume()
    ;(await this.operations.observe(engine.writeFile(`${mainBase}.aux`, auxContent))).resume()
    for (const [path, content] of Object.entries(bibFiles)) {
      ;(await this.operations.observe(engine.writeFile(path, content))).resume()
    }
    // A `\bibliographystyle{mycustom}` referencing a project-local `mycustom.bst` must be
    // written into the BibTeX engine FS — kpathsea only finds bundled styles otherwise, so a
    // custom style silently yields no `.bbl` (mirrors the UI path's sendFilesToBibtex).
    const bst = this.resolveProjectBst(auxContent)
    if (bst) (await this.operations.observe(engine.writeFile(bst.path, bst.content))).resume()
    ;(await this.operations.observe(engine.compile(mainBase))).resume()
    return (await this.operations.observe(engine.readFile(`${mainBase}.bbl`))).resume() ?? null
  }

  /** Shared constructor options for the bundled aux-stage engines (BibTeX, makeindex):
   *  same asset base / TeX Live version / endpoint as the main engine. */
  private auxEngineOpts(): {
    assetBaseUrl?: string
    texliveUrl?: string
    texliveVersion?: TexliveVersion
  } {
    const opts: { assetBaseUrl?: string; texliveUrl?: string; texliveVersion?: TexliveVersion } = {
      assetBaseUrl: this.assetBaseUrl,
      texliveVersion: this.opts.texliveVersion ?? '2025',
    }
    if (this.opts.texliveUrl) opts.texliveUrl = this.opts.texliveUrl
    return opts
  }

  /** Run the bundled client makeindex (WASM) engine for the index stage → `.ind`, or null
   *  if it produced none. The default when no server backend is registered for `index`. */
  private async runClientMakeindex(mainBase: string, idx: string): Promise<string | null> {
    const engine = (await this.operations.observe(this.ensureAuxEngine('makeindexEngine'))).resume()
    ;(await this.operations.observe(engine.writeFile(`${mainBase}.idx`, idx))).resume()
    ;(await this.operations.observe(engine.compile(mainBase))).resume()
    return (await this.operations.observe(engine.readFile(`${mainBase}.ind`))).resume() ?? null
  }

  private async ensureAuxEngine(
    key: 'bibtexEngine' | 'makeindexEngine',
  ): Promise<BibtexEngine | MakeindexEngine> {
    const existing = this[key]
    if (existing) return existing
    const engine =
      key === 'bibtexEngine'
        ? new BibtexEngine(this.auxEngineOpts())
        : new MakeindexEngine(this.auxEngineOpts())
    engine.setAssetDownloadSession(this.assetDownloads)
    // Own it during initialization so cancellation can terminate its worker.
    this[key] = engine
    try {
      ;(await this.operations.observe(engine.init())).resume()
      return engine
    } catch (error) {
      // Cancellation may already have retired it; never clear a newer instance.
      if (this[key] === engine) {
        this[key] = null
        engine.terminate()
      }
      throw error
    }
  }

  private ensureInitialized(): void {
    if (!this.initialized) {
      throw new Error('WasmTexCompiler is not initialized. Call init() first.')
    }
  }
}

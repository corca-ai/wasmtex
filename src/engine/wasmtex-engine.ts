import type {
  CachedTexliveFile,
  CompileResult,
  CompletionSnapshotProfile,
  ResolverEvidenceReport,
  TexliveFileEntry,
  TexliveVersion,
  WarmupCache,
} from '../types'
import { AssetDownloadError } from './asset-download'
import { BaseWorkerEngine, resolveTexliveUrl } from './base-worker-engine'
import { fetchBloomFilter } from './bloom-filter'
import type { CompileEngine } from './compile-engine'
import { compileArtifact, hasFatalNoOutput } from './compile-output'
import {
  type EngineCompletionObservation,
  parseEngineCompletionObservation,
} from './completion-snapshot'
import { buildDependencyGraph } from './dependency-graph'
import { normalizeProjectDependencyPath } from './dependency-manifest'
import {
  engineFormatUrl,
  engineWorkerUrl,
  formatAssetBase,
  normalizedFormatUrl,
} from './engine-assets'
import { enrichGlyphSuggestions } from './glyph-suggestions'
import { buildDiagnostics, parseGlyphGaps, parseTexErrors } from './parse-errors'
import { type PersistState, persistIfNeeded } from './persist-watermark'
import type { BinaryStore, PersistentCacheOptions } from './persistent-cache'
import { isIndexedDbSupported, PersistentCache } from './persistent-cache'
import { durablePreambleKey, PreambleSnapshotCache, preambleSha256 } from './preamble-cache'
import { extractPreamble } from './preamble-utils'
import { type RawResolverEvidence, ResolverEvidenceCollector } from './resolver-evidence'
import { prefetchTexliveResponses } from './transport-prefetch'
import { createEngineWorker } from './worker-host'

export interface WasmTexEngineOptions {
  /** TeX Live version to use. Defaults to '2025'. */
  texliveVersion?: TexliveVersion
  /** WASM binary to load. Defaults to 'pdftex'. 'xetex'/'luatex' select
   *  the corresponding Unicode engine worker. */
  engineBinary?: 'pdftex' | 'xetex' | 'luatex'
  /** Base URL for WASM assets. Defaults to `import.meta.env.BASE_URL`. */
  assetBaseUrl?: string
  /** Optional base for compatible published .fmt assets; workers keep assetBaseUrl. */
  formatAssetBaseUrl?: string
  /** TexLive server endpoint. Defaults to `${location.origin}${BASE_URL}texlive/`. */
  texliveUrl?: string
  /** Load the Asyncify engine build that can take resumable mid-run checkpoints (#81).
   *  Roughly 20-30% slower per compile than the plain build, so hosts enable it only for
   *  interactive incremental sessions. The headless compiler asks for it only in browsers;
   *  the Node host loads it for an engine constructed with it directly. */
  heapCheckpoints?: boolean
  /** Load the LuaHBTeX checkpoint build, whose Asyncify instrumentation covers only the
   *  functions on the stack while TeX reads a project line. Separate from
   *  {@link heapCheckpoints} so a pdfLaTeX setting never loads it. */
  luatexHeapCheckpoints?: boolean
  /** If true, do not attempt to preload the base .fmt file. */
  skipFormatPreload?: boolean
  /** If true, disable precompiled preamble snapshots and always run a full
   *  compile. An escape hatch for documents incompatible with preamble
   *  precompilation. Defaults to false (snapshots enabled). */
  disablePreambleSnapshot?: boolean
  /** Pre-fetched TeX Live files from `warmup()`. */
  warmupCache?: WarmupCache
  /** Enable the built-in persistent (IndexedDB) cache of fetched TeX Live assets.
   *  Rehydrates on init and auto-persists after compiles that fetched new files,
   *  so return visits are near-instant and work offline. Silently no-ops where
   *  IndexedDB is unavailable. Defaults to false. */
  persistentCache?: boolean
  /** Persist document-specific pdfLaTeX preamble formats across worker sessions.
   *  Requires an immutable `preambleCacheIdentity.mirrorRevision`. */
  persistentPreambleCache?: boolean
  /** Immutable TeX Live mirror identity used to fail closed on cache reuse. */
  preambleCacheIdentity?: { mirrorRevision: string | null }
  /** Test/integration injection point; browser hosts normally omit it. @internal */
  preambleCacheStore?: BinaryStore
  /** Exact compile profile attached to host-local resolver evidence. */
  resolverProfile?: CompletionSnapshotProfile
}

/** Counter for unique message IDs. */
let nextMsgId = 1

/** Incoming response message from the WASM worker. */
interface WorkerMessage {
  sharedCheckpoints?: boolean
  heapCheckpointRetention?: unknown
  pagePreviewFallback?: boolean
  checkpointIds?: string[]
  pagePreviewFork?: boolean
  previewChannel?: boolean
  resumeRecorder?: boolean
  previewState?: unknown
  previewSender?: MessagePort
  result?: string
  status?: number
  cmd?: string
  msgId?: string
  file?: string
  log?: string
  pdf?: ArrayBuffer
  synctex?: ArrayBuffer
  format?: ArrayBuffer
  /** Checkpoint format + head PDF (incremental compile, #55). */
  fmt?: ArrayBuffer
  headPdf?: ArrayBuffer
  data?: string
  preambleSnapshot?: boolean
  preambleRebuilt?: boolean
  phaseTimings?: unknown
  preambleFormat?: ArrayBuffer
  preambleHash?: string
  preambleInputFiles?: string[]
  engineCommands?: string[]
  engineCommandsComplete?: boolean
  engineCommandsDropped?: number
  inputFiles?: string[]
  inputFilesComplete?: boolean
  semanticTrace?: string
  completionObservations?: string[]
  files?: CachedTexliveFile[]
  notFound?: TexliveFileEntry[]
  evidence?: RawResolverEvidence
}

function resolverTelemetry(
  resolver: ResolverEvidenceReport | undefined,
): Record<string, never> | { resolver: ResolverEvidenceReport } {
  return resolver ? { resolver } : {}
}

function applyEngineCommandObservation(result: CompileResult, data: WorkerMessage): void {
  const rawCommands = Array.isArray(data.engineCommands) ? data.engineCommands : null
  const commands = rawCommands?.filter((command): command is string => typeof command === 'string')
  if (commands) result.engineCommands = commands

  const engineDropped = data.engineCommandsDropped
  if (
    typeof engineDropped !== 'number' ||
    !Number.isSafeInteger(engineDropped) ||
    engineDropped < 0
  ) {
    result.engineCommandsComplete = false
    return
  }
  const hostDropped = rawCommands ? rawCommands.length - (commands?.length ?? 0) : 0
  result.engineCommandsDropped = Math.min(Number.MAX_SAFE_INTEGER, engineDropped + hostDropped)
  result.engineCommandsComplete =
    rawCommands !== null && data.engineCommandsComplete === true && hostDropped === 0
}

function applyRecorderObservation(result: CompileResult, data: WorkerMessage): void {
  if (!Array.isArray(data.inputFiles)) {
    result.inputFilesComplete = false
    return
  }
  const inputFiles = data.inputFiles.filter((path): path is string => typeof path === 'string')
  result.inputFiles = inputFiles
  result.inputFilesComplete =
    data.inputFilesComplete === true && inputFiles.length === data.inputFiles.length
}

/** Merge two warmup caches; `override` entries win on key collisions.
 *  Exported for unit testing — the merge must keep `files` and `notFound`
 *  disjoint (the worker resolves a 404 before a preloaded file). */
export function mergeWarmupCaches(base: WarmupCache, override: WarmupCache): WarmupCache {
  const byKey = new Map<string, CachedTexliveFile>()
  for (const file of base.files) byKey.set(`${file.format}/${file.filename}`, file)
  for (const file of override.files) byKey.set(`${file.format}/${file.filename}`, file)

  // Keys the override explicitly marks missing must win over any cached bytes.
  const overrideNotFound = new Set(override.notFound.map((e) => `${e.format}/${e.filename}`))

  const seen = new Set<string>()
  const notFound: TexliveFileEntry[] = []
  for (const entry of [...base.notFound, ...override.notFound]) {
    const key = `${entry.format}/${entry.filename}`
    if (seen.has(key)) continue
    // Reconcile cross-list collisions so a key never appears in both lists: an
    // override 404 deletes the cached file; otherwise a (base or override) file
    // supersedes a base 404. The worker resolves a 404 before a preloaded file,
    // so leaving a key in both would shadow real bytes the caller supplied.
    if (byKey.has(key)) {
      if (overrideNotFound.has(key)) byKey.delete(key)
      else continue
    }
    seen.add(key)
    notFound.push(entry)
  }

  const merged: WarmupCache = { files: [...byKey.values()], notFound }
  const bloom = override.bloomFilter ?? base.bloomFilter
  if (bloom) merged.bloomFilter = bloom
  return merged
}

/** Checkpoints the worker took during this run (#81), as reported in the response. */
export function applyHeapCheckpoints(
  result: CompileResult,
  data: {
    heapCheckpointRetention?: unknown
    heapCheckpoints?: unknown
    heapCheckpointRefusals?: unknown
  },
): void {
  if (Array.isArray(data.heapCheckpointRefusals)) {
    result.heapCheckpointRefusals = data.heapCheckpointRefusals.flatMap((entry) => {
      const r = entry as Record<string, unknown>
      if (typeof r.id !== 'string' || (r.reason !== 'stack' && r.reason !== 'budget')) return []
      return [
        { id: r.id, reason: r.reason, ...(typeof r.bytes === 'number' ? { bytes: r.bytes } : {}) },
      ]
    })
  }
  const retained = data.heapCheckpointRetention
  if (
    typeof retained === 'object' &&
    retained !== null &&
    'ids' in retained &&
    'bytes' in retained &&
    Array.isArray(retained.ids) &&
    retained.ids.every((id): id is string => typeof id === 'string' && id.length > 0) &&
    new Set(retained.ids).size === retained.ids.length &&
    typeof retained.bytes === 'number' &&
    Number.isSafeInteger(retained.bytes) &&
    retained.bytes >= 0
  ) {
    result.heapCheckpointRetention = { ids: [...retained.ids], bytes: retained.bytes }
  }
  const raw = (data as { heapCheckpoints?: unknown }).heapCheckpoints
  if (!Array.isArray(raw)) return
  result.heapCheckpoints = raw.map((c) => {
    const r = c as Record<string, unknown>
    const inputs =
      Array.isArray(r.inputs) &&
      r.inputs.every((path): path is string => typeof path === 'string' && path.length > 0)
        ? r.inputs
        : null
    return {
      ...(typeof r.path === 'string' ? { path: r.path, prefixSafe: r.prefixSafe === true } : {}),
      id: String(r.id),
      line: Number(r.line),
      bytes: Number(r.bytes) || 0,
      ms: Number(r.ms) || 0,
      inputs,
      inputsComplete: r.inputsComplete === true && inputs !== null && inputs.length > 0,
    }
  })
}

export class WasmTexPdftexEngine extends BaseWorkerEngine<WorkerMessage> implements CompileEngine {
  private readonly formatCacheIdentity: string | undefined
  private formatPath: string
  private skipFormatPreload: boolean
  private version: TexliveVersion
  private warmupCache: WarmupCache | undefined
  private readonly warmupPositiveSources = new Map<string, 'warmup-cache' | 'persistent-cache'>()
  private readonly warmupNegativeSources = new Map<string, 'warmup-negative' | 'durable-negative'>()
  private preambleSnapshotEnabled: boolean
  private persistentCacheEnabled: boolean
  private readonly assetBaseUrl: string
  private readonly effectiveTexliveUrl: string
  private readonly preambleMirrorRevision: string | null
  private preambleCache: PreambleSnapshotCache | null = null
  private engineBuildId: string | null = null
  private readonly projectFiles = new Map<string, string | Uint8Array>()
  private loadedPreambleKey: string | null = null
  private attemptedPreambleKey: string | null = null
  private activePreambleDependencies = new Set<string>()
  private preamblePersistInFlight: Promise<void> | null = null
  private durableCache: PersistentCache | null = null
  private readonly persistentAssetOptions: PersistentCacheOptions
  private bloomFilter: ArrayBuffer | undefined
  /** Main file name, tracked for source-based dependency extraction. */
  private mainFileName = 'main.tex'
  private fileCheckpointsSupported = false
  private heapCheckpointsSupported = false
  private lineCheckpointsSupported = false
  private pagePreviewSupported = false
  private pagePreviewForkSupported = false
  private previewChannel = false
  private pagePreviewFallbackSupported = false
  private resumeRecorderSupported = false
  private previewFallbackId: string | undefined

  /** @internal The additional checkpoint actually admitted by the fork. */
  get pagePreviewFallbackId(): string | undefined {
    return this.previewFallbackId
  }
  private readonly forkOptions: WasmTexEngineOptions
  private sharedCheckpointsSupported = false
  private checkpointBudget: { maxCount: number; maxBytes: number } | undefined
  private previewForkInitializing = false
  /** Last-written text sources, so dependency extraction can read the main source
   *  synchronously (no worker round-trip). */
  private readonly sources = new Map<string, string>()
  private transportPrefetchSupported = false
  private transportPrefetchAttempted = false
  private transportPrefetchAbort: AbortController | null = null
  private completionObservation: EngineCompletionObservation | null = null
  /** Download/persist watermark (drives auto-persist; single-flight guarded). */
  private readonly persist: PersistState = { downloadCount: 0, lastPersisted: -1, inFlight: false }
  private readonly resolver: ResolverEvidenceCollector

  public onFileDownload?: (filename: string) => void

  private downloadAbort = new AbortController()

  constructor(options?: WasmTexEngineOptions) {
    const base = options?.assetBaseUrl ?? import.meta.env.BASE_URL
    const version = options?.texliveVersion ?? '2025'
    const binary = options?.engineBinary ?? 'pdftex'
    super(
      options?.heapCheckpoints
        ? `${engineWorkerUrl(base, version, binary)}?engine=checkpoint`
        : engineWorkerUrl(base, version, binary),
      options?.texliveUrl ?? null,
    )
    this.forkOptions = { ...options }
    this.formatPath = engineFormatUrl(
      formatAssetBase(base, options?.formatAssetBaseUrl),
      version,
      binary,
    )
    this.formatCacheIdentity = normalizedFormatUrl(this.formatPath, options?.formatAssetBaseUrl)
    this.skipFormatPreload = !!options?.skipFormatPreload
    this.version = version
    this.warmupCache = options?.warmupCache
    this.preambleSnapshotEnabled = !options?.disablePreambleSnapshot
    this.persistentCacheEnabled = !!options?.persistentCache && isIndexedDbSupported()
    this.assetBaseUrl = base
    this.effectiveTexliveUrl = resolveTexliveUrl(options?.texliveUrl ?? null, version)
    this.persistentAssetOptions = {
      version,
      texliveUrl: this.effectiveTexliveUrl,
      mirrorRevision: options?.resolverProfile?.mirrorRevision ?? null,
    }
    this.preambleMirrorRevision = options?.preambleCacheIdentity?.mirrorRevision ?? null
    this.resolver = new ResolverEvidenceCollector(
      'pdftex',
      options?.resolverProfile ?? {
        id: `texlive-${version}`,
        texliveYear: version,
        mirrorRevision: this.preambleMirrorRevision,
      },
    )
    if (
      options?.persistentPreambleCache &&
      this.preambleMirrorRevision &&
      (isIndexedDbSupported() || options.preambleCacheStore)
    ) {
      this.preambleCache = new PreambleSnapshotCache(
        options.preambleCacheStore ? { store: options.preambleCacheStore } : {},
      )
    }
  }

  async init(): Promise<void> {
    if (this.worker) {
      throw new Error('Engine already initialized')
    }

    const downloadAbort = new AbortController()
    this.downloadAbort = downloadAbort
    this.status = 'loading'
    this.transportPrefetchSupported = false
    this.transportPrefetchAttempted = false

    const worker = createEngineWorker(this.enginePath)
    this.worker = worker
    const ready = this.waitForStartup((resolve, reject) => {
      worker.onmessage = (ev) => {
        if (this.worker !== worker) return
        if (this.handleAssetDownloadMessage(ev.data)) return
        this.dispatchWorkerMessage(ev.data as WorkerMessage, resolve, reject)
      }

      // A ready worker can fail while independent startup downloads are pending.
      // Cancel that initialization's assets as well as settling command waiters.
      worker.onerror = (err) => {
        if (this.worker !== worker) return
        const error = this.handleWorkerError(err)
        downloadAbort.abort(error)
        reject(error)
      }
    })

    // Fetch independent inputs while the worker downloads and instantiates WASM.
    // Installation still waits for ready, and warmup retains precedence over map preload.
    const inputs = this.previewForkInitializing
      ? undefined
      : this.prepareInitInputs(downloadAbort.signal)
    const [, prepared] = await Promise.all([ready, inputs])
    downloadAbort.signal.throwIfAborted()
    this.assertCurrentWorker(worker)

    // Set TexLive endpoint — proxied through Vite dev server (/texlive/ → texlive:5001)
    // Note: do NOT use PdfTeXEngine's setTexliveEndpoint() — it has a bug
    // that nullifies the worker reference after posting the message
    this.worker!.postMessage({ cmd: 'settexliveurl', url: this.effectiveTexliveUrl })

    // Apply the preamble-snapshot opt-out before any compile runs. The worker
    // defaults to enabled, so we only need to message it when disabling.
    if (!this.preambleSnapshotEnabled) {
      this.worker!.postMessage({ cmd: 'setpreamblesnapshot', enabled: false })
    }
    if (this.previewForkInitializing) {
      await this.loadEngineBuildId(downloadAbort.signal)
      downloadAbort.signal.throwIfAborted()
      this.assertCurrentWorker(worker)
      return
    }

    if (!prepared) return
    if (prepared.warmup) await this.injectWarmupCache(prepared.warmup)
    else if (prepared.bloom) {
      if (this.persistentCacheEnabled) this.bloomFilter = prepared.bloom.slice(0)
      this.worker!.postMessage({ cmd: 'loadbloom', data: prepared.bloom }, [prepared.bloom])
    }
    downloadAbort.signal.throwIfAborted()
    this.assertCurrentWorker(worker)

    await Promise.all([
      this.preloadFormat(prepared.format),
      this.preloadTexliveFile(11, 'pdftex.map', prepared.map),
      this.preambleCache || this.pagePreviewForkSupported
        ? this.loadEngineBuildId(downloadAbort.signal)
        : Promise.resolve(),
    ])
    downloadAbort.signal.throwIfAborted()
    this.assertCurrentWorker(worker)
  }

  private async prepareInitInputs(signal: AbortSignal) {
    const format = this.skipFormatPreload
      ? Promise.resolve(null)
      : this.fetchGzWithProgress(this.formatPath, signal)
    const assets = this.resolveWarmupCache(signal).then(async (warmup) => {
      signal.throwIfAborted()
      const [map, bloom] = await Promise.all([
        this.warmupPositiveSources.has('11/pdftex.map')
          ? Promise.resolve(null)
          : this.fetchGzWithProgress(
              `${this.effectiveTexliveUrl}pdftex/11/pdftex.map`,
              signal,
              false,
            ),
        warmup
          ? Promise.resolve(null)
          : fetchBloomFilter(this.effectiveTexliveUrl, { signal }, undefined, (event) =>
              this.onAssetDownload?.(event),
            ).catch(() => null),
      ])
      return { warmup, map, bloom }
    })
    const [formatBytes, prepared] = await Promise.all([format, assets])
    return { ...prepared, format: formatBytes }
  }

  private async loadEngineBuildId(signal: AbortSignal): Promise<void> {
    try {
      const response = await fetch(
        `${this.assetBaseUrl}wasmtex/${this.version}/BUILD-RECEIPT.pdftex.json`,
        { signal },
      )
      if (!response.ok) return
      const receipt = (await response.json()) as {
        buildId?: unknown
        family?: unknown
        texliveYear?: unknown
      }
      signal.throwIfAborted()
      if (
        typeof receipt.buildId === 'string' &&
        /^[a-f0-9]{64}$/.test(receipt.buildId) &&
        receipt.family === 'pdftex' &&
        receipt.texliveYear === this.version
      ) {
        this.engineBuildId = receipt.buildId
      }
    } catch {
      // Receipt unavailable/malformed: durable preamble reuse stays disabled.
    }
  }

  /**
   * Dispatch a worker message to the appropriate handler.
   * Separated from init() to reduce cognitive complexity.
   */
  protected dispatchWorkerMessage(
    data: WorkerMessage,
    initResolve: () => void,
    initReject: (err: Error) => void,
  ): void {
    // Init message (no msgId) — the WASM postRun callback
    if (!data.cmd && !data.msgId) {
      if (data.result === 'ok') {
        this.status = 'ready'
        this.transportPrefetchSupported =
          (data as { transportPrefetch?: unknown }).transportPrefetch === true
        this.lineCheckpointsSupported =
          (data as { lineCheckpoints?: unknown }).lineCheckpoints === true
        this.heapCheckpointsSupported =
          (data as { heapCheckpoints?: unknown }).heapCheckpoints === true
        this.pagePreviewSupported = (data as { pagePreview?: unknown }).pagePreview === true
        this.pagePreviewForkSupported = data.pagePreviewFork === true
        this.previewChannel = data.previewChannel === true
        this.pagePreviewFallbackSupported = data.pagePreviewFallback === true
        this.resumeRecorderSupported = data.resumeRecorder === true
        this.sharedCheckpointsSupported = data.sharedCheckpoints === true
        this.fileCheckpointsSupported =
          (data as { fileCheckpoints?: unknown }).fileCheckpoints === true
        initResolve()
      } else {
        this.status = 'error'
        initReject(new Error('Engine failed to initialize'))
      }
      return
    }

    // Dispatch by msgId (new protocol for parallel messages)
    if (data.msgId && this.deliverResponse(data.msgId, data)) {
      return
    }

    // Dispatch by cmd (legacy protocol for compile/readfile)
    if (data.cmd) {
      if (this.handleResolverMessage(data)) return
      if (data.cmd === 'downloading' && data.file) {
        this.persist.downloadCount++
        this.onFileDownload?.(data.file)
        return
      }

      this.deliverResponse(`cmd:${data.cmd}`, data)
    }
  }

  private handleResolverMessage(data: WorkerMessage): boolean {
    if (data.cmd === 'resolverready') {
      this.resolver.markSupported()
      return true
    }
    if (data.cmd === 'resolver' && data.evidence) {
      this.resolver.record(data.evidence)
      return true
    }
    return false
  }

  private async preloadFormat(buf: ArrayBuffer | null): Promise<void> {
    if (!buf) return
    // Absence was handled before this point. A rejected supplied format is a
    // corrupt/incompatible input, not permission to generate a replacement.
    const response = await this.postMessageWithResponse(
      { cmd: 'loadformat', data: buf },
      'cmd:loadformat',
      [buf],
    )
    if (response.result !== 'ok') throw new AssetDownloadError('invalid')
  }

  /** Pre-load a texlive file into the worker's MEMFS cache. */
  private async preloadTexliveFile(
    format: number,
    filename: string,
    buf: ArrayBuffer | null,
  ): Promise<void> {
    if (!buf) return
    try {
      const msgId = `msg-${nextMsgId++}`
      await this.postMessageWithResponse(
        { cmd: 'preloadtexlive', format, filename, data: buf, source: 'warmup-cache', msgId },
        msgId,
        [buf],
      )
    } catch {
      // File not available — worker will fetch on demand via XHR
    }
  }

  /** Inject pre-fetched warmup cache into the worker. */
  protected async injectWarmupCache(cache: WarmupCache): Promise<void> {
    const promises: Promise<unknown>[] = []

    // Send each cached file to the worker via preloadtexlive.
    // Copy each buffer so the original cache stays usable across multiple init() calls.
    for (const file of cache.files) {
      const msgId = `msg-${nextMsgId++}`
      const buf = file.data.slice(0)
      promises.push(
        this.postMessageWithResponse(
          {
            cmd: 'preloadtexlive',
            format: file.format,
            filename: file.filename,
            data: buf,
            source:
              this.warmupPositiveSources.get(`${file.format}/${file.filename}`) ?? 'warmup-cache',
            msgId,
          },
          msgId,
          [buf],
        ),
      )
    }

    // Send 404 entries in a single batch.
    // Uses a timeout because old pre-built WASM workers won't have the
    // preload404 command and will silently ignore it (no response).
    const negativeGroups = [
      {
        source: 'warmup-negative' as const,
        entries: cache.notFound.filter(
          (entry) =>
            this.warmupNegativeSources.get(`${entry.format}/${entry.filename}`) !==
            'durable-negative',
        ),
      },
      {
        source: 'durable-negative' as const,
        entries: cache.notFound.filter(
          (entry) =>
            this.warmupNegativeSources.get(`${entry.format}/${entry.filename}`) ===
            'durable-negative',
        ),
      },
    ]
    for (const group of negativeGroups) {
      if (group.entries.length === 0) continue
      const msgId = `msg-${nextMsgId++}`
      const preload404 = this.postMessageWithResponse(
        { cmd: 'preload404', entries: group.entries, source: group.source, msgId },
        msgId,
      )
      // An old worker lacking the preload404 command never replies, so the
      // waiter registered under msgId would leak for the engine's lifetime.
      // On timeout, drop it (a no-op once deliverResponse already cleared it).
      const timeout = new Promise<void>((resolve) =>
        setTimeout(() => {
          this.pendingResponses.delete(msgId)
          resolve()
        }, 2000),
      )
      promises.push(Promise.race([preload404, timeout]))
    }

    // Send bloom filter to worker if available
    if (cache.bloomFilter) {
      const buf = cache.bloomFilter.slice(0)
      this.worker!.postMessage({ cmd: 'loadbloom', data: buf }, [buf])
    }

    await Promise.all(promises)
  }

  /**
   * Fetch a URL with optional download-progress tracking for the .fmt preload.
   */
  private async fetchGzWithProgress(
    url: string,
    signal: AbortSignal,
    progress = true,
  ): Promise<ArrayBuffer | null> {
    const bytes = await this.assetDownloads.read(url, {
      asset: progress ? 'format' : 'data',
      signal,
      ...(progress && this.onProgress ? { onPercent: this.onProgress } : {}),
    })
    return bytes ? (bytes.buffer as ArrayBuffer) : null
  }

  async mkdir(path: string): Promise<void> {
    this.checkInitialized()
    await this.postMessageWithResponse({ cmd: 'mkdir', url: path }, 'cmd:mkdir')
  }

  async writeFile(path: string, content: string | Uint8Array): Promise<void> {
    this.checkInitialized()
    this.projectFiles.set(path, content)
    if (typeof content === 'string') this.sources.set(path, content)
    if (this.activePreambleDependencies.has(path)) {
      this.loadedPreambleKey = null
      this.attemptedPreambleKey = null
      this.activePreambleDependencies.clear()
    }
    await this.postMessageWithResponse(
      { cmd: 'writefile', url: path, src: content },
      'cmd:writefile',
    )
  }

  setMainFile(path: string): void {
    this.checkInitialized()
    if (path !== this.mainFileName) {
      this.loadedPreambleKey = null
      this.attemptedPreambleKey = null
      this.activePreambleDependencies.clear()
    }
    this.mainFileName = path
    this.worker!.postMessage({ cmd: 'setmainfile', url: path })
  }

  /**
   * Enable or disable precompiled preamble snapshots at runtime.
   * When disabled, every compile re-runs the full preamble (no `.fmt` reuse).
   */
  setPreambleSnapshot(enabled: boolean): void {
    this.checkInitialized()
    this.preambleSnapshotEnabled = enabled
    if (!enabled) {
      this.loadedPreambleKey = null
      this.attemptedPreambleKey = null
      this.activePreambleDependencies.clear()
    }
    this.worker!.postMessage({ cmd: 'setpreamblesnapshot', enabled })
  }

  /** Whether preamble snapshots are currently enabled. */
  isPreambleSnapshotEnabled(): boolean {
    return this.preambleSnapshotEnabled
  }

  async flushCache(): Promise<void> {
    this.checkInitialized()
    await this.preamblePersistInFlight
    this.loadedPreambleKey = null
    this.attemptedPreambleKey = null
    this.activePreambleDependencies.clear()
    this.projectFiles.clear()
    this.sources.clear()
    this.worker!.postMessage({ cmd: 'flushcache' })
  }

  /**
   * Resolve the warmup set used to seed the worker: the durable cache (if
   * enabled) rehydrated from a previous session, merged with any caller-provided
   * `warmupCache`.
   */
  private async resolveWarmupCache(signal: AbortSignal): Promise<WarmupCache | undefined> {
    let resolved = this.warmupCache
    if (this.persistentCacheEnabled) {
      this.durableCache = new PersistentCache(this.persistentAssetOptions)
      try {
        const stored = await this.durableCache.load()
        signal.throwIfAborted()
        if (stored) {
          resolved = resolved ? mergeWarmupCaches(stored, resolved) : stored
          // The durable set is already saved; don't re-persist until new downloads.
          this.persist.lastPersisted = 0
        }
      } catch {
        // Corrupt/unavailable durable cache — fall back to the provided warmup only.
      }
    }
    signal.throwIfAborted()
    this.recordWarmupSources(resolved)
    if (resolved?.bloomFilter) this.bloomFilter = resolved.bloomFilter
    return resolved
  }

  private recordWarmupSources(resolved: WarmupCache | undefined): void {
    this.warmupPositiveSources.clear()
    this.warmupNegativeSources.clear()
    const callerFileKeys = new Set(
      this.warmupCache?.files.map((file) => `${file.format}/${file.filename}`) ?? [],
    )
    const callerNegativeKeys = new Set(
      this.warmupCache?.notFound.map((entry) => `${entry.format}/${entry.filename}`) ?? [],
    )
    for (const file of resolved?.files ?? []) {
      const key = `${file.format}/${file.filename}`
      this.warmupPositiveSources.set(
        key,
        callerFileKeys.has(key) ? 'warmup-cache' : 'persistent-cache',
      )
    }
    for (const entry of resolved?.notFound ?? []) {
      const key = `${entry.format}/${entry.filename}`
      this.warmupNegativeSources.set(
        key,
        callerNegativeKeys.has(key) ? 'warmup-negative' : 'durable-negative',
      )
    }
  }

  /**
   * Export the worker's in-memory TeX Live cache: every file fetched or
   * preloaded this session (by `format/name`) plus the accumulated 404 set.
   */
  async dumpTexliveCache(): Promise<WarmupCache> {
    this.checkInitialized()
    const msgId = `msg-${nextMsgId++}`
    const data = await this.postMessageWithResponse({ cmd: 'dumpcache', msgId }, msgId)
    const result: WarmupCache = { files: data.files ?? [], notFound: data.notFound ?? [] }
    if (this.bloomFilter) result.bloomFilter = this.bloomFilter
    return result
  }

  /** Persist the worker's current TeX Live cache to the durable store (if enabled). */
  async persistTexliveCache(): Promise<void> {
    if (!this.durableCache) return
    await this.durableCache.saveFrom(() => this.dumpTexliveCache())
  }

  /** Number of files the worker has reported downloading on demand this session. */
  getDownloadCount(): number {
    return this.persist.downloadCount
  }

  /** Clear this mirror namespace and the separate durable preamble cache. */
  async clearCache(): Promise<void> {
    const cache =
      this.durableCache ??
      (isIndexedDbSupported() ? new PersistentCache(this.persistentAssetOptions) : null)
    await Promise.all([cache?.clear(), this.preambleCache?.clear()])
  }

  private maybePersistCache(): void {
    if (!this.durableCache) return
    // Advance the watermark only after a confirmed save, leaving it unadvanced on failure
    // so a later compile retries instead of treating un-saved files as persisted; the shared
    // helper also single-flight-guards overlapping saves. (See persist-watermark.ts.)
    void persistIfNeeded(this.persist, () => this.persistTexliveCache())
  }

  /** Build and return the base pdflatex format with this exact engine binary.
   *  Release tooling uses this instead of depending on an application-side event
   *  or reaching into the worker protocol directly. */
  async buildFormat(): Promise<Uint8Array> {
    this.checkReady()
    this.status = 'compiling'

    const data = await this.postMessageWithResponse({ cmd: 'compileformat' }, 'cmd:compile')
    this.status = 'ready'

    if (data.result !== 'ok' || data.status !== 0 || !data.pdf) {
      throw new Error(`Failed to build pdflatex format:\n${data.log || 'unknown engine error'}`)
    }
    return new Uint8Array(data.pdf)
  }

  /** Dense source placement requires a worker whose Asyncify allocation survives resets. */
  get supportsLineCheckpoints(): boolean {
    return this.heapCheckpointsSupported && this.lineCheckpointsSupported
  }

  /** True once the worker reported the Asyncify build (see the `heapCheckpoints` option). */
  get supportsHeapCheckpoints(): boolean {
    return this.heapCheckpointsSupported
  }

  get supportsFileCheckpoints(): boolean {
    return this.fileCheckpointsSupported
  }

  get supportsSharedCheckpoints(): boolean {
    return this.sharedCheckpointsSupported
  }

  /** Whether a heap-checkpoint resume reports every input it read; older workers
   *  lose the reads made after the checkpoint. */
  get supportsResumeRecorder(): boolean {
    return this.resumeRecorderSupported
  }

  setCheckpointBudget(maxCount: number, maxBytes: number): void {
    this.checkpointBudget = { maxCount: Math.min(maxCount, 64), maxBytes }
  }

  override terminate(): void {
    this.downloadAbort.abort()
    this.transportPrefetchAbort?.abort()
    super.terminate()
  }

  private async prefetchTransport(): Promise<void> {
    this.transportPrefetchAttempted = true
    const worker = this.worker
    const controller = new AbortController()
    this.transportPrefetchAbort = controller
    const timeout = setTimeout(() => controller.abort(), 1500)
    try {
      const files = await prefetchTexliveResponses(
        this.sources.values(),
        this.effectiveTexliveUrl,
        controller.signal,
        new Set(this.warmupPositiveSources.keys()),
      )
      // A deadline keeps useful completed responses; termination must never install into a new worker.
      if (!worker || this.worker !== worker) throw new DOMException('Engine disposed', 'AbortError')
      if (this.status !== 'compiling') throw new Error('Engine unavailable during prefetch')
      const msgId = `msg-${nextMsgId++}`
      await this.postMessageWithResponse(
        { cmd: 'preloadtransport', files, msgId },
        msgId,
        files.map((file) => file.data),
      )
    } finally {
      clearTimeout(timeout)
      if (this.transportPrefetchAbort === controller) this.transportPrefetchAbort = null
    }
  }

  /** Compile; on the checkpoint build, `checkpoints` asks the worker to keep a resumable
   *  state before reading each listed main-file line (reported in `result.heapCheckpoints`). */
  async compile(options?: {
    checkpoints?: Array<{ id: string; line: number; path?: string }>
  }): Promise<CompileResult> {
    if (this.transportPrefetchSupported && !this.transportPrefetchAttempted) {
      this.checkReady()
      this.status = 'compiling'
      try {
        await this.prefetchTransport()
      } finally {
        if (this.status === 'compiling') this.status = 'ready'
      }
    }
    const checkpoints = options?.checkpoints?.length ? options.checkpoints : undefined
    return this.runCompile(
      checkpoints ? { cmd: 'compilelatex', checkpoints } : { cmd: 'compilelatex' },
    )
  }

  /** Resume a compile from a checkpoint taken earlier (#81): the worker restores that
   *  state, reads the rest of the main file as the host last wrote it, and finishes the
   *  run like a normal compile - a complete PDF and SyncTeX, no splicing. The caller
   *  guarantees the checkpoint is still valid (unchanged bytes before its line, unchanged
   *  inputs). Further `checkpoints` after the resume line can be taken on the way. */
  async compileFromHeapCheckpoint(
    id: string,
    checkpoints?: Array<{ id: string; line: number; path?: string }>,
  ): Promise<CompileResult> {
    if (!this.heapCheckpointsSupported) {
      throw new Error('heap checkpoints are not supported by this engine')
    }
    return this.runCompile({
      cmd: 'compileheapcheckpoint',
      id,
      ...(checkpoints?.length ? { checkpoints } : {}),
    })
  }

  /** Disposable PDF prefix; auxiliary files are restored by the worker. */
  async compilePagePreview(
    pageLimit: number,
    checkpointId?: string,
  ): Promise<CompileResult | null> {
    if (!this.pagePreviewSupported) return null
    return this.runCompile({ cmd: 'compilepagepreview', pageLimit, id: checkpointId })
  }

  /** @internal Same-build, host-local fork for disposable page previews only.
   * The opaque state never escapes this method or enables canonical compilation.
   */
  async forkForPagePreview(
    id: string,
    signal?: AbortSignal,
    fallbackId?: string,
  ): Promise<WasmTexPdftexEngine | null> {
    if (!this.pagePreviewForkSupported || !this.engineBuildId || this.status !== 'ready')
      return null
    signal?.throwIfAborted()
    // A fresh channel queues one structured clone while the sibling starts.
    // The SDK never reads its payload. Older workers still relay via the host.
    const channel =
      this.previewChannel && typeof MessageChannel === 'function' ? new MessageChannel() : undefined
    const pending = this.postMessageWithResponse(
      {
        cmd: 'exportpagepreview',
        previewPort: channel?.port1,
        id,
        fallbackId: this.pagePreviewFallbackSupported ? fallbackId : undefined,
      },
      'cmd:exportpagepreview',
      channel ? [channel.port1] : undefined,
    )
    try {
      return await this.createPreviewFork(pending, signal, fallbackId, channel)
    } finally {
      // Closing the sender before the queued receiver is transferred can lose
      // the message in Firefox. Also drain a reply that arrived after abort.
      if (channel) {
        void pending.then(
          (reply) => reply.previewSender?.close(),
          () => {},
        )
        channel.port1.close()
        channel.port2.close()
      }
    }
  }

  private async createPreviewFork(
    pending: Promise<WorkerMessage>,
    signal: AbortSignal | undefined,
    fallbackId: string | undefined,
    channel: MessageChannel | undefined,
  ): Promise<WasmTexPdftexEngine | null> {
    const mainFileName = this.mainFileName
    const sources = new Map(this.sources)
    const projectFiles = new Map(this.projectFiles)
    if (!channel) {
      const legacy = await abortablePreviewSetup(pending, signal)
      signal?.throwIfAborted()
      if (legacy.result !== 'ok' || !legacy.previewState) return null
    }
    const forkOptions = { ...this.forkOptions }
    delete forkOptions.warmupCache
    const fork = new WasmTexPdftexEngine({
      ...forkOptions,
      skipFormatPreload: true,
      persistentCache: false,
      persistentPreambleCache: false,
    })
    fork.previewForkInitializing = true
    const abort = () => fork.terminate()
    signal?.addEventListener('abort', abort, { once: true })
    try {
      const state = await fork.startPreviewReceiver(pending, channel, signal)
      if (
        !state ||
        fork.engineBuildId !== this.engineBuildId ||
        (channel && !fork.previewChannel)
      ) {
        fork.terminate()
        return null
      }
      const imported = await fork.postMessageWithResponse(
        { cmd: 'importpagepreview', previewState: state.previewState, previewPort: channel?.port2 },
        'cmd:importpagepreview',
        channel ? [channel.port2] : undefined,
      )
      if (imported.result !== 'ok') {
        fork.terminate()
        return null
      }
      signal?.throwIfAborted()
      fork.previewFallbackId =
        fallbackId && state.checkpointIds?.includes(fallbackId) ? fallbackId : undefined
      fork.mainFileName = mainFileName
      for (const [path, source] of sources) fork.sources.set(path, source)
      for (const [path, content] of projectFiles) fork.projectFiles.set(path, content)
      return fork
    } catch (error) {
      fork.terminate()
      throw error
    } finally {
      signal?.removeEventListener('abort', abort)
    }
  }

  private async startPreviewReceiver(
    pending: Promise<WorkerMessage>,
    channel?: MessageChannel,
    signal?: AbortSignal,
  ): Promise<WorkerMessage | null> {
    // A refused export must unblock a sibling waiting for its ready message.
    const refused = new Error('Preview export refused')
    const exported = pending.then((reply) => {
      if (channel && (reply.result !== 'ok' || !reply.previewSender)) throw refused
      return reply
    })
    try {
      const [state] = await abortablePreviewSetup(Promise.all([exported, this.init()]), signal)
      signal?.throwIfAborted()
      return state
    } catch (error) {
      if (error === refused) return null
      throw error
    }
  }

  /** Free checkpoints in the worker (all when `ids` is omitted). */
  async dropHeapCheckpoints(ids?: string[]): Promise<void> {
    if (!this.worker || !this.heapCheckpointsSupported) return
    await this.postMessageWithResponse(
      { cmd: 'dropheapcheckpoints', ids },
      'cmd:dropheapcheckpoints',
    )
  }

  private async runCompile(command: Record<string, unknown>): Promise<CompileResult> {
    this.checkReady()
    const durablePreambleKey = this.preambleCache ? await this.restorePersistentPreamble() : null
    this.status = 'compiling'
    const start = performance.now()
    this.resolver.begin()
    const data = await this.postMessageWithResponse(
      { ...command, ...(this.checkpointBudget ? { checkpointBudget: this.checkpointBudget } : {}) },
      'cmd:compile',
    )
    const resolver = this.resolver.finish()
    this.completionObservation = Array.isArray(data.completionObservations)
      ? parseEngineCompletionObservation(data.completionObservations)
      : null

    this.status = 'ready'
    const compileTime = performance.now() - start
    const log = data.log || ''
    // pdfTeX status 0 is success, 1 is warnings/non-fatal errors.
    // Both can produce valid PDF output.
    const noOutput = hasFatalNoOutput(log)
    const success = !noOutput && data.result === 'ok' && (data.status === 0 || data.status === 1)
    // Only wrap real PDF bytes: `data.result === 'ok'` without a `pdf` field (a compile that
    // produced no pages) must map to null, not `new Uint8Array(undefined)` (a 0-byte buffer
    // that downstream `if (result.pdf)` checks would treat as a renderable PDF).
    const pdf = compileArtifact(data.pdf, noOutput)
    // A successful compile may produce no .synctex file (synctex off / no output);
    // the worker then omits the field, so map it to null rather than an empty array.
    const synctex = compileArtifact(data.synctex, noOutput)
    const format = success && data.format ? new Uint8Array(data.format) : undefined
    const errors = parseTexErrors(log)
    const preambleSnapshot = !!data.preambleSnapshot
    const preambleRebuilt = !!data.preambleRebuilt

    const result: CompileResult = {
      success,
      pdf,
      log,
      errors,
      compileTime,
      synctex,
      format,
      preambleSnapshot,
      preambleRebuilt,
    }
    const phaseTimings = this.validPhaseTimings(data.phaseTimings)
    if (phaseTimings) result.phaseTimings = phaseTimings
    applyHeapCheckpoints(result, data)
    applyEngineCommandObservation(result, data)
    applyRecorderObservation(result, data)
    if (data.semanticTrace) {
      result.semanticTrace = data.semanticTrace
    }
    const glyphGaps = parseGlyphGaps(log)
    if (glyphGaps.length > 0) {
      enrichGlyphSuggestions(glyphGaps)
      result.glyphCoverage = { gaps: glyphGaps }
    }
    // Source-based dependency enrichment: with a cached preamble snapshot, packages
    // load during the format build, so their `(...)` opens are absent from this
    // compile's log — the source's `\usepackage` declarations recover them.
    result.telemetry = {
      diagnostics: buildDiagnostics(log, glyphGaps),
      ...resolverTelemetry(resolver),
      dependencies: buildDependencyGraph(log, {
        inputFiles: result.inputFiles,
        source: this.sources.get(this.mainFileName),
      }),
    }

    // Built-in persistent cache: after a successful compile that fetched new
    // files, durably persist the worker's cache (non-blocking, best-effort).
    if (success) this.maybePersistCache()
    if (
      success &&
      preambleRebuilt &&
      durablePreambleKey &&
      data.preambleFormat &&
      data.preambleHash &&
      data.preambleInputFiles
    ) {
      this.persistPreambleSnapshot(
        durablePreambleKey,
        data.preambleFormat,
        data.preambleHash,
        data.preambleInputFiles,
      )
    }

    return result
  }

  private validPhaseTimings(value: unknown): CompileResult['phaseTimings'] | null {
    if (!value || typeof value !== 'object') return null
    const candidate = value as Record<string, unknown>
    const read = (field: string): number | null => {
      const number = candidate[field]
      return typeof number === 'number' && Number.isFinite(number) && number >= 0 ? number : null
    }
    const workerTotalMs = read('workerTotalMs')
    const heapRestoreMs = read('heapRestoreMs')
    const heapSnapshotMs = read('heapSnapshotMs')
    const heapSnapshotBytes = read('heapSnapshotBytes')
    const heapSizeBytes = read('heapSizeBytes')
    const preambleBuildMs = read('preambleBuildMs')
    const formatInstallMs = read('formatInstallMs')
    const preambleExportMs = read('preambleExportMs')
    const postProcessMs = read('postProcessMs')
    const texRunMs = read('texRunMs')
    if (
      workerTotalMs === null ||
      heapRestoreMs === null ||
      heapSnapshotMs === null ||
      heapSnapshotBytes === null ||
      heapSizeBytes === null ||
      preambleBuildMs === null ||
      formatInstallMs === null ||
      preambleExportMs === null ||
      postProcessMs === null ||
      texRunMs === null
    ) {
      return null
    }
    return {
      workerTotalMs,
      heapRestoreMs,
      heapSnapshotMs,
      heapSnapshotBytes,
      heapSizeBytes,
      preambleBuildMs,
      formatInstallMs,
      preambleExportMs,
      postProcessMs,
      texRunMs,
      ...(candidate.checkpointResume === true ? { checkpointResume: true } : {}),
    }
  }

  private async currentPreambleProof(): Promise<{ key: string; source: string } | null> {
    if (!this.preambleCache || !this.engineBuildId || !this.preambleMirrorRevision) return null
    const source = this.sources.get(this.mainFileName)
    if (!source) return null
    const split = extractPreamble(source)
    if (!split) return null
    const key = await durablePreambleKey(
      {
        engineBuildId: this.engineBuildId,
        mirrorRevision: this.preambleMirrorRevision,
        texliveUrl: this.effectiveTexliveUrl,
        texliveYear: this.version,
        ...(this.formatCacheIdentity === undefined ? {} : { formatUrl: this.formatCacheIdentity }),
      },
      split.preamble,
    )
    return { key, source: split.preamble }
  }

  private async restorePersistentPreamble(): Promise<string | null> {
    if (!this.preambleSnapshotEnabled || !this.preambleCache) return null
    const proof = await this.currentPreambleProof()
    if (!proof) return null
    const { key, source } = proof
    if (key === this.loadedPreambleKey || key === this.attemptedPreambleKey) return key
    this.attemptedPreambleKey = key
    const snapshot = await this.preambleCache.load(key).catch(() => null)
    if (!snapshot || !(await this.dependenciesMatch(snapshot.projectDependencies))) return key
    const format = snapshot.format.slice(0)
    const response = await this.postMessageWithResponse(
      {
        cmd: 'loadpreamblesnapshot',
        format,
        hash: snapshot.workerHash,
        source,
        inputFiles: snapshot.inputFiles,
      },
      'cmd:loadpreamblesnapshot',
      [format],
    )
    if (response.result === 'ok') {
      this.loadedPreambleKey = key
      this.activePreambleDependencies = new Set(
        snapshot.projectDependencies.map((dependency) => dependency.path),
      )
    }
    return key
  }

  private async dependenciesMatch(
    dependencies: ReadonlyArray<{ path: string; sha256: string }>,
  ): Promise<boolean> {
    const actual = await Promise.all(
      dependencies.map(async (dependency) => {
        const content = this.projectFiles.get(dependency.path)
        return content === undefined ? null : preambleSha256(content)
      }),
    )
    return actual.every((digest, index) => digest === dependencies[index]!.sha256)
  }

  private persistPreambleSnapshot(
    key: string,
    format: ArrayBuffer,
    workerHash: string,
    inputFiles: string[],
  ): void {
    const cache = this.preambleCache
    if (!cache) return
    const paths = [
      ...new Set(
        inputFiles
          .map(normalizeProjectDependencyPath)
          .filter((path): path is string => !!path && this.projectFiles.has(path)),
      ),
    ].sort()
    this.activePreambleDependencies = new Set(paths)
    const task = cache
      .saveFrom(async () => ({
        key,
        workerHash,
        format,
        inputFiles,
        projectDependencies: await Promise.all(
          paths.map(async (path) => ({
            path,
            sha256: await preambleSha256(this.projectFiles.get(path)!),
          })),
        ),
      }))
      .then(() => {
        this.loadedPreambleKey = key
        this.attemptedPreambleKey = key
      })
      .catch(() => {})
    const tracked = task.finally(() => {
      if (this.preamblePersistInFlight === tracked) this.preamblePersistInFlight = null
    })
    this.preamblePersistInFlight = tracked
  }

  getCompletionObservation(): EngineCompletionObservation | null {
    return this.completionObservation ? structuredClone(this.completionObservation) : null
  }

  /**
   * Build a mid-document checkpoint (#55): run `headText + \dump` in INITEX to capture
   * the engine state at a page boundary as a bootable format, plus the head PDF (pages
   * up to the boundary). `headText` MUST end at an existing page break (\clearpage etc.)
   * and a full compile must have run first (seeds the labels via main.aux).
   */
  async buildCheckpoint(
    headText: string,
  ): Promise<{ fmt: Uint8Array; headPdf: Uint8Array | null }> {
    this.checkInitialized()
    const data = await this.postMessageWithResponse(
      { cmd: 'buildcheckpoint', headText },
      'cmd:buildcheckpoint',
    )
    if (data.result !== 'ok' || !data.fmt) {
      const tail = (data.log || '').split('\n').slice(-3).join(' ')
      throw new Error(`buildCheckpoint failed (status ${data.status}): ${tail}`)
    }
    return {
      fmt: new Uint8Array(data.fmt),
      headPdf: data.headPdf ? new Uint8Array(data.headPdf) : null,
    }
  }

  /**
   * Boot a checkpoint format and typeset only the tail (#55). Returns the tail PDF
   * (the host splices it after the checkpoint's head PDF). The `fmt` buffer is copied
   * before transfer so the caller can reuse it across many edits.
   */
  async compileFromCheckpoint(
    fmt: Uint8Array,
    tailText: string,
  ): Promise<{ pdf: Uint8Array | null; synctex: Uint8Array | null; status: number; log: string }> {
    this.checkInitialized()
    const fmtCopy = fmt.slice().buffer
    const data = await this.postMessageWithResponse(
      { cmd: 'compilefromcheckpoint', fmt: fmtCopy, tailText },
      'cmd:compilefromcheckpoint',
      [fmtCopy],
    )
    return {
      pdf: data.pdf ? new Uint8Array(data.pdf) : null,
      synctex: data.synctex ? new Uint8Array(data.synctex) : null,
      status: data.status ?? -1,
      log: data.log || '',
    }
  }

  async readFile(path: string): Promise<string | null> {
    this.checkInitialized()

    const data = await this.postMessageWithResponse({ cmd: 'readfile', url: path }, 'cmd:readfile')

    return data.result === 'ok' ? (data.data ?? null) : null
  }

  isReady(): boolean {
    return this.status === 'ready'
  }

  /** Guard for compile() — must be 'ready' (not already compiling) */
  private checkReady(): void {
    if (this.status !== 'ready') {
      throw new Error(`Engine not ready (status: ${this.status})`)
    }
  }

  /** Guard for writeFile/mkdir/setMainFile — worker must exist (ready or compiling) */
  private checkInitialized(): void {
    if (!this.worker || this.status === 'unloaded' || this.status === 'loading') {
      throw new Error(`Engine not initialized (status: ${this.status})`)
    }
  }
}

/** Cancel the caller's wait without killing the canonical worker. Its ordered
 * export response still drains normally, preserving subsequent RPC replies. */
async function abortablePreviewSetup<T>(operation: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return operation
  signal.throwIfAborted()
  let abort!: () => void
  const cancelled = new Promise<never>((_, reject) => {
    abort = () => reject(signal.reason)
    signal.addEventListener('abort', abort, { once: true })
  })
  try {
    return await Promise.race([operation, cancelled])
  } finally {
    signal.removeEventListener('abort', abort)
  }
}

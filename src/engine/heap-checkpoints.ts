/**
 * Arbitrary-line incremental compilation via heap checkpoints (#81).
 *
 * On the Asyncify engine build a compile can be suspended before TeX reads a given line
 * of the main file and its entire state kept as a **checkpoint**: a sparse copy of wasm
 * memory plus the worker's file state. A later edit that leaves everything before that
 * line unchanged resumes from the checkpoint and only the rest of the document is typeset —
 * a complete PDF and SyncTeX come out of the same run, nothing is spliced. Unlike the
 * page-break checkpoints of #55, a checkpoint can sit at any line and is reusable across
 * edits (restore is a memory copy), so consecutive edits in the same region are all fast.
 *
 * This class decides where to take checkpoints and which one an edit may resume from:
 *
 * - **Placement**: every full compile arms a checkpoint at the paragraph start before the
 *   region the last edit touched (edits cluster), and a host can arm one at the cursor while
 *   idle ({@link prepareAt}). Each costs one sparse memory copy (tens of ms, tens of MB).
 * - **Validity**: the bytes of the main file before the checkpoint line must be identical,
 *   and so must every project file TeX had opened by then (from the run's recorder).
 * - **Exactness**: a resumed run reads cross-references from the `.aux` the checkpointed run
 *   loaded, so an edit that touches labels/numbering is reported `final: false` and the host
 *   follows up with a full compile, exactly as for #55.
 */

import type { CompileResult, HeapCheckpointArm, HeapCheckpointRecord } from '../types'
import { capturedPrefix, firstDifference, includePositions } from './checkpoint-boundaries'
import { normalizeProjectDependencyPath } from './dependency-manifest'
import { editTouchesLabels, projectTouchesLabels } from './incremental'
import { documentStart, extractPreamble } from './preamble-utils'
import { snapshotWithMain } from './project-text'

/** Project text files (path → content), including the main file. */
export type SourceSet = Map<string, string>

export interface HeapCheckpointEngine {
  readonly supportsHeapCheckpoints: boolean
  readonly supportsLineCheckpoints?: boolean
  readonly supportsSharedCheckpoints?: boolean
  readonly supportsFileCheckpoints?: boolean
  readonly supportsResumeRecorder?: boolean
  setCheckpointBudget?(maxCount: number, maxBytes: number): void
  compile(options?: {
    checkpoints?: Array<{ id: string; line: number; path?: string }>
  }): Promise<CompileResult>
  compileFromHeapCheckpoint(
    id: string,
    checkpoints?: Array<{ id: string; line: number; path?: string }>,
  ): Promise<CompileResult>
  dropHeapCheckpoints(ids?: string[]): Promise<void>
}

export interface HeapCheckpointOptions {
  mainFile?: string
  /** Checkpoints kept (LRU by use). Default 4. */
  maxCheckpoints?: number
  /** Total sparse-image bytes kept across checkpoints. Default 320 MiB. */
  maxBytes?: number
  /** Minimum effective head text, including earlier included files. Default 512. */
  minHeadBytes?: number
}

export type { HeapCheckpointArm } from '../types'

interface Checkpoint {
  path?: string
  id: string
  line: number
  /** Exact consumed prefix, ending at the start of `line`. Strings are immutable. */
  prefix: string
  /** Exact contents of project text files TeX had opened when it was taken. */
  inputs: ReadonlyMap<string, string | undefined>
  /** Raw recorder reads; absent evidence cannot admit resource-sensitive resumes. */
  inputPaths: readonly string[] | null
  // The checkpoint target is excluded from inputs because only its prefix is frozen.
  readTarget: boolean
  ambiguousParent: boolean
  inputsComplete: boolean
  bytes: number
  lastUsed: number
}

export interface HeapResumeResult {
  result: CompileResult
  /** False when the edit touched labels/numbering and a full reconcile pass should follow. */
  final: boolean
  checkpointId: string
}

function matchesPrefix(text: string, prefix: string): boolean {
  return text.slice(0, prefix.length) === prefix
}

/** 0-based offset of the start of 1-based `line` in `text`, or -1 when past the end. */
export function lineStartOffset(text: string, line: number): number {
  if (line <= 1) return 0
  return scanLineStart(text, line)
}

interface CaptureBatch {
  previous?: Checkpoint
  line: number
  start: number
}

// A cursor belongs to one source in one capture batch. Never advance it on a miss.
function scanLineStart(text: string, line: number, cursor?: CaptureBatch): number {
  const from = cursor && cursor.line <= line ? cursor : undefined
  let at = (from?.start ?? 0) - 1
  for (let n = from?.line ?? 1; n < line; n++) {
    at = text.indexOf('\n', at + 1)
    if (at < 0) return -1
  }
  if (cursor) {
    cursor.line = line
    cursor.start = at + 1
  }
  return at + 1
}

/** 1-based line containing 0-based `offset`. */
export function lineOfOffset(text: string, offset: number): number {
  let line = 1
  const end = Math.min(offset, text.length)
  for (let i = text.indexOf('\n'); i >= 0 && i < end; i = text.indexOf('\n', i + 1)) line++
  return line
}

/**
 * The line to checkpoint for an edit at `offset`: the start of the paragraph before the
 * one containing the edit (a blank-line boundary), so that further edits in the same
 * paragraph — and typing just above it — still resume from it. Without a blank-line
 * boundary, use the previous source line. Never inside the preamble.
 */
export function checkpointLineForEdit(
  source: string,
  offset: number,
  minHeadBytes = 512,
  lineFallback = false,
): number | null {
  return checkpointForOffset(
    source,
    offset,
    minHeadBytes,
    lineFallback,
    firstBodyLineOffset(source),
  )
}

function checkpointForOffset(
  source: string,
  offset: number,
  minHeadBytes: number,
  lineFallback: boolean,
  earliest: number | null,
): number | null {
  if (earliest === null) return null
  if (offset < earliest + minHeadBytes) return null
  const currentLineStart = source.lastIndexOf('\n', Math.min(offset, source.length) - 1) + 1
  // A chapter list often has no blank lines. Paragraph slack there would put
  // every chapter's checkpoint before the entire list. Capable workers can
  // suspend before reading the actual standalone input command instead.
  if (lineFallback && standaloneInputLine(source, currentLineStart))
    return lineOfOffset(source, currentLineStart)
  const fallback = lineFallback
    ? Math.max(earliest, source.lastIndexOf('\n', currentLineStart - 2) + 1)
    : minHeadBytes === 0
      ? earliest
      : -1
  const candidate = previousParagraphStart(source, offset, earliest) ?? fallback
  if (candidate < earliest + minHeadBytes) return null
  return lineOfOffset(source, candidate)
}

/** The parsed preamble already excludes commented document markers. */
function firstBodyLineOffset(source: string): number | null {
  const start = documentStart(source)
  const newline = start >= 0 ? source.indexOf('\n', start) : -1
  return newline < 0 ? null : newline + 1
}

// A second edit to a chapter invalidates all later captures. Reserve the
// cursor and body start, then cover the book with at most three more lines.
function spreadChapterOffsets(focus: number, firstBody: number, chapters: number[]): number[] {
  const offsets = [focus, firstBody]
  const stride = Math.ceil(chapters.length / 4)
  for (let i = stride; i < chapters.length; i += stride) offsets.push(chapters[i]!)
  return offsets
}

function standaloneInputLine(source: string, start: number): boolean {
  const end = source.indexOf('\n', start)
  const line = source.slice(start, end < 0 ? undefined : end)
  return /^\s*\\(?:include|input|subfile)\s*\{[^}\n]+\}\s*(?:%[^\n]*)?$/.test(line)
}

/** Prefer one paragraph of slack; compact sources may have no blank separator. */
function previousParagraphStart(source: string, offset: number, earliest: number): number | null {
  let at = Math.min(offset, source.length)
  let boundaries = 0
  let candidate: number | null = null
  while (at > earliest) {
    const nl = source.lastIndexOf('\n', at - 1)
    if (nl < earliest) break
    const prevNl = source.lastIndexOf('\n', nl - 1)
    if (source.slice(prevNl + 1, nl).trim() === '') {
      candidate = nl + 1
      if (++boundaries >= 2) break
    }
    at = nl
  }
  return candidate
}

/**
 * Bookkeeping for heap checkpoints of one document on one engine. The headless compiler
 * owns the engine and calls in at three points: when it is about to run a full compile
 * ({@link armsForFullCompile}), when a full compile finished ({@link noteFull}), and when an
 * edit arrives ({@link tryResume}).
 */
export class HeapCheckpointCompiler {
  private readonly engine: HeapCheckpointEngine
  private readonly mainFile: string
  private readonly maxCheckpoints: number
  private readonly maxBytes: number
  private readonly minHeadBytes: number
  private readonly checkpoints = new Map<string, Checkpoint>()
  /** Sources at the last full compile (the diff baseline for edits and placement). */
  private last: ReadonlyMap<string, string> | null = null
  private lastMain: string | null = null
  private recentChapters: number[] = []
  private seq = 0
  private tick = 0
  /** Invalidate in-flight resume results without reusing an earlier generation. */
  private generation = 0

  constructor(engine: HeapCheckpointEngine, options: HeapCheckpointOptions = {}) {
    this.engine = engine
    this.mainFile = options.mainFile ?? 'main.tex'
    this.maxCheckpoints = options.maxCheckpoints ?? 4
    this.maxBytes = options.maxBytes ?? 320 * 1024 * 1024
    this.minHeadBytes = options.minHeadBytes ?? 512
    engine.setCheckpointBudget?.(this.maxCheckpoints, this.maxBytes)
  }

  get enabled(): boolean {
    return this.engine.supportsHeapCheckpoints
  }

  /** Whether a resume's recorder lists every input it read. */
  get resumeRecordsInputs(): boolean {
    return this.engine.supportsResumeRecorder === true
  }

  /** Ids and bytes of the checkpoints currently held (for telemetry and tests). */
  get held(): Array<{ id: string; line: number; bytes: number }> {
    return [...this.checkpoints.values()].map((c) => ({ id: c.id, line: c.line, bytes: c.bytes }))
  }

  /** Copy proof and diff baselines; the engine's fork owns the copied heap. */
  cloneForEngine(
    engine: HeapCheckpointEngine,
    onlyIds?: readonly (string | undefined)[],
  ): HeapCheckpointCompiler {
    const copy = new HeapCheckpointCompiler(engine, {
      mainFile: this.mainFile,
      maxCheckpoints: this.maxCheckpoints,
      maxBytes: this.maxBytes,
      minHeadBytes: this.minHeadBytes,
    })
    // Published snapshots are replaced as a whole. Only the descriptor
    // (including lastUsed) and checkpoint membership change in a fork.
    copy.last = this.last
    copy.lastMain = this.lastMain
    copy.recentChapters = [...this.recentChapters]
    copy.seq = this.seq
    copy.tick = this.tick
    for (const [id, checkpoint] of this.checkpoints) {
      if (onlyIds && !onlyIds.includes(id)) continue
      copy.checkpoints.set(id, { ...checkpoint })
    }
    return copy
  }

  /** A preview must not advance the full-result baseline or arm new checkpoints. */
  previewCheckpoint(source: string, files: SourceSet): string | undefined {
    if (!this.enabled || this.lastMain === null) return undefined
    return this.findValid(source, files, firstDifference(this.lastMain, source))?.id
  }

  /** Forget a checkpoint the worker could not serve; the next full compile arms anew. */
  forget(id: string): void {
    if (this.checkpoints.delete(id)) this.generation++
  }

  /** Select a prepared region before an edit, before its bytes are written. */
  previewCheckpointForEdit(
    source: string,
    files: SourceSet,
    path: string,
    offset: number,
  ): string | undefined {
    const content = files.get(path)
    if (
      !this.enabled ||
      this.lastMain === null ||
      content === undefined ||
      !Number.isSafeInteger(offset) ||
      offset < 0 ||
      offset > content.length
    )
      return undefined
    if (path === this.mainFile)
      return this.findValid(source, files, offset, undefined, undefined, true)?.id
    let local: Checkpoint | undefined
    for (const cp of this.checkpoints.values()) {
      if (cp.path !== path || cp.prefix.length > offset) continue
      if (local && cp.prefix.length <= local.prefix.length) continue
      if (this.covers(cp, source, files, source.length)) local = cp
    }
    if (local) return local.id
    const checkpoint = this.findValid(
      source,
      files,
      source.length,
      undefined,
      (cp) => !!cp.inputPaths && !this.readPath(cp, path),
    )
    return checkpoint?.inputsComplete ? checkpoint.id : undefined
  }

  reset(): void {
    this.generation++
    this.checkpoints.clear()
    this.recentChapters = []
    this.last = null
    this.lastMain = null
    this.engine.dropHeapCheckpoints().catch(() => {})
  }

  private readPath(cp: Checkpoint, path: string): boolean {
    return path === (cp.path ?? this.mainFile) ? cp.readTarget : cp.inputs.has(path)
  }

  /** Keep a secondary-source edit only when the checkpoint proves it had not
   * read that file, including through a precompiled preamble. Older workers
   * lack this proof and retain their conservative reset behavior. */
  invalidateFile(path: string, content?: string | Uint8Array): void {
    this.generation++
    if (projectPath(path) !== path) {
      this.reset()
      return
    }
    const drop: string[] = []
    for (const [id, checkpoint] of this.checkpoints) {
      if (
        checkpoint.path === path &&
        typeof content === 'string' &&
        matchesPrefix(content, checkpoint.prefix)
      )
        continue
      if (
        !checkpoint.inputsComplete ||
        !this.readPath(checkpoint, this.mainFile) ||
        checkpoint.ambiguousParent ||
        this.readPath(checkpoint, path)
      ) {
        this.checkpoints.delete(id)
        drop.push(id)
      }
    }
    if (drop.length) this.engine.dropHeapCheckpoints(drop).catch(() => {})
  }

  /**
   * Checkpoints to arm on the full compile about to run for `source`: the paragraph before
   * the region the last edit touched (or, with no baseline, before the end of the document),
   * unless a held checkpoint already covers it. `extraOffset` lets a host add the cursor location.
   */
  armsForFullCompile(
    source: string,
    files: SourceSet,
    extraOffset?: number,
    hint?: { path: string; offset: number },
  ): HeapCheckpointArm[] {
    if (!this.enabled || this.maxCheckpoints < 1) return []
    const earliest = firstBodyLineOffset(source)
    const offsets = this.fullCompileOffsets(source, files, earliest, extraOffset, hint?.path)
    const arms: HeapCheckpointArm[] = []
    const local = this.armForSecondarySource(source, files, hint)
    if (local) arms.push(local)
    const seenLines = new Set<number>()
    for (const offset of offsets) {
      if (arms.length >= Math.min(this.maxCheckpoints, 64)) break
      const line = checkpointForOffset(
        source,
        offset,
        this.engine.supportsLineCheckpoints
          ? this.effectiveHeadFloor(source, files, offset)
          : this.minHeadBytes,
        !!this.engine.supportsLineCheckpoints,
        earliest,
      )
      if (line === null || seenLines.has(line)) continue
      seenLines.add(line)
      // An exact main-file prefix at this line already establishes its start.
      if (this.findValid(source, files, source.length, line)) continue
      arms.push({ id: `hc${++this.seq}`, line })
    }
    return arms
  }

  private armForSecondarySource(
    source: string,
    files: SourceSet,
    hint?: { path: string; offset: number },
  ): HeapCheckpointArm | null {
    if (
      this.engine.supportsFileCheckpoints &&
      hint &&
      hint.path !== this.mainFile &&
      projectPath(hint.path) === hint.path &&
      hint.path.endsWith('.tex')
    ) {
      const text = files.get(hint.path)
      if (
        text !== undefined &&
        Number.isSafeInteger(hint.offset) &&
        hint.offset > 0 &&
        hint.offset <= text.length
      ) {
        const at =
          previousParagraphStart(text, hint.offset, 0) ??
          Math.max(0, text.lastIndexOf('\n', text.lastIndexOf('\n', hint.offset - 1) - 1) + 1)
        const line = lineOfOffset(text, at)
        const held = [...this.checkpoints.values()].some(
          (cp) =>
            cp.path === hint.path &&
            cp.line === line &&
            this.covers(cp, source, files, source.length),
        )
        if (!held && at > 0) return { id: `hc${++this.seq}`, path: hint.path, line }
      }
    }
    return null
  }

  private fullCompileOffsets(
    source: string,
    files: SourceSet,
    earliest: number | null,
    extraOffset?: number,
    focusedPath?: string,
  ): number[] {
    const offsets: number[] = []
    if (extraOffset !== undefined) {
      offsets.push(extraOffset)
    } else if (this.lastMain != null) {
      if (this.lastMain !== source) offsets.push(firstDifference(this.lastMain, source))
    } else {
      offsets.push(source.length)
    }
    if (!this.engine.supportsSharedCheckpoints || this.maxCheckpoints <= 1) return offsets
    const positions = includePositions(source)
    const chapters = [...positions.values()].filter((offset) =>
      standaloneInputLine(source, source.lastIndexOf('\n', offset - 1) + 1),
    )
    // Keep a proven state before early edits too, including the first body
    // paragraph. It shares the existing allowance and survives rerun planning.
    const firstBody = this.minHeadBytes === 0 ? earliest : null
    if (firstBody !== null && this.engine.supportsLineCheckpoints && chapters.length > 4) {
      const focus = this.focusedChapter(positions, files, offsets[0], focusedPath)
      if (focus !== undefined && focus >= firstBody && chapters.includes(focus)) {
        return this.chapterPlan(focus, firstBody, chapters)
      }
    }
    const target = offsets[0] ?? source.length
    if (firstBody !== null) offsets.push(firstBody)
    chapters.sort((a, b) => Math.abs(a - target) - Math.abs(b - target))
    return offsets.concat(chapters)
  }

  private chapterPlan(focus: number, firstBody: number, chapters: number[]): number[] {
    // Editing an earlier chapter retires the later checkpoint. Rebuild it
    // for a return trip. These offsets are placement hints only, never IDs.
    if (this.recentChapters[0] !== focus) {
      this.recentChapters = [focus, ...this.recentChapters.slice(0, 1)]
    }
    const offsets = spreadChapterOffsets(focus, firstBody, chapters)
    const previous = this.recentChapters[1]
    if (previous !== undefined && previous > focus && chapters.includes(previous)) {
      offsets.push(previous)
    }
    return offsets
  }

  private focusedChapter(
    positions: Map<string, number>,
    files: SourceSet,
    offset?: number,
    path?: string,
  ): number | undefined {
    if (path !== undefined) {
      if (offset === undefined || path === this.mainFile || !files.has(path)) return undefined
      return positions.get(path.replace(/\.tex$/, ''))
    }
    // Without a cursor, infer a focus only for an unchanged main file and
    // one changed chapter. Placement never authorizes a checkpoint restore.
    if (offset !== undefined || !this.last) return undefined
    let changed: number | undefined
    for (const [name, position] of positions) {
      const key = `${name}.tex`
      if (files.get(key) === this.last.get(key)) continue
      if (changed !== undefined || !files.has(key)) return undefined
      changed = position
    }
    return changed
  }

  private effectiveHeadFloor(source: string, files: SourceSet, offset: number): number {
    if (this.minHeadBytes === 0) return 0
    let remaining = this.minHeadBytes
    const directory = this.mainFile.slice(0, this.mainFile.lastIndexOf('/') + 1)
    for (const name of includePositions(source.slice(0, offset)).keys()) {
      const path = normalizeProjectDependencyPath(`${directory}${name}.tex`)
      const text = files.get(`${name}.tex`) ?? (path ? files.get(path) : undefined)
      remaining -= text?.length ?? 0
      if (remaining <= 0) return 0
    }
    return remaining
  }

  /** Record a finished full compile (or resume) and the checkpoints it took. */
  noteFull(source: string, files: SourceSet, result: CompileResult): void {
    this.generation++
    this.last = snapshotWithMain(files, this.mainFile, source)
    this.lastMain = source
    const retained = this.engine.supportsSharedCheckpoints
      ? result.heapCheckpointRetention
      : undefined
    const shared =
      retained && retained.ids.length <= this.maxCheckpoints && retained.bytes <= this.maxBytes
        ? new Set(retained.ids)
        : null
    if (shared) {
      for (const id of this.checkpoints.keys()) if (!shared.has(id)) this.checkpoints.delete(id)
    }
    const cursor = { line: 1, start: 0 }
    for (const record of result.heapCheckpoints ?? []) {
      if (!shared || shared.has(record.id)) this.remember(source, files, record, cursor)
    }
    if (!shared) void this.enforceBudget()
  }

  /**
   * Resume from a checkpoint valid for `source` (bytes before its line unchanged, its inputs
   * unchanged), taking new checkpoints for the edited region on the way. Null when no
   * checkpoint applies, when there is no baseline yet, or when the preamble changed.
   */
  async tryResume(
    source: string,
    files: SourceSet,
    acceptInputs?: (paths: readonly string[]) => boolean,
    extraOffset?: number,
    hint?: { path: string; offset: number },
  ): Promise<HeapResumeResult | null> {
    if (!this.enabled || this.lastMain == null) return null
    if (extractPreamble(this.lastMain)?.preamble !== extractPreamble(source)?.preamble) return null
    const diff = firstDifference(this.lastMain, source)
    const checkpoint = this.findValid(
      source,
      files,
      diff,
      undefined,
      acceptInputs ? (cp) => !!cp.inputPaths && acceptInputs([...cp.inputPaths]) : undefined,
    )
    if (!checkpoint) return null
    // A provisional pass still refreshes auxiliary state, but the following
    // reconciliation must capture checkpoints against the updated inputs.
    const final = !this.changeTouchesLabels(source, files)
    checkpoint.lastUsed = ++this.tick
    const arms = final ? this.armsForFullCompile(source, files, extraOffset, hint) : []
    const generation = this.generation
    const result = await this.engine.compileFromHeapCheckpoint(checkpoint.id, arms)
    if (generation !== this.generation) return null
    if (!result.pdf) {
      // The worker could not resume (crashed state, evicted): forget it, let the caller go full.
      this.checkpoints.delete(checkpoint.id)
      return null
    }
    this.noteFull(source, files, result)
    return { result, final, checkpointId: checkpoint.id }
  }

  /**
   * Latest held checkpoint whose line starts at or before `editOffset` and whose prefix and
   * inputs still match `source`/`files`. With `atLine`, only that line qualifies.
   */
  private findValid(
    source: string,
    files: SourceSet,
    editOffset: number,
    atLine?: number,
    accept?: (cp: Checkpoint) => boolean,
    mainOnly = false,
  ): Checkpoint | null {
    let best: Checkpoint | null = null
    const localChanged = (candidate: Checkpoint) =>
      !!candidate.path && files.get(candidate.path) !== this.last?.get(candidate.path)
    for (const cp of this.checkpoints.values()) {
      if (!checkpointLocationMatches(cp, atLine, mainOnly)) continue
      if (!this.covers(cp, source, files, editOffset)) continue
      if (accept && !accept(cp)) continue
      if (laterCheckpoint(cp, best, localChanged)) best = cp
    }
    return best
  }

  /** True when `cp` sits at or before `editOffset` and its prefix and inputs still match. */
  private covers(cp: Checkpoint, source: string, files: SourceSet, editOffset: number): boolean {
    const target = cp.path ? files.get(cp.path) : source
    if (target === undefined) return false
    if (!cp.path && cp.prefix.length > editOffset) return false
    // An exact prefix preserves its newlines too, so the captured line start
    // needs no rescan. Do not substitute a fingerprint for this proof.
    if (!matchesPrefix(target, cp.prefix)) return false
    if (cp.path && cp.inputs.get(this.mainFile) !== source) return false
    return this.inputsMatch(cp, files)
  }

  private inputsMatch(cp: Checkpoint, files: SourceSet): boolean {
    for (const [path, original] of cp.inputs) {
      const content = files.get(path)
      if (content !== original) return false
    }
    return true
  }

  private changeTouchesLabels(source: string, files: SourceSet): boolean {
    if (this.lastMain != null && editTouchesLabels(this.lastMain, source)) return true
    return !!this.last && projectTouchesLabels(this.last, files, this.mainFile)
  }

  private remember(
    source: string,
    files: SourceSet,
    record: HeapCheckpointRecord,
    cursor: CaptureBatch,
  ): void {
    const path = record.path
    if (!Number.isSafeInteger(record.line) || record.line < 1) return
    if (!validSecondaryRecord(record, this.mainFile)) return
    const target = path ? files.get(path) : source
    if (target === undefined) return
    const start = scanLineStart(target, record.line, path ? undefined : cursor)
    if (start < 0) return
    const prior = cursor.previous
    const reads =
      prior && prior.path === path && sameReads(prior.inputPaths, record.inputs)
        ? prior
        : indexReads(record.inputs, path ?? this.mainFile, files)
    const checkpoint: Checkpoint = {
      id: record.id,
      ...(path ? { path } : {}),
      line: record.line,
      prefix: capturedPrefix(target, start),
      inputs: reads.inputs,
      inputPaths: reads.inputPaths,
      readTarget: reads.readTarget,
      ambiguousParent: reads.ambiguousParent,
      inputsComplete: record.inputsComplete === true,
      bytes: record.bytes,
      lastUsed: ++this.tick,
    }
    this.checkpoints.set(record.id, checkpoint)
    cursor.previous = checkpoint
  }

  /** Drop least-recently-used checkpoints beyond the count/bytes budget. */
  private async enforceBudget(): Promise<void> {
    const drop: string[] = []
    const byUse = [...this.checkpoints.values()].sort((a, b) => b.lastUsed - a.lastUsed)
    let bytes = 0
    byUse.forEach((cp, i) => {
      bytes += cp.bytes
      if (i >= this.maxCheckpoints || bytes > this.maxBytes) drop.push(cp.id)
    })
    if (drop.length === 0) return
    for (const id of drop) this.checkpoints.delete(id)
    await this.engine.dropHeapCheckpoints(drop)
  }
}

/** Project-relative path of a recorder input (`/work/chapters/a.tex` → `chapters/a.tex`),
 *  or null for TeX Live / system files. */
export function projectPath(raw: string): string | null {
  const path = normalizeProjectDependencyPath(raw.trim())
  if (!path || path.startsWith('__') || path.startsWith('.')) return null
  return path
}

// Recorder order and duplicates are observable by resume filters. Reuse only
// within one noteFull call, where every record sees the same source files.
function sameReads(previous: readonly string[] | null, paths: readonly string[] | null): boolean {
  if (!previous || !paths || previous.length !== paths.length) return false
  for (let i = 0; i < paths.length; i++) if (previous[i] !== paths[i]) return false
  return true
}

function indexReads(paths: readonly string[] | null, target: string, files: SourceSet) {
  const inputs = new Map<string, string | undefined>()
  let readTarget = false
  let ambiguousParent = false
  for (const raw of paths ?? []) {
    const input = projectPath(raw)
    if (input === target) readTarget = true
    else if (input) inputs.set(input, files.get(input))
    else if (
      raw.includes('..') &&
      raw.replaceAll('\\', '/').split('/').includes('..') &&
      !normalizeProjectDependencyPath(raw.trim())
    )
      ambiguousParent = true
  }
  return { inputs, inputPaths: paths ? [...paths] : null, readTarget, ambiguousParent }
}

function laterCheckpoint(
  cp: Checkpoint,
  best: Checkpoint | null,
  changed: (cp: Checkpoint) => boolean,
): boolean {
  if (!best) return true
  if (changed(cp) !== changed(best)) return changed(cp)
  if (!!cp.path !== !!best.path) return !cp.path
  return cp.path === best.path && cp.line > best.line
}
function validSecondaryRecord(record: HeapCheckpointRecord, main: string): boolean {
  if (record.path === undefined) return true
  return (
    projectPath(record.path) === record.path &&
    record.path !== main &&
    record.prefixSafe === true &&
    record.inputsComplete === true
  )
}

function checkpointLocationMatches(
  cp: Checkpoint,
  line: number | undefined,
  mainOnly: boolean,
): boolean {
  if (mainOnly && cp.path) return false
  return line === undefined || (!cp.path && cp.line === line)
}

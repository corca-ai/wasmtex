import { describe, expect, it } from 'vitest'
import type { CompileResult, HeapCheckpointRecord } from '../types'
import { hashString } from './checkpoint-boundaries'
import {
  checkpointLineForEdit,
  HeapCheckpointCompiler,
  type HeapCheckpointEngine,
  lineOfOffset,
  lineStartOffset,
  projectPath,
} from './heap-checkpoints'

const PRE = '\\documentclass{article}\n\\begin{document}\n'
const para = (i: number) =>
  `Paragraph ${i} text that is long enough to matter for the head.\nSecond line of ${i}.\n`
const DOC = `${PRE}${Array.from({ length: 12 }, (_, i) => para(i + 1)).join('\n')}\\end{document}\n`

describe('line helpers', () => {
  it('maps lines and offsets both ways', () => {
    expect(lineStartOffset('a\nb\nc', 1)).toBe(0)
    expect(lineStartOffset('a\nb\nc', 3)).toBe(4)
    expect(lineStartOffset('a\nb', 5)).toBe(-1)
    expect(lineOfOffset('a\nb\nc', 4)).toBe(3)
    expect(lineOfOffset('a\nb\nc', 0)).toBe(1)
  })

  it('normalizes recorder paths to project paths', () => {
    expect(projectPath('/work/chapters/a.tex')).toBe('chapters/a.tex')
    expect(projectPath('./main.tex')).toBe('main.tex')
    expect(projectPath('/work/sub/../config.tex')).toBe('config.tex')
    expect(projectPath('./sub/../config.tex')).toBe('config.tex')
    expect(projectPath('../config.tex')).toBeNull()
    expect(projectPath('/work/sub/../.config.tex')).toBeNull()
    expect(projectPath('/tex/article.cls')).toBeNull()
    expect(projectPath('/work/__strace.tex')).toBeNull()
  })
})

describe('checkpointLineForEdit', () => {
  it('can retain document-start state for repeated first-paragraph previews', () => {
    expect(checkpointLineForEdit(DOC, PRE.length, 0)).toBe(3)
    expect(checkpointLineForEdit(DOC, PRE.length + 5, 0)).toBe(3)
    expect(checkpointLineForEdit(DOC, PRE.length - 1, 0)).toBeNull()
    expect(checkpointLineForEdit(DOC, PRE.length + 5)).toBeNull()
  })
  it('uses the actual document boundary after a commented example marker', () => {
    const source = `% Example: \\begin{document}\n${PRE}First paragraph.\n\nSecond paragraph.\n`
    const offset = source.indexOf('First paragraph.')
    expect(checkpointLineForEdit(source, offset, 0, true)).toBe(lineOfOffset(source, offset))
    expect(checkpointLineForEdit(source, source.indexOf('documentclass'), 0, true)).toBeNull()
  })

  it('picks the paragraph boundary before the edited paragraph', () => {
    const editAt = DOC.indexOf('Paragraph 8')
    const line = checkpointLineForEdit(DOC, editAt, 0)!
    const start = lineStartOffset(DOC, line)
    // One paragraph of slack: the checkpoint sits at the start of paragraph 7.
    expect(DOC.slice(start, start + 11)).toBe('Paragraph 7')
  })

  it('keeps unseparated source lines close to the edit with one line of slack', () => {
    const source = PRE + Array.from({ length: 40 }, (_, i) => `Line ${i}.`).join('\n')
    const offset = source.indexOf('Line 30.')
    expect(checkpointLineForEdit(source, offset, 0, true)).toBe(lineOfOffset(source, offset) - 1)
    expect(checkpointLineForEdit(source, offset + 4, 0, true)).toBe(
      lineOfOffset(source, offset) - 1,
    )
    expect(checkpointLineForEdit(source, source.indexOf('Line 1.'), 0, true)).toBe(3)
    expect(checkpointLineForEdit(source, offset, source.length)).toBeNull()
    expect(checkpointLineForEdit(source, offset, 0)).toBe(3)
  })

  it('refuses the preamble and a too-small head', () => {
    expect(checkpointLineForEdit(DOC, 5)).toBeNull()
    expect(checkpointLineForEdit(DOC, DOC.indexOf('Paragraph 2'), 10_000)).toBeNull()
    expect(checkpointLineForEdit('no document env', 3)).toBeNull()
  })

  it('places chapter-list checkpoints at the input line instead of the preceding paragraph', () => {
    for (const command of ['include', 'input', 'subfile']) {
      const source = DOC.replace(
        '\\end{document}',
        `\\${command}{chapter1}\n  \\${command}{chapter2} % next chapter\n\\end{document}`,
      )
      const offset = source.indexOf('{chapter2}')
      expect(checkpointLineForEdit(source, offset, 0, true)).toBe(lineOfOffset(source, offset))
      expect(checkpointLineForEdit(source, offset, 0, false)).toBeLessThan(
        lineOfOffset(source, offset),
      )
    }
  })
})

class FakeEngine implements HeapCheckpointEngine {
  supportsHeapCheckpoints = true
  supportsLineCheckpoints = true
  compiles: Array<{
    kind: 'full' | 'resume'
    id?: string
    arms: Array<{ id: string; line: number }>
  }> = []
  dropped: string[][] = []
  private bytes = 1000

  private result(arms: Array<{ id: string; line: number }>): CompileResult {
    return {
      success: true,
      pdf: new Uint8Array([1]),
      log: '',
      errors: [],
      compileTime: 1,
      synctex: null,
      heapCheckpoints: arms.map((a) => ({
        id: a.id,
        line: a.line,
        bytes: this.bytes,
        ms: 1,
        inputs: ['/work/main.tex', '/work/chapter.tex'],
      })),
    }
  }
  async compile(options?: { checkpoints?: Array<{ id: string; line: number }> }) {
    const arms = options?.checkpoints ?? []
    this.compiles.push({ kind: 'full', arms })
    return this.result(arms)
  }
  async compileFromHeapCheckpoint(id: string, checkpoints?: Array<{ id: string; line: number }>) {
    const arms = checkpoints ?? []
    this.compiles.push({ kind: 'resume', id, arms })
    return this.result(arms)
  }
  async dropHeapCheckpoints(ids?: string[]) {
    this.dropped.push(ids ?? ['*'])
  }
}

function checkpointResult(heapCheckpoints: HeapCheckpointRecord[]): CompileResult {
  return {
    success: true,
    pdf: new Uint8Array([1]),
    log: '',
    errors: [],
    compileTime: 1,
    synctex: null,
    heapCheckpoints,
  }
}

describe('exact checkpoint source evidence', () => {
  const main = `${PRE}\\input{chapter}\n\\end{document}\n`
  const chapter = 'Aa\n\nSecond paragraph.\n'
  function prepared() {
    const engine = new FakeEngine()
    const hc = new HeapCheckpointCompiler(engine, { minHeadBytes: 0 })
    const files = new Map([
      ['main.tex', main],
      ['chapter.tex', chapter],
      ['read.tex', 'Aa'],
    ])
    const result = checkpointResult([
      {
        id: 'inside',
        path: 'chapter.tex',
        line: 3,
        bytes: 100,
        ms: 0,
        inputs: ['/work/main.tex', '/work/chapter.tex', '/work/read.tex'],
        inputsComplete: true,
        prefixSafe: true,
      },
    ])
    hc.noteFull(main, files, result)
    return { hc, engine, files, result }
  }

  it('rejects colliding chapter prefixes, including invalidation before preview selection', () => {
    const { hc, files } = prepared()
    const changed = chapter.replace('Aa', 'BB')
    expect(hashString(chapter)).toBe(hashString(changed))
    files.set('chapter.tex', changed)
    expect(hc.previewCheckpoint(main, files)).toBeUndefined()
    hc.invalidateFile('chapter.tex', changed)
    expect(hc.held).toEqual([])
  })

  it('rejects colliding previously read inputs', async () => {
    const { hc, files } = prepared()
    expect(hashString('Aa')).toBe(hashString('BB'))
    files.set('read.tex', 'BB')
    expect(hc.previewCheckpoint(main, files)).toBeUndefined()
    expect(await hc.tryResume(main, files)).toBeNull()
  })

  it('matches exact line-and-prefix admission across generated UTF-16 edits', () => {
    let seed = 42
    const next = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      return seed
    }
    const units = ['A', 'B', '\n', '\r', '\ud800', '\udfff', '한', '\u0000']
    for (let iteration = 0; iteration < 300; iteration++) {
      const body = Array.from({ length: 30 }, () => units[(next() >>> 16) % units.length]).join('')
      const original = `${PRE}${body}\nTail\n`
      const line = 1 + (next() % lineOfOffset(original, original.length))
      const start = lineStartOffset(original, line)
      const engine = new FakeEngine()
      const hc = new HeapCheckpointCompiler(engine, { minHeadBytes: 0 })
      hc.noteFull(original, new Map(), {
        success: true,
        pdf: new Uint8Array([1]),
        log: '',
        errors: [],
        compileTime: 1,
        synctex: null,
        heapCheckpoints: [{ id: 'generated', line, bytes: 1, ms: 0, inputs: [] }],
      })
      const edit = next() % (original.length + 1)
      for (const changed of [
        original,
        original.slice(0, edit),
        `${original.slice(0, edit)}X${original.slice(edit + 1)}`,
        `${original}extra\n`,
      ]) {
        const newStart = lineStartOffset(changed, line)
        const expected =
          newStart === start && changed.slice(0, newStart) === original.slice(0, start)
        expect(
          hc.previewCheckpointForEdit(
            changed,
            new Map([['main.tex', changed]]),
            'main.tex',
            changed.length,
          ),
        ).toBe(expected ? 'generated' : undefined)
      }
    }
  })

  it('captures repeated and earlier lines after misses, across successive sources', () => {
    const hc = new HeapCheckpointCompiler(new FakeEngine(), { maxCheckpoints: 8 })
    for (const source of ['x\n\ny\n', 'longer\nsecond\nthird\n']) {
      const records = [3, 99, 2, 2, 4].map((line, i) => ({
        line,
        id: String(i),
        bytes: 1,
        ms: 0,
        inputs: [],
      }))
      hc.noteFull(source, new Map(), checkpointResult(records))
      expect(hc.held.map((c) => c.id)).toEqual(['0', '2', '3', '4'])
      for (const [line, expected] of [
        [2, '2'],
        [3, '0'],
        [4, '4'],
      ] as const) {
        const at = lineStartOffset(source, line)
        expect(hc.previewCheckpoint(`${source.slice(0, at)}!`, new Map())).toBe(expected)
      }
    }
  })

  it('preserves raw read order and refreshes equal recorder lists in later compiles', async () => {
    const hc = new HeapCheckpointCompiler(new FakeEngine())
    const files = new Map([['read.tex', 'old']])
    const lists = [
      ['main.tex', 'read.tex'],
      ['main.tex', 'read.tex'],
      ['read.tex', 'main.tex'],
    ]
    const result = checkpointResult(
      lists.map((inputs, i) => ({
        id: String(i),
        line: 2,
        bytes: 1,
        ms: 0,
        inputs,
      })),
    )
    for (const value of ['old', 'new']) {
      files.set('read.tex', value)
      hc.noteFull(main, files, result)
      const seen: string[][] = []
      await hc.tryResume(main, files, (paths) => {
        seen.push([...paths])
        return false
      })
      expect(seen).toEqual(lists)
      files.set('read.tex', 'changed')
      expect(hc.previewCheckpoint(main, files)).toBeUndefined()
    }
  })

  it('isolates recorder evidence from callback writes across forks', async () => {
    const { hc, files } = prepared()
    const child = hc.cloneForEngine(new FakeEngine())
    let seen: string[] = []
    await hc.tryResume(main, files, (paths) => {
      seen = [...paths]
      Reflect.set(paths, 0, 'changed')
      return false
    })
    expect(seen.length).toBeGreaterThan(0)
    for (const branch of [hc, child]) {
      const reads: string[][] = []
      await branch.tryResume(main, files, (paths) => {
        reads.push([...paths])
        return false
      })
      expect(reads).toEqual([seen])
    }
  })

  it('keeps cloned evidence independent when the parent drops a changed input', () => {
    const { hc, files } = prepared()
    const child = hc.cloneForEngine(new FakeEngine())
    hc.invalidateFile('read.tex', 'BB')
    expect(hc.held).toEqual([])
    expect(child.previewCheckpoint(main, files)).toBe('inside')
    files.set('read.tex', 'BB')
    expect(child.previewCheckpoint(main, files)).toBeUndefined()
  })

  it.each([
    'reset',
    'edit',
  ] as const)('does not resurrect proofs after %s during resume', async (change) => {
    const { hc, engine, files, result } = prepared()
    let finish!: (result: CompileResult) => void
    engine.compileFromHeapCheckpoint = () =>
      new Promise((resolve) => {
        finish = resolve
      })
    const pending = hc.tryResume(main, files)
    if (change === 'reset') hc.reset()
    else {
      files.set('read.tex', 'new input')
      hc.invalidateFile('read.tex', 'new input')
    }
    finish(result)
    expect(await pending).toBeNull()
    expect(hc.held).toEqual([])
    expect(hc.previewCheckpoint(main, files)).toBeUndefined()
  })
})

describe('HeapCheckpointCompiler', () => {
  const files = () => new Map([['chapter.tex', 'chapter']])

  it('counts preceding chapter bodies in a short main file without relaxing old-worker placement', () => {
    const source = `${PRE}\\include{chapters/a}\n\\include{chapters/b}\n\\end{document}`
    const sources = new Map([['chapters/a.tex', 'Earlier content.\n'.repeat(100)]])
    const engine = new FakeEngine()
    const hc = new HeapCheckpointCompiler(engine)
    const offset = source.indexOf('{chapters/b}')
    const arms = hc.armsForFullCompile(source, sources, offset)
    expect(arms).toHaveLength(1)
    expect(arms[0]?.line).toBe(lineOfOffset(source, offset))
    expect(hc.armsForFullCompile(source, new Map(), offset)).toEqual([])
    engine.supportsLineCheckpoints = false
    expect(hc.armsForFullCompile(source, sources, offset)).toEqual([])
  })

  for (const newline of ['\n', '\r\n']) {
    it(`keeps an earlier body state when preparing a later paragraph (${JSON.stringify(newline)})`, async () => {
      const source = DOC.replaceAll('\n', newline)
      const engine = Object.assign(new FakeEngine(), { supportsSharedCheckpoints: true })
      const hc = new HeapCheckpointCompiler(engine, { minHeadBytes: 0, maxCheckpoints: 2 })
      const input = files()
      const arms = hc.armsForFullCompile(source, input, source.indexOf('Paragraph 8'))
      hc.noteFull(source, input, await engine.compile({ checkpoints: arms }))
      const edited = source.replace('Paragraph 1 text', 'Revised first paragraph text')
      const checkpoint = hc.previewCheckpoint(edited, input)
      expect(checkpoint).toBeDefined()
      expect(arms.find((arm) => arm.id === checkpoint)?.line).toBe(3)
      expect(arms).toHaveLength(2)
      // Reference settling can retire every earlier image before another full pass.
      hc.reset()
      const rerun = hc.armsForFullCompile(source, input, source.indexOf('Paragraph 8'))
      hc.noteFull(source, input, await engine.compile({ checkpoints: rerun }))
      expect(hc.previewCheckpoint(edited, input)).toBeDefined()
      expect(hc.previewCheckpoint(source.replace('article', 'book'), input)).toBeUndefined()
    })
  }

  it('reserves the bounded fallback before filling the chapter checkpoint allowance', () => {
    const source = `${PRE}${Array.from({ length: 8 }, (_, i) => `\\input{chapter${i}}`).join('\n')}\n\\end{document}`
    const engine = Object.assign(new FakeEngine(), { supportsSharedCheckpoints: true })
    const hc = new HeapCheckpointCompiler(engine, { minHeadBytes: 0, maxCheckpoints: 2 })
    const offset = source.indexOf('{chapter7}')
    const arms = hc.armsForFullCompile(source, files(), offset)
    expect(arms.map((arm) => arm.line)).toEqual([lineOfOffset(source, offset), 3])
  })

  it('prepares the edited chapter and spread-out fallback lines in a large book', () => {
    const names = Array.from({ length: 24 }, (_, i) => `chapter${i}`)
    const source = PRE + names.map((name) => `\\input{${name}}`).join('\n')
    const engine = Object.assign(new FakeEngine(), { supportsSharedCheckpoints: true })
    const hc = new HeapCheckpointCompiler(engine, { minHeadBytes: 0, maxCheckpoints: 32 })
    const offset = source.indexOf('{chapter5}')
    const hint = { path: 'chapter5.tex', offset: 1 }
    const inputs = new Map([[hint.path, 'text']])
    const lines = hc.armsForFullCompile(source, inputs, offset, hint).map((arm) => arm.line)
    expect(lines[0]).toBe(8)
    expect(lines).toContain(3)
    expect(lines.length).toBeLessThanOrEqual(5)
    expect(lines.some((line) => line >= 21)).toBe(true)
    expect(hc.armsForFullCompile(source, inputs, offset)).toHaveLength(24)
  })

  it('prepares a return to the last distinct chapter after editing earlier text', () => {
    const names = Array.from({ length: 24 }, (_, i) => `part${i}.tex`)
    const source = PRE + names.map((name) => `\\input{${name}}`).join('\n')
    const engine = Object.assign(new FakeEngine(), { supportsSharedCheckpoints: true })
    const hc = new HeapCheckpointCompiler(engine, { minHeadBytes: 0, maxCheckpoints: 32 })
    const inputs = new Map(names.map((name) => [name, 'text']))
    const plan = (path: string) =>
      hc
        .armsForFullCompile(source, inputs, source.indexOf(path), { path, offset: 1 })
        .map((arm) => arm.line)
    plan('part23.tex')
    expect(plan('part5.tex')).toContain(26)
    expect(plan('part5.tex')).toContain(26)
    expect(plan('part3.tex')).not.toContain(26)
    expect(plan('part3.tex')).toContain(8)
    hc.reset()
    expect(plan('part3.tex')).not.toContain(8)
  })

  it('infers one changed input without guessing when multiple chapters change', () => {
    const names = Array.from({ length: 12 }, (_, i) => `part${i}.tex`)
    const source = PRE + names.map((name) => `\\input{${name}}`).join('\n')
    const engine = Object.assign(new FakeEngine(), { supportsSharedCheckpoints: true })
    const hc = new HeapCheckpointCompiler(engine, { minHeadBytes: 0, maxCheckpoints: 32 })
    const inputs = new Map(names.map((name) => [name, 'text']))
    hc.noteFull(source, inputs, checkpointResult([]))
    inputs.set('part4.tex', 'new')
    const arms = hc.armsForFullCompile(source, inputs)
    expect(arms[0]?.line).toBe(7)
    expect(arms.length).toBeLessThanOrEqual(5)
    inputs.set('part8.tex', 'changed')
    expect(hc.armsForFullCompile(source, inputs)).toHaveLength(12)
  })

  it('keeps the requested region alone when body-start retention is not allowed', () => {
    const engine = Object.assign(new FakeEngine(), { supportsSharedCheckpoints: true })
    for (const options of [
      { minHeadBytes: 0, maxCheckpoints: 1 },
      { minHeadBytes: 512, maxCheckpoints: 2 },
    ]) {
      const hc = new HeapCheckpointCompiler(engine, options)
      expect(hc.armsForFullCompile(DOC, files(), DOC.indexOf('Paragraph 10'))).toHaveLength(1)
    }
  })

  it('does not duplicate the body checkpoint when it is already the requested region', () => {
    const engine = Object.assign(new FakeEngine(), { supportsSharedCheckpoints: true })
    const hc = new HeapCheckpointCompiler(engine, { minHeadBytes: 0, maxCheckpoints: 2 })
    expect(hc.armsForFullCompile(DOC, files(), PRE.length)).toHaveLength(1)
  })

  it('prepares only the requested cursor region within a one-checkpoint budget', async () => {
    const engine = new FakeEngine()
    const hc = new HeapCheckpointCompiler(engine, { minHeadBytes: 0, maxCheckpoints: 1 })
    const offset = DOC.indexOf('Paragraph 3')
    const arms = hc.armsForFullCompile(DOC, files(), offset)
    expect(arms).toHaveLength(1)
    hc.noteFull(DOC, files(), await engine.compile({ checkpoints: arms }))
    expect(hc.armsForFullCompile(DOC, files(), offset)).toEqual([])
    expect(hc.previewCheckpoint(DOC.replace('Paragraph 3', 'Edited paragraph 3'), files())).toBe(
      arms[0]?.id,
    )
  })

  it('retains paragraph placement on workers without line-placement capability', () => {
    const engine = new FakeEngine()
    const source = PRE + Array.from({ length: 30 }, (_, i) => `Line ${i}.`).join('\n')
    const hc = new HeapCheckpointCompiler(engine, { minHeadBytes: 0 })
    engine.supportsLineCheckpoints = false
    expect(hc.armsForFullCompile(source, files())[0]?.line).toBe(3)
    engine.supportsLineCheckpoints = true
    expect(hc.armsForFullCompile(source, files())[0]?.line).toBe(31)
  })

  it('arms before the end on the first compile, then resumes edits after the checkpoint', async () => {
    const engine = new FakeEngine()
    const hc = new HeapCheckpointCompiler(engine, { minHeadBytes: 0 })
    const arms = hc.armsForFullCompile(DOC, files())
    expect(arms).toHaveLength(1)
    const full = await engine.compile({ checkpoints: arms })
    hc.noteFull(DOC, files(), full)
    expect(hc.held).toHaveLength(1)
    const cpStart = lineStartOffset(DOC, hc.held[0]!.line)

    // An edit after the checkpoint resumes from it and arms a new one for that region.
    const edited = DOC.replace('Second line of 12.', 'Second line of 12, edited.')
    expect(DOC.indexOf('Second line of 12.')).toBeGreaterThan(cpStart)
    const resume = await hc.tryResume(edited, files())
    expect(resume?.checkpointId).toBe(arms[0]!.id)
    expect(resume?.final).toBe(true)
    expect(engine.compiles.at(-1)?.kind).toBe('resume')

    // The same checkpoint serves a second edit in the region (it is reusable).
    const edited2 = edited.replace('Paragraph 11 text', 'Paragraph 11 (touched) text')
    const resume2 = await hc.tryResume(edited2, files())
    expect(resume2).not.toBeNull()
  })

  it('does not resume when the prefix, an input, or the preamble changed', async () => {
    const engine = new FakeEngine()
    const hc = new HeapCheckpointCompiler(engine, { minHeadBytes: 0 })
    hc.noteFull(
      DOC,
      files(),
      await engine.compile({ checkpoints: hc.armsForFullCompile(DOC, files()) }),
    )
    // Edit before the checkpoint: prefix differs.
    expect(
      await hc.tryResume(DOC.replace('Paragraph 2 text', 'Paragraph 2 TEXT'), files()),
    ).toBeNull()
    // Same tail edit but an opened input changed.
    const tail = DOC.replace('Second line of 12.', 'Second line of 12!')
    expect(await hc.tryResume(tail, new Map([['chapter.tex', 'changed']]))).toBeNull()
    // Preamble changed.
    expect(await hc.tryResume(tail.replace('{article}', '{report}'), files())).toBeNull()
    // Plain tail edit still works.
    expect(await hc.tryResume(tail, files())).not.toBeNull()
  })

  it('lets callers refuse untracked prefix inputs before resuming a discovery pass', async () => {
    const engine = new FakeEngine()
    const hc = new HeapCheckpointCompiler(engine, { minHeadBytes: 0 })
    const result = await engine.compile({ checkpoints: hc.armsForFullCompile(DOC, files()) })
    result.heapCheckpoints![0]!.inputs!.push('/work/figure.pdf', '/tex/article.cls')
    hc.noteFull(DOC, files(), result)
    const edited = DOC.replace('Second line of 12.', 'Second line of 12!')
    const observed: string[][] = []
    const rejectFigure = (paths: readonly string[]) => {
      observed.push([...paths])
      return !paths.some((path) => path.endsWith('/figure.pdf'))
    }
    expect(await hc.tryResume(edited, files(), rejectFigure)).toBeNull()
    expect(observed).toEqual([
      ['/work/main.tex', '/work/chapter.tex', '/work/figure.pdf', '/tex/article.cls'],
    ])
    expect(engine.compiles.every((call) => call.kind === 'full')).toBe(true)
    // Refusal preserves the checkpoint for a caller able to validate those inputs.
    expect(await hc.tryResume(edited, files())).not.toBeNull()
  })

  it('reports label-touching edits as not final', async () => {
    const engine = new FakeEngine()
    const hc = new HeapCheckpointCompiler(engine, { minHeadBytes: 0 })
    hc.noteFull(
      DOC,
      files(),
      await engine.compile({ checkpoints: hc.armsForFullCompile(DOC, files()) }),
    )
    const changed = DOC.replace('Second line of 12.', 'See \\ref{x}.')
    const resume = await hc.tryResume(changed, files())
    expect(resume?.final).toBe(false)
    expect(engine.compiles.at(-1)).toMatchObject({ kind: 'resume', arms: [] })
  })

  it('keeps within the checkpoint budget, dropping the least recently used', async () => {
    const engine = new FakeEngine()
    const hc = new HeapCheckpointCompiler(engine, { minHeadBytes: 0, maxCheckpoints: 2 })
    let doc = DOC
    for (let i = 3; i <= 6; i++) {
      // Each edit lands in a different paragraph so a new checkpoint is armed each time.
      doc = doc.replace(`Second line of ${i}.`, `Second line of ${i} edited.`)
      const arms = hc.armsForFullCompile(doc, files())
      hc.noteFull(doc, files(), await engine.compile({ checkpoints: arms }))
    }
    await new Promise((r) => setTimeout(r, 0))
    expect(hc.held.length).toBeLessThanOrEqual(2)
    expect(engine.dropped.length).toBeGreaterThan(0)
  })
})

it.each([
  './sub/../config.tex',
  '/work/sub/../config.tex',
  '../work/config.tex',
  '/tex/../work/config.tex',
])('invalidates an already read secondary path alias: %s', async (alias) => {
  const engine = new FakeEngine()
  const hc = new HeapCheckpointCompiler(engine, { minHeadBytes: 0 })
  const source = DOC
  hc.noteFull(source, new Map([['config.tex', 'ORIGINAL']]), {
    success: true,
    pdf: new Uint8Array([1]),
    synctex: null,
    log: '',
    errors: [],
    compileTime: 1,
    heapCheckpoints: [
      {
        id: 'alias',
        line: 10,
        bytes: 1024,
        ms: 1,
        inputs: ['/work/main.tex', alias],
        inputsComplete: true,
      },
    ],
  })
  hc.invalidateFile('config.tex')
  expect(hc.held).toEqual([])
  expect(await hc.tryResume(source, new Map([['config.tex', 'CHANGED']]))).toBeNull()
})

it('retains a chapter-local checkpoint only while its consumed prefix and other inputs match', () => {
  const engine = new FakeEngine()
  const hc = new HeapCheckpointCompiler(engine, { mainFile: 'main.tex', minHeadBytes: 0 })
  const main = '\\documentclass{book}\n\\begin{document}\n\\input{chapter}\n\\end{document}\n'
  const chapter = 'First paragraph.\n\nSecond paragraph.\n'
  const files = new Map([
    ['main.tex', main],
    ['chapter.tex', chapter],
  ])
  hc.noteFull(main, files, {
    success: true,
    pdf: new Uint8Array([1]),
    log: '',
    errors: [],
    compileTime: 1,
    synctex: null,
    heapCheckpoints: [
      {
        id: 'inside',
        path: 'chapter.tex',
        line: 3,
        bytes: 100,
        ms: 1,
        inputs: ['/work/main.tex', '/work/chapter.tex'],
        inputsComplete: true,
        prefixSafe: true,
      },
    ],
  })
  files.set('chapter.tex', chapter.replace('Second', 'Edited'))
  hc.invalidateFile('chapter.tex', files.get('chapter.tex'))
  expect(hc.previewCheckpoint(main, files)).toBe('inside')
  expect(hc.previewCheckpointForEdit(main, files, 'main.tex', 0)).toBeUndefined()
  expect(hc.previewCheckpointForEdit(main, files, 'main.tex', main.length)).toBeUndefined()
  expect(hc.previewCheckpointForEdit(main, files, 'chapter.tex', 1)).toBeUndefined()
  expect(hc.previewCheckpoint(main.replace('book', 'memoir'), files)).toBeUndefined()
  files.set('chapter.tex', chapter.replace('First', 'Other'))
  hc.invalidateFile('chapter.tex', files.get('chapter.tex'))
  expect(hc.previewCheckpoint(main, files)).toBeUndefined()
})

it('arms a secondary paragraph only on capable workers and keeps main-line arms separate', () => {
  const engine = new FakeEngine()
  const main = '\\documentclass{book}\n\\begin{document}\n\\input{chapter}\n\\end{document}\n'
  const chapter = 'First paragraph.\n\nSecond paragraph.\n\nThird paragraph.\n'
  const files = new Map([
    ['main.tex', main],
    ['chapter.tex', chapter],
  ])
  const hint = { path: 'chapter.tex', offset: chapter.indexOf('Third') }
  const hc = new HeapCheckpointCompiler(engine, { minHeadBytes: 0 })
  expect(
    hc.armsForFullCompile(main, files, main.indexOf('input'), hint).some((cp) => cp.path),
  ).toBe(false)
  const capable = Object.assign(engine, { supportsFileCheckpoints: true })
  expect(
    new HeapCheckpointCompiler(capable, { maxCheckpoints: 0 }).armsForFullCompile(
      main,
      files,
      main.indexOf('input'),
      hint,
    ),
  ).toEqual([])
  const next = new HeapCheckpointCompiler(capable, { minHeadBytes: 0 })
  const arms = next.armsForFullCompile(main, files, main.indexOf('input'), hint)
  expect(arms.some((cp) => cp.path === 'chapter.tex' && cp.line === 3)).toBe(true)
  expect(arms.some((cp) => cp.path === undefined)).toBe(true)
})

it('selects the first longest valid chapter prefix and rejects a changed UTF-16 unit', () => {
  const hc = new HeapCheckpointCompiler(new FakeEngine(), { minHeadBytes: 0 })
  const chapter = `a\n\ud800\r\n${'x'.repeat(262144)}`
  const files = new Map([
    ['main.tex', DOC],
    ['a.tex', chapter],
  ])
  const records = [2, 3, 3, 2].map((line, index) => ({
    id: String(index),
    path: 'a.tex',
    line,
    bytes: 100,
    ms: 0,
    inputs: ['/work/main.tex', '/work/a.tex'],
    inputsComplete: true,
    prefixSafe: true,
  }))
  hc.noteFull(DOC, files, checkpointResult(records))
  const select = (offset: number) => hc.previewCheckpointForEdit(DOC, files, 'a.tex', offset)
  expect(select(5)).toBe('1')
  expect(select(4)).toBe('0')
  files.set('a.tex', chapter.replace('\ud800', '\ud801'))
  expect(select(5)).toBe('0')
  hc.invalidateFile('a.tex', files.get('a.tex'))
  expect(hc.held.map(({ id }) => id)).toEqual(['0', '3'])
})

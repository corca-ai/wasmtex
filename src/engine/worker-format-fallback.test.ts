import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmdirSync,
  rmSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createContext, runInContext } from 'node:vm'
import { afterEach, describe, expect, it } from 'vitest'

const roots: string[] = []
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

/** Real controller + filesystem; only the expensive generated TeX core is replaced. */
function boot(
  failure?: 'initex' | 'missing-output',
  capacity?: 'once' | 'always' | 'stack',
  checkpoint = false,
) {
  const root = mkdtempSync(join(tmpdir(), 'wasmtex-format-controller-'))
  roots.push(root)
  const local = (path: string) => join(root, path)
  const memory = new WebAssembly.Memory({ initial: 1 })
  const encoder = new TextEncoder()
  const decoder = new TextDecoder()
  const fmt = Uint8Array.of(3, 1, 4, 1, 5)
  let pointer = 32
  let clock = 0
  let builds = 0
  let previewLimit = 0
  const allowances: number[] = []
  let deliver: (message: Record<string, unknown>) => void = () => {}
  const readString = (at: number) => {
    const bytes = new Uint8Array(memory.buffer)
    return decoder.decode(bytes.subarray(at, bytes.indexOf(0, at)))
  }
  const fs = {
    streams: [],
    mkdir: (path: string) => mkdirSync(local(path), { recursive: true }),
    mkdirTree: (path: string) => mkdirSync(local(path), { recursive: true }),
    chdir() {},
    readdir: (path: string) => ['.', '..', ...readdirSync(local(path))],
    stat: (path: string) => statSync(local(path)),
    isDir: (mode: number) => (mode & 0o170000) === 0o040000,
    unlink: (path: string) => unlinkSync(local(path)),
    rmdir: (path: string) => rmdirSync(local(path)),
    writeFile: (path: string, bytes: string | Uint8Array) => writeFileSync(local(path), bytes),
    readFile(path: string, options?: { encoding?: string }) {
      const bytes = readFileSync(local(path))
      return options?.encoding === 'utf8' ? bytes.toString() : Uint8Array.from(bytes)
    },
  }
  const capacityStatus = () => {
    const cnf = fs.readFile('/work/texmf.cnf', { encoding: 'utf8' }) as string
    const extra = Number(cnf.match(/extra_mem_top = (\d+)/)?.[1])
    allowances.push(extra)
    if (capacity === 'always' || (capacity === 'once' && extra === 0) || capacity === 'stack') {
      fs.writeFile('/work/nested/data.bin', Uint8Array.of(9))
      fs.writeFile('/work/partial-output', 'failed attempt')
      scope.memlog = `! TeX capacity exceeded, sorry [${capacity === 'stack' ? 'input stack size' : 'main memory size'}=12000000].`
      return 1
    }
    if (capacity === 'once' && extra > 0) {
      expect(fs.readFile('/work/nested/data.bin')).toEqual(Uint8Array.of(0, 255, 128))
      expect(() => fs.readFile('/work/partial-output')).toThrow()
    }
    return 0
  }
  const writeOutputs = () => {
    fs.writeFile('/work/main.pdf', Uint8Array.of(37, 80, 68, 70))
    fs.writeFile('/work/main.aux', previewLimit ? 'partial references' : 'full references')
    if (previewLimit) fs.writeFile('/work/preview-only.aux', 'partial output')
  }
  const scope = createContext({
    wasmMemory: memory,
    thisProgram: 'pdftex',
    FS: fs,
    performance: { now: () => clock },
    console: { error() {}, log() {}, warn() {} },
    importScripts() {},
    postMessage: (message: Record<string, unknown>) => deliver(message),
    _malloc(size: number) {
      const start = pointer
      pointer += size
      return start
    },
    _free() {},
    lengthBytesUTF8: (value: string) => encoder.encode(value).length,
    stringToUTF8(value: string, at: number) {
      new Uint8Array(memory.buffer).set(encoder.encode(`${value}\0`), at)
    },
    UTF8ToString: readString,
    _compileBibtex: () => 0,
    _setPreviewPageLimit: (pages: number) => {
      previewLimit = pages
    },
    _main(argc: number, argv: number) {
      clock += 100
      const view = new DataView(memory.buffer)
      const args = Array.from({ length: argc }, (_, i) =>
        readString(view.getUint32(argv + i * 4, true)),
      )
      if (args.includes('-ini')) {
        builds++
        if (builds === 1 && failure === 'initex') return 2
        if (builds === 1 && failure === 'missing-output') return 0
        fs.writeFile('/work/pdflatex.fmt', fmt)
        return 0
      }
      try {
        fs.readFile('/work/main.tex')
      } catch {
        return 2
      }
      const exhausted = capacityStatus()
      if (exhausted) return exhausted
      writeOutputs()
      return 0
    },
  })
  if (checkpoint) {
    scope.Asyncify = { StackSize: 1024, state: 0, State: { Unwinding: 1 } }
    scope._asyncify_start_rewind = () => {}
  }
  scope.self = scope
  // This fixture uses the real OS filesystem, not Emscripten MEMFS.
  scope.wasmtexSharedFiles = { write: fs.writeFile }
  runInContext(
    readFileSync(new URL('../../wasm-build/pdftex-worker.js', import.meta.url), 'utf8'),
    scope,
  )
  runInContext('Module.preRun(); Module.postRun()', scope)
  fs.mkdir('/work/nested')
  fs.writeFile('/work/main.tex', 'caller source')
  fs.writeFile('/work/nested/data.bin', Uint8Array.of(0, 255, 128))
  fs.writeFile('/work/language.dat', 'caller language data')
  fs.writeFile('/tex/preloaded.sty', 'warmup bytes')
  return {
    fs,
    scope,
    command: (data: Record<string, unknown>) =>
      new Promise<Record<string, unknown>>((resolve) => {
        deliver = resolve
        scope.request = data
        runInContext('self.onmessage({ data: request })', scope)
      }),
    fmt,
    builds: () => builds,
    allowances,
    previewLimit: () => previewLimit,
    preview: () =>
      new Promise<Record<string, unknown>>((resolve) => {
        deliver = resolve
        runInContext('self.onmessage({ data: { cmd: "compilepagepreview", pageLimit: 2 } })', scope)
      }),
    flush: () => runInContext('self.onmessage({ data: { cmd: "flushcache" } })', scope),
    compile: () =>
      new Promise<Record<string, unknown>>((resolve) => {
        deliver = resolve
        runInContext('self.onmessage({ data: { cmd: "compilelatex" } })', scope)
      }),
  }
}

describe('pdfTeX base format fallback', () => {
  it('returns the generated format once, retains it for repeat compiles, and preserves input bytes', async () => {
    const worker = boot()
    const first = await worker.compile()
    expect(first.result).toBe('ok')
    expect(new Uint8Array(first.format as ArrayBuffer)).toEqual(worker.fmt)
    const second = await worker.compile()
    expect(second.result).toBe('ok')
    expect(second.format).toBeUndefined()
    expect(worker.builds()).toBe(1)
    expect(worker.fs.readFile('/work/main.tex', { encoding: 'utf8' })).toBe('caller source')
    expect(worker.fs.readFile('/work/nested/data.bin')).toEqual(Uint8Array.of(0, 255, 128))
    expect(worker.fs.readFile('/work/language.dat', { encoding: 'utf8' })).toBe(
      'caller language data',
    )
    expect(worker.fs.readFile('/tex/preloaded.sty', { encoding: 'utf8' })).toBe('warmup bytes')
  })

  it('reports INITEX failure while keeping caller files available for retry', async () => {
    const worker = boot('initex')
    expect(await worker.compile()).toMatchObject({ result: 'failed', status: 2, cmd: 'compile' })
    expect(worker.fs.readFile('/work/main.tex', { encoding: 'utf8' })).toBe('caller source')
    expect(worker.fs.readFile('/work/nested/data.bin')).toEqual(Uint8Array.of(0, 255, 128))
    expect(await worker.compile()).toMatchObject({ result: 'ok' })
  })

  it('reports missing format output and permits a fresh build on retry', async () => {
    const worker = boot('missing-output')
    expect(await worker.compile()).toMatchObject({ result: 'failed', status: -253 })
    expect(worker.fs.readFile('/work/main.tex', { encoding: 'utf8' })).toBe('caller source')
    expect(await worker.compile()).toMatchObject({ result: 'ok' })
    expect(worker.builds()).toBe(2)
  })
})

it('page previews restore all full-compile outputs before accepting the next command', async () => {
  const worker = boot()
  await worker.compile()
  expect(await worker.preview()).toMatchObject({ result: 'ok', cmd: 'compile' })
  // The response is posted while unwinding the compile's async stack.
  await new Promise((resolve) => setTimeout(resolve, 0))
  expect(worker.previewLimit()).toBe(0)
  expect(worker.fs.readFile('/work/main.aux', { encoding: 'utf8' })).toBe('full references')
  expect(() => worker.fs.readFile('/work/preview-only.aux')).toThrow()
  expect(worker.fs.readFile('/work/main.tex', { encoding: 'utf8' })).toBe('caller source')
  expect(await worker.compile()).toMatchObject({ result: 'ok' })
})

describe('pdfTeX compact working capacity', () => {
  it('promotes main-memory exhaustion once, preserves source, and stays promoted', async () => {
    const worker = boot(undefined, 'once')
    expect(await worker.compile()).toMatchObject({
      result: 'ok',
      phaseTimings: { texRunMs: 200, workerTotalMs: 300 },
    })
    expect(worker.allowances).toEqual([0, 10000000])
    expect(worker.fs.readFile('/work/main.tex', { encoding: 'utf8' })).toBe('caller source')
    expect(await worker.compile()).toMatchObject({ result: 'ok' })
    expect(worker.allowances).toEqual([0, 10000000, 10000000])
  })

  it('retains the original allowance for heap-checkpoint engines', async () => {
    const worker = boot(undefined, undefined, true)
    expect(await worker.compile()).toMatchObject({ result: 'ok' })
    expect(worker.allowances).toEqual([10000000])
  })

  it('keeps promotion after replacing the project and clears derived outputs', async () => {
    const worker = boot(undefined, 'once')
    expect(await worker.compile()).toMatchObject({ result: 'ok' })
    worker.flush()
    worker.fs.mkdir('/work/nested')
    worker.fs.writeFile('/work/nested/data.bin', Uint8Array.of(0, 255, 128))
    worker.fs.writeFile('/work/main.tex', 'new project')
    expect(await worker.compile()).toMatchObject({ result: 'ok' })
    expect(worker.allowances).toEqual([0, 10000000, 10000000])
    expect(worker.fs.readFile('/work/main.tex', { encoding: 'utf8' })).toBe('new project')
  })

  it('returns exhaustion at the original capacity without an unbounded retry', async () => {
    const worker = boot(undefined, 'always')
    expect(await worker.compile()).toMatchObject({ result: 'failed', status: 1 })
    expect(worker.allowances).toEqual([0, 10000000])
  })

  it('does not retry an unrelated TeX capacity error', async () => {
    const worker = boot(undefined, 'stack')
    expect(await worker.compile()).toMatchObject({ result: 'failed', status: 1 })
    expect(worker.allowances).toEqual([0])
  })
})

it('imports both nearby and earlier states with the actual package and font lookup caches', async () => {
  const parent = boot(undefined, undefined, true)
  parent.scope.location = { href: 'same-worker' }
  runInContext(
    `
    self._hc.checkpoints = {
      late: { id: 'late', image: { length: 65536, bytes: 4, pages: [{ data: new Uint8Array(4) }] }, fs: { files: {} } },
      early: { id: 'early', image: { length: 65536, bytes: 4, pages: [{ data: new Uint8Array(4) }] }, fs: { files: {} } }
    };
    texlive404_cache['26/absent.sty'] = 1;
  `,
    parent.scope,
  )
  const exported = await parent.command({
    cmd: 'exportpagepreview',
    id: 'late',
    fallbackId: 'early',
  })
  expect(exported).toMatchObject({ result: 'ok', checkpointIds: ['late', 'early'] })
  const child = boot(undefined, undefined, true)
  child.scope.location = { href: 'same-worker' }
  expect(
    await child.command({
      cmd: 'importpagepreview',
      previewState: structuredClone(exported.previewState),
    }),
  ).toMatchObject({ result: 'ok' })
  expect(runInContext('Object.keys(self._hc.checkpoints)', child.scope)).toEqual(['late', 'early'])
  expect(runInContext('texlive404_cache["26/absent.sty"]', child.scope)).toBe(1)
  expect(await child.command({ cmd: 'compilelatex' })).toMatchObject({ result: 'failed' })
})

it('shares checkpoint buffers within the copy ceiling and omits an oversized fallback', async () => {
  const parent = boot(undefined, undefined, true)
  parent.scope.location = { href: 'same-worker' }
  runInContext(
    `
    var shared = new Uint8Array(100 * 1024 * 1024);
    self._hc.checkpoints = {
      late: { id: 'late', image: { length: 128 * 1024 * 1024, pages: [{ data: shared }] }, fs: { files: {} } },
      early: { id: 'early', image: { length: 128 * 1024 * 1024, pages: [{ data: shared }] }, fs: { files: {} } }
    };
  `,
    parent.scope,
  )
  expect(
    await parent.command({ cmd: 'exportpagepreview', id: 'late', fallbackId: 'early' }),
  ).toMatchObject({ result: 'ok', checkpointIds: ['late', 'early'] })
  runInContext(
    'self._hc.checkpoints.early.image.pages[0].data = new Uint8Array(100 * 1024 * 1024)',
    parent.scope,
  )
  expect(
    await parent.command({ cmd: 'exportpagepreview', id: 'late', fallbackId: 'early' }),
  ).toMatchObject({ result: 'ok', checkpointIds: ['late'] })
  runInContext(
    'self._hc.checkpoints.late.image.pages[0].data = new Uint8Array(193 * 1024 * 1024)',
    parent.scope,
  )
  expect(
    await parent.command({ cmd: 'exportpagepreview', id: 'late', fallbackId: 'early' }),
  ).toMatchObject({ result: 'failed' })
})

it('queues one independent preview snapshot before the receiver starts', async () => {
  const parent = boot(undefined, undefined, true)
  const child = boot(undefined, undefined, true)
  parent.scope.location = child.scope.location = { href: 'same-worker' }
  runInContext(
    `
    var page = Uint8Array.of(7, 8);
    self._hc.checkpoints = {
      late: { id: 'late', image: { length: 65536, pages: [{at:0, data:page}] }, fs: {files:{}} },
      early: { id: 'early', image: { length: 65536, pages: [{at:0, data:page}] }, fs: {files:{}} }
    };
  `,
    parent.scope,
  )
  const { port1, port2 } = new MessageChannel()
  const exported = await parent.command({
    cmd: 'exportpagepreview',
    id: 'late',
    fallbackId: 'early',
    previewPort: port1,
  })
  expect(exported).toMatchObject({ result: 'ok', checkpointIds: ['late', 'early'] })
  expect(exported.previewState).toBeUndefined()
  expect(exported.previewSender).toBe(port1)
  runInContext('page[0] = 99', parent.scope)
  const receiver = structuredClone(port2, { transfer: [port2] })
  expect(await child.command({ cmd: 'importpagepreview', previewPort: receiver })).toMatchObject({
    result: 'ok',
  })
  port1.close()
  const held = child.scope._hc.checkpoints
  expect(held.late.image.pages[0].data).toBe(held.early.image.pages[0].data)
  expect(held.late.image.pages[0].data[0]).toBe(7)
  expect(runInContext('page[0]', parent.scope)).toBe(99)
  expect(await child.command({ cmd: 'compilelatex' })).toMatchObject({ result: 'failed' })
})

it('rejects a failed channel decode and closes the receiver', async () => {
  const child = boot(undefined, undefined, true)
  let closed = false
  const port = {
    close() {
      closed = true
    },
    onmessageerror: () => {},
  }
  const reply = child.command({ cmd: 'importpagepreview', previewPort: port })
  port.onmessageerror()
  expect(await reply).toMatchObject({ result: 'failed', cmd: 'importpagepreview' })
  expect(closed).toBe(true)
})

import { afterEach, describe, expect, it, vi } from 'vitest'
import { WasmTexLuatexEngine } from './luatex-engine'
import { WasmTexPdftexEngine } from './wasmtex-engine'
import { CompileWorkerDriver } from './wasmtex-worker'
import { type EngineWorker, setWorkerFactory } from './worker-host'
import { WasmTexXetexEngine } from './xetex-engine'

function manualHost() {
  const workers: EngineWorker[] = []
  const restore = setWorkerFactory(() => {
    const worker: EngineWorker = {
      onmessage: null,
      onerror: null,
      terminate: vi.fn(),
      postMessage(value) {
        const message = value as { cmd: string; msgId?: string }
        worker.onmessage?.({ data: { ...message, result: 'ok' } })
      },
    }
    workers.push(worker)
    return worker
  })
  return { workers, restore }
}

function engineFor(kind: 'pdftex' | 'auxiliary') {
  return kind === 'auxiliary'
    ? new CompileWorkerDriver('/engine.js', '/2025/', '2025')
    : new WasmTexPdftexEngine({
        assetBaseUrl: '/',
        skipFormatPreload: true,
        warmupCache: {
          files: [{ format: 11, filename: 'pdftex.map', data: new ArrayBuffer(4) }],
          notFound: [],
          bloomFilter: new ArrayBuffer(4),
        },
      })
}

const nextTurn = () => new Promise<void>((resolve) => setImmediate(resolve))
afterEach(() => vi.unstubAllGlobals())

describe.each(['pdftex', 'auxiliary'] as const)('%s startup ownership', (kind) => {
  it('settles a terminated startup and ignores its queued ready event', async () => {
    const host = manualHost()
    const engine = engineFor(kind)
    let outcome = 'pending'
    try {
      void engine.init().then(
        () => {
          outcome = 'resolved'
        },
        (error: Error) => {
          outcome = error.name
        },
      )
      const ready = host.workers[0]!.onmessage!
      engine.terminate()
      await nextTurn()
      expect(outcome).toBe('AbortError')

      ready({ data: { result: 'ok' } })
      await nextTurn()
      expect(engine.getStatus()).toBe('unloaded')
      expect(outcome).toBe('AbortError')
    } finally {
      engine.terminate()
      host.restore()
    }
  })

  it('does not let a retired worker error terminate the replacement startup', async () => {
    const host = manualHost()
    const engine = engineFor(kind)
    try {
      void engine.init().catch(() => {})
      const retiredError = host.workers[0]!.onerror!
      engine.terminate()
      let outcome = 'pending'
      void engine.init().then(
        () => {
          outcome = 'resolved'
        },
        (error: Error) => {
          outcome = error.name
        },
      )
      retiredError(new Error('queued error from the previous worker'))
      host.workers[1]!.onmessage?.({ data: { result: 'ok' } })
      await nextTurn()

      expect(outcome).toBe('resolved')
      expect(engine.getStatus()).toBe('ready')
      expect(host.workers[1]!.terminate).not.toHaveBeenCalled()
    } finally {
      engine.terminate()
      host.restore()
    }
  })
})

it('concurrent auxiliary init callers wait for the same worker to become ready', async () => {
  const host = manualHost()
  const engine = engineFor('auxiliary')
  let second = 'pending'
  try {
    const first = engine.init()
    const other = engine.init().then(() => {
      second = 'resolved'
    })
    await nextTurn()
    expect(second).toBe('pending')
    expect(host.workers).toHaveLength(1)

    host.workers[0]!.onmessage?.({ data: { result: 'ok' } })
    await Promise.all([first, other])
    expect(second).toBe('resolved')
  } finally {
    engine.terminate()
    host.restore()
  }
})

it('does not start retired asset preparation with the replacement abort signal', async () => {
  const host = manualHost()
  const fetch = vi.fn(async () => new Response(null, { status: 404 }))
  vi.stubGlobal('fetch', fetch)
  const engine = new WasmTexPdftexEngine({
    assetBaseUrl: '/',
    skipFormatPreload: true,
    warmupCache: { files: [], notFound: [], bloomFilter: new ArrayBuffer(4) },
  })
  try {
    const retired = engine.init().catch((error) => error)
    engine.terminate()
    const current = engine.init()
    host.workers[1]!.onmessage?.({ data: { result: 'ok' } })
    await current
    expect(await retired).toMatchObject({ name: 'AbortError' })
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(engine.getStatus()).toBe('ready')
  } finally {
    engine.terminate()
    host.restore()
  }
})

it.each([
  ['pdftex', WasmTexPdftexEngine, 0],
  ['xelatex', WasmTexXetexEngine, 0],
  ['xelatex converter', WasmTexXetexEngine, 1],
  ['lualatex', WasmTexLuatexEngine, 0],
] as const)('cancels format startup when its ready %s worker fails', async (_name, Engine, failing) => {
  const host = manualHost()
  const engine = new Engine({ assetBaseUrl: '/' })
  let cancelled = false
  vi.stubGlobal('fetch', (url: string, options: RequestInit) => {
    if (!url.includes('.fmt')) return Promise.resolve(new Response(null, { status: 404 }))
    return new Promise<Response>((_resolve, reject) => {
      options.signal?.addEventListener(
        'abort',
        () => {
          cancelled = true
          reject(options.signal?.reason)
        },
        { once: true },
      )
    })
  })
  let outcome: unknown = 'pending'
  try {
    void engine.init().then(
      () => {
        outcome = 'resolved'
      },
      (error) => {
        outcome = error
      },
    )
    for (const worker of host.workers) worker.onmessage?.({ data: { result: 'ok' } })
    await nextTurn()
    expect(outcome).toBe('pending')
    const failure = new Error('TeX worker failed while its format was downloading')
    host.workers[failing]!.onerror?.(failure)
    await nextTurn()
    expect(outcome).toBe(failure)
    expect(cancelled).toBe(true)
  } finally {
    engine.terminate()
    host.restore()
  }
})

it('rejects a LuaTeX startup terminated after readiness while optional warmup finishes', async () => {
  const host = manualHost()
  const engine = new WasmTexLuatexEngine({ assetBaseUrl: '/' })
  const release: Array<() => void> = []
  vi.stubGlobal('fetch', (url: string) => {
    if (url.includes('.fmt')) return Promise.resolve(new Response(null, { status: 404 }))
    return new Promise<Response>((resolve) => {
      release.push(() => resolve(new Response(null, { status: 404 })))
    })
  })
  let outcome: unknown = 'pending'
  try {
    void engine.init().then(
      () => {
        outcome = 'resolved'
      },
      (error) => {
        outcome = error
      },
    )
    for (const worker of host.workers) worker.onmessage?.({ data: { result: 'ok' } })
    await nextTurn()
    engine.terminate()
    // Complete all absent optional warmup reads, including later queue entries.
    for (let turn = 0; turn < 20; turn++) {
      for (const finish of release.splice(0)) finish()
      await nextTurn()
    }
    expect(outcome).toMatchObject({ name: 'AbortError' })
  } finally {
    engine.terminate()
    host.restore()
  }
})

import { describe, expect, it, vi } from 'vitest'
import { WasmTexPdftexEngine } from './wasmtex-engine'
import { CompileWorkerDriver } from './wasmtex-worker'
import { type EngineWorker, setWorkerFactory } from './worker-host'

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

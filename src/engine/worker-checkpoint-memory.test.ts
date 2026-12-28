import { readFileSync } from 'node:fs'
import { createContext, runInContext } from 'node:vm'
import { describe, expect, it } from 'vitest'

function worker(simd = false) {
  const scope = createContext({
    performance,
    importScripts() {},
    Uint8Array,
    Int32Array,
    WebAssembly,
  })
  scope.self = scope
  if (simd)
    runInContext(
      readFileSync(new URL('../../wasm-build/checkpoint-scan.js', import.meta.url), 'utf8'),
      scope,
    )
  runInContext(
    readFileSync(new URL('../../wasm-build/pdftex-worker.js', import.meta.url), 'utf8'),
    scope,
  )
  scope.wasmMemory = new WebAssembly.Memory({ initial: 1 })
  if (simd) expect(scope.wasmtexCheckpointScan(scope.wasmMemory)).toBeTypeOf('function')
  return scope
}

describe.each([false, true])('checkpoint SIMD scanner enabled: %s', (simd) => {
  it.each([
    0, 1, 63, 64, 4095, 4096, 4097, 61439, 65535, 65536,
  ])('clears the exact suffix from byte %s while preserving its prefix', (from) => {
    const scope = worker(simd)
    const live = new Uint8Array(scope.wasmMemory.buffer)
    for (let i = 0; i < live.length; i++)
      live[i] = i % 3 === 0 && Math.floor(i / 4096) % 2 === 0 ? (i % 255) + 1 : 0
    const expected = live.slice()
    expected.fill(0, from)
    scope.from = from
    runInContext(
      'hcClearMemory(new Uint8Array(wasmMemory.buffer), from, wasmMemory.buffer.byteLength, hcMemoryScanner())',
      scope,
    )
    expect(Buffer.compare(live, expected)).toBe(0)
  })

  it.each([
    false,
    true,
  ])('restores all checkpoint bytes and clears growth (restore must grow: %s)', (grow) => {
    const scope = worker(simd)
    scope.wasmMemory.grow(1)
    const live = new Uint8Array(scope.wasmMemory.buffer)
    live[0] = 13
    live[8191] = 29
    live[131071] = 128
    const saved = live.slice()
    scope.snapshot = { image: runInContext('hcSparseImage()', scope), sp: 107 }
    if (grow) scope.wasmMemory = new WebAssembly.Memory({ initial: 1 })
    else scope.wasmMemory.grow(1)
    new Uint8Array(scope.wasmMemory.buffer).fill(0xa5)
    let restoredStack = 0
    let refreshedViews = 0
    scope.stackRestore = (sp: number) => {
      restoredStack = sp
    }
    scope.updateMemoryViews = () => {
      refreshedViews++
    }
    runInContext('hcRestoreMemory(snapshot)', scope)
    const restored = new Uint8Array(scope.wasmMemory.buffer)
    expect(Buffer.compare(restored.subarray(0, saved.length), saved)).toBe(0)
    expect(restored.subarray(saved.length).every((byte) => byte === 0)).toBe(true)
    expect(restoredStack).toBe(107)
    expect(refreshedViews).toBe(grow ? 1 : 0)
  })

  it('clears holes and growth, skipping saved pages in the SIMD scan', () => {
    const scope = worker(simd)
    const live = new Uint8Array(scope.wasmMemory.buffer)
    for (const page of [0, 1, 5, 8, 9, 15]) live[page * 4096] = page + 1
    const saved = live.slice()
    scope.snapshot = { image: runInContext('hcSparseImage()', scope), sp: 1 }
    scope.wasmMemory.grow(1)
    const grown = new Uint8Array(scope.wasmMemory.buffer)
    grown.fill(0x55)
    scope.stackRestore = () => {}
    const ranges: [number, number][] = []
    const clear = scope.hcClearMemory
    scope.hcClearMemory = (dst: Uint8Array, from: number, end: number, next: unknown) => {
      ranges.push([from / 4096, end / 4096])
      clear(dst, from, end, next)
    }
    runInContext('hcRestoreMemory(snapshot)', scope)
    expect(ranges).toEqual(
      simd
        ? [
            [2, 5],
            [6, 8],
            [10, 15],
            [16, 32],
          ]
        : [],
    )
    expect(Buffer.compare(grown.subarray(0, saved.length), saved)).toBe(0)
    expect(grown.subarray(saved.length).every((byte) => byte === 0)).toBe(true)
  })

  it('shares only identical immutable blocks at the same address and restores changed blocks', () => {
    const scope = worker(simd)
    const live = new Uint8Array(scope.wasmMemory.buffer)
    live[3] = 17
    live[8192] = 29
    const first = runInContext('hcSparseImage()', scope)
    scope._hc.checkpoints.first = { image: first, fs: { files: {} } }
    scope._hc.lastCheckpointId = 'first'
    live[8192] = 31
    const second = runInContext('hcSparseImage()', scope)
    expect(second.pages).toHaveLength(2)
    expect(second.pages[0].data).toBe(first.pages[0].data)
    expect(second.pages[1].data).not.toBe(first.pages[1].data)
    expect(first.pages[1].data[0]).toBe(29)
    // Reversion reuses a surviving older block, not only the most recent image.
    scope._hc.checkpoints.second = { image: second, fs: { files: {} } }
    scope._hc.lastCheckpointId = 'second'
    live[8192] = 29
    const third = runInContext('hcSparseImage()', scope)
    expect(third.pages[1].data).toBe(first.pages[1].data)
    expect(third.bytes).toBe(8192)
    expect(third.length).toBe(65536)
  })

  it('counts shared image and file allocations once and evicts least recently used proof', () => {
    const scope = worker(simd)
    const shared = new Uint8Array(4096),
      file = new Uint8Array(100)
    const snapshot = (used: number, extra: Uint8Array) => ({
      used,
      image: {
        pages: [
          { at: 0, data: shared },
          { at: 4096, data: extra },
        ],
      },
      fs: { files: { '/work/main.tex': file } },
    })
    scope._hc.checkpoints = {
      old: snapshot(1, new Uint8Array(4096)),
      current: snapshot(3, new Uint8Array(4096)),
    }
    expect(runInContext('hcRetention().bytes', scope)).toBe(4096 * 3 + 100)
    scope._hc.budget = { maxCount: 32, maxBytes: 4096 * 2 + 100 }
    runInContext('hcEnforceBudget()', scope)
    expect(runInContext('hcRetention().ids', scope)).toEqual(['current'])
    expect(runInContext('hcRetention().bytes', scope)).toBe(4096 * 2 + 100)
    scope._hc.budget = { maxCount: 0, maxBytes: 0 }
    runInContext('hcEnforceBudget()', scope)
    expect(runInContext('hcRetention()', scope)).toEqual({ ids: [], bytes: 0 })
  })

  it('detects a changed bit at every word position, including batch and block boundaries', () => {
    const scope = worker(simd)
    const words = new Int32Array(scope.wasmMemory.buffer)
    // Every position in a 4 KiB block, with high bits and floating-point NaN/zero
    // representations treated as bytes. Also exercise the final heap block.
    const start = words.length - 1024
    for (let i = 0; i < 1024; i++) {
      words[start + i] = 1 << (i % 32)
      const image = runInContext('hcSparseImage()', scope)
      expect(image.pages).toHaveLength(1)
      expect(image.pages[0].at).toBe(start * 4)
      expect(Buffer.compare(image.pages[0].data, new Uint8Array(words.buffer, start * 4))).toBe(0)
      words[start + i] = 0
    }
    const patterns = [0, -2147483648, 0x7fc00000, 0x7fffffff, -1, 0x7f800000, 1, -2]
    for (let i = 0; i < 1024; i++) words[start + i] = patterns[i % patterns.length]!
    const first = runInContext('hcSparseImage()', scope)
    scope._hc.checkpoints.first = { image: first, fs: { files: {} } }
    scope._hc.lastCheckpointId = 'first'
    for (let i = 0; i < 1024; i++) {
      const before = words[start + i]!
      words[start + i] = before ^ (1 << (i % 32))
      const changed = runInContext('hcSparseImage()', scope)
      expect(changed.pages[0].data).not.toBe(first.pages[0].data)
      expect(Buffer.compare(changed.pages[0].data, new Uint8Array(words.buffer, start * 4))).toBe(0)
      words[start + i] = before
    }
    expect(runInContext('hcSparseImage()', scope).pages[0].data).toBe(first.pages[0].data)
  })

  type Page = { at: number; data: Uint8Array }

  function scalarImage(live: Uint8Array, held: { pages: Page[] }[]) {
    const pages: Page[] = []
    const order = held.length ? [held[held.length - 1]!, ...held.slice(0, -1)] : []
    for (let offset = 0; offset < live.length; offset += 4096) {
      const bytes = live.subarray(offset, offset + 4096)
      if (bytes.every((byte) => byte === 0)) continue
      const prior = order
        .flatMap((image) => image.pages)
        .find((page) => page.at === offset && page.data.every((byte, i) => byte === bytes[i]))
      pages.push({ at: offset, data: prior?.data ?? bytes.slice() })
    }
    return pages
  }

  function expectScalarSnapshot(scope: ReturnType<typeof worker>, held: { pages: Page[] }[]) {
    const live = new Uint8Array(scope.wasmMemory.buffer)
    const expected = scalarImage(live, held)
    const actual = runInContext('hcSparseImage()', scope)
    expect(actual.length).toBe(live.length)
    expect(actual.bytes).toBe(expected.length * 4096)
    expect(actual.pages.map((page: Page) => page.at)).toEqual(expected.map((page) => page.at))
    for (const [i, expectedPage] of expected.entries()) {
      expect(Buffer.compare(actual.pages[i].data, expectedPage.data)).toBe(0)
      if (held.some((image) => image.pages.some((page) => page.data === expectedPage.data)))
        expect(actual.pages[i].data).toBe(expectedPage.data)
    }
    return actual
  }

  function editSparsePage(
    live: Uint8Array,
    original: Page | undefined,
    step: number,
    next: () => number,
  ) {
    const at = (next() % (live.length / 4096)) * 4096
    if (step % 4 === 0) live.fill(0, at, at + 4096)
    else if (step % 4 === 1 && original) live.set(original.data, original.at)
    else for (let i = 0; i < 256; i++) live[at + (next() % 4096)] = next() >>> 24
  }

  it('matches scalar byte selection and sharing through sparse edits, reversion and heap growth', () => {
    const scope = worker(simd)
    const held: { pages: Page[] }[] = []
    let random = 0x1badb002
    const next = () => (random = (Math.imul(random, 1664525) + 1013904223) >>> 0)
    for (let step = 0; step < 80; step++) {
      if (step === 40) scope.wasmMemory.grow(1)
      const live = new Uint8Array(scope.wasmMemory.buffer)
      editSparsePage(live, held[0]?.pages[0], step, next)
      const actual = expectScalarSnapshot(scope, held)
      held.push(actual)
      scope._hc.checkpoints[step] = { image: actual, fs: { files: {} } }
      scope._hc.lastCheckpointId = String(step)
    }
  })
})

it('falls back to exact scalar capture and remembers unsupported SIMD per memory', () => {
  const scope = worker()
  let attempts = 0
  scope.WebAssembly = {
    Module: class {
      constructor() {
        attempts++
        throw new Error('SIMD unavailable')
      }
    },
  }
  runInContext(
    readFileSync(new URL('../../wasm-build/checkpoint-scan.js', import.meta.url), 'utf8'),
    scope,
  )
  const live = new Uint8Array(scope.wasmMemory.buffer)
  live[65535] = 128
  for (let i = 0; i < 3; i++) {
    const image = runInContext('hcSparseImage()', scope)
    expect(image.pages).toHaveLength(1)
    expect(image.pages[0].at).toBe(61440)
    expect(Buffer.compare(image.pages[0].data, live.subarray(61440))).toBe(0)
  }
  expect(attempts).toBe(1)
})

it('scans zero gaps without writing memory and follows the same memory after growth', () => {
  const scope = worker(true)
  const memory = scope.wasmMemory as WebAssembly.Memory
  const next = scope.wasmtexCheckpointScan(memory) as (at: number, end: number) => number
  expect(next(0, 65536)).toBe(65536)
  expect(next(65536, 65536)).toBe(65536)
  const live = new Uint8Array(memory.buffer)
  // Every byte position within the four SIMD loads, across both page edges.
  for (const base of [0, 4032, 4096, 65472]) {
    for (let byte = 0; byte < 64; byte++) {
      live[base + byte] = 1 << (byte % 8)
      expect(next(0, live.length)).toBe(Math.floor(base / 4096) * 4096)
      expect(live[base + byte]).toBe(1 << (byte % 8))
      live[base + byte] = 0
    }
  }
  memory.grow(1)
  const grown = new Uint8Array(memory.buffer)
  grown[131071] = 1
  expect(scope.wasmtexCheckpointScan(memory)).toBe(next)
  expect(next(0, grown.length)).toBe(126976)
  expect(next(65536, grown.length)).toBe(126976)
  expect(grown.slice(0, -1).every((byte) => byte === 0)).toBe(true)
  expect(grown[131071]).toBe(1)
  const second = new WebAssembly.Memory({ initial: 1 })
  expect(scope.wasmtexCheckpointScan(second)(0, 65536)).toBe(65536)
  expect(next(0, grown.length)).toBe(126976)
})

it('bounds fragmented SIMD scans without clearing already restored pages', () => {
  const scope = worker(true)
  scope.wasmMemory.grow(39)
  const live = new Uint8Array(scope.wasmMemory.buffer)
  for (let p = 1; p < 640; p += 2) live[p * 4096] = (p % 255) + 1
  const saved = live.slice()
  scope.snapshot = { image: runInContext('hcSparseImage()', scope), sp: 1 }
  scope.wasmMemory.grow(1)
  const dst = new Uint8Array(scope.wasmMemory.buffer)
  dst.fill(0x55)
  scope.stackRestore = () => {}
  let calls = 0
  const clear = scope.hcClearMemory
  scope.hcClearMemory = (...args: unknown[]) => {
    calls++
    clear(...args)
  }
  runInContext('hcRestoreMemory(snapshot)', scope)
  expect(calls).toBe(256)
  expect(Buffer.compare(dst.subarray(0, saved.length), saved)).toBe(0)
  expect(dst.subarray(saved.length).every((x) => x === 0)).toBe(true)
})

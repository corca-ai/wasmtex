import { readFileSync } from 'node:fs'
import { createContext, runInContext } from 'node:vm'
import { expect, it } from 'vitest'

function worker() {
  const scope = createContext({ performance, importScripts() {}, Uint8Array, Int32Array })
  scope.self = scope
  runInContext(
    readFileSync(new URL('../../wasm-build/pdftex-worker.js', import.meta.url), 'utf8'),
    scope,
  )
  scope.wasmMemory = { buffer: new ArrayBuffer(65536) }
  return scope
}

it('shares only identical immutable blocks at the same address and restores changed blocks', () => {
  const scope = worker()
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
  const scope = worker()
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
  const scope = worker()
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

it('matches scalar byte selection and sharing through sparse edits, reversion and heap growth', () => {
  const scope = worker()
  const held: { pages: Page[] }[] = []
  let random = 0x1badb002
  const next = () => (random = (Math.imul(random, 1664525) + 1013904223) >>> 0)
  for (let step = 0; step < 80; step++) {
    if (step === 40) {
      const grown = new Uint8Array(131072)
      grown.set(new Uint8Array(scope.wasmMemory.buffer))
      scope.wasmMemory.buffer = grown.buffer
    }
    const live = new Uint8Array(scope.wasmMemory.buffer)
    const at = (next() % (live.length / 4096)) * 4096
    if (step % 4 === 0) live.fill(0, at, at + 4096)
    else if (step % 4 === 1 && held[0]?.pages[0])
      live.set(held[0].pages[0].data, held[0].pages[0].at)
    else for (let i = 0; i < 256; i++) live[at + (next() % 4096)] = next() >>> 24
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
    held.push(actual)
    scope._hc.checkpoints[step] = { image: actual, fs: { files: {} } }
    scope._hc.lastCheckpointId = String(step)
  }
})

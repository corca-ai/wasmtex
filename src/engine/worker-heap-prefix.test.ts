import { readFileSync } from 'node:fs'
import { createContext, runInContext } from 'node:vm'
import { expect, it } from 'vitest'

const helper = readFileSync(new URL('../../wasm-build/heap-prefix.js', import.meta.url), 'utf8')

function scopeFor(memory: WebAssembly.Memory, simd = true) {
  const scope = createContext({
    Uint8Array,
    wasmMemory: memory,
    WebAssembly: simd
      ? WebAssembly
      : {
          Module: class {
            constructor() {
              throw new WebAssembly.CompileError('SIMD unavailable')
            }
          },
          Instance: WebAssembly.Instance,
        },
    importScripts() {},
    postMessage() {},
  })
  scope.self = scope
  runInContext(helper, scope)
  return scope
}

it('preserves every bit in each SIMD lane and at the first, middle and last blocks', () => {
  const memory = new WebAssembly.Memory({ initial: 1 })
  const scope = scopeFor(memory)
  const live = new Uint8Array(memory.buffer)
  for (const block of [0, 32768, live.length - 64]) {
    for (let bit = 0; bit < 512; bit++) {
      const at = block + Math.floor(bit / 8)
      live[at] = 1 << (bit % 8)
      const captured: Uint8Array = scope.wasmtexHeapPrefix(memory)
      expect(captured.byteLength).toBe(block + 64)
      expect(Buffer.compare(captured, live.subarray(0, captured.length))).toBe(0)
      expect(captured.buffer).not.toBe(memory.buffer)
      live[at] = 0
    }
  }
  expect(scope.wasmtexHeapPrefix(memory).byteLength).toBe(0)
})

it.each([
  'bibtex',
  'bibtex8',
  'makeindex',
])('%s restores the exact initial state and clears grown memory', (family) => {
  const memory = new WebAssembly.Memory({ initial: 1, maximum: 2 })
  const scope = scopeFor(memory)
  runInContext(
    readFileSync(new URL(`../../wasm-build/${family}-worker.js`, import.meta.url), 'utf8'),
    scope,
  )
  const initial = new Uint8Array(memory.buffer)
  // Holes, nonzero sign bits, NaN payloads, a partial block and retained zeros.
  initial.set([0, 0, 0, 128, 0, 0, 192, 127], 128)
  initial[6553] = 255
  const expected = initial.slice()
  runInContext('Module.postRun()', scope)
  expect(scope.initmem.length).toBe(6592)
  memory.grow(1)
  const grown = new Uint8Array(memory.buffer)
  grown.fill(123)
  runInContext('restoreHeapMemory()', scope)
  expect(Buffer.compare(grown.subarray(0, expected.length), expected)).toBe(0)
  expect(grown.subarray(expected.length).every((byte) => byte === 0)).toBe(true)
  // A second reset must not mutate the immutable captured prefix.
  grown.fill(42)
  runInContext('restoreHeapMemory()', scope)
  expect(Buffer.compare(grown.subarray(0, expected.length), expected)).toBe(0)
})

it('falls back to the full independent copy when the SIMD module is unavailable', () => {
  const memory = new WebAssembly.Memory({ initial: 1 })
  const scope = scopeFor(memory, false)
  const live = new Uint8Array(memory.buffer)
  live[5] = 72
  const captured: Uint8Array = scope.wasmtexHeapPrefix(memory)
  expect(captured.length).toBe(live.length)
  live[5] = 91
  expect(captured[5]).toBe(72)
})

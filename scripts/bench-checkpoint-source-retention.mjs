#!/usr/bin/env node
// SDK evidence retention only: no TeX heap or browser-memory claim.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

assert.ok(globalThis.gc, 'Run Node with --expose-gc')
const modulePath = resolve(process.argv[2] ?? 'lib/engine/heap-checkpoints.js')
const { HeapCheckpointCompiler } = await import(pathToFileURL(modulePath))
const engine = { supportsHeapCheckpoints: true, supportsSharedCheckpoints: true,
  dropHeapCheckpoints: async () => {} }
const compiler = new HeapCheckpointCompiler(engine, { maxCheckpoints: 16, minHeadBytes: 0 })
const ids = []
const observations = []
const record = label => {
  // A second collection updates Node's external allocation accounting too.
  globalThis.gc()
  globalThis.gc()
  const { heapUsed, external, rss } = process.memoryUsage()
  observations.push({ label, heapUsed, external, rss })
}
record('empty')
for (let index = 0; index < 100; index++) {
  const id = `c${index}`
  ids.push(id)
  if (ids.length > 16) ids.shift()
  const bytes = Buffer.alloc(1024 * 1024, 65)
  bytes.write('\\documentclass{article}\n\\begin{document}\n' +
    Array.from({ length: 256 }, (_, i) => `Paragraph ${i}.\n\n`).join(''))
  bytes.write(`${index}\\end{document}`, bytes.length - 30)
  const source = bytes.toString('utf8')
  // Each capture is a different paragraph boundary. The edit is after every
  // retained boundary, so all 16 distinct source versions remain valid.
  compiler.noteFull(source, new Map([['main.tex', source]]), {
    success: true, pdf: new Uint8Array([1]), log: '', errors: [], compileTime: 0,
    heapCheckpoints: [{ id, line: 2 * index + 3, bytes: 4096, ms: 0,
      inputs: ['/work/main.tex'], inputsComplete: true }],
    heapCheckpointRetention: { ids, bytes: 4096 * ids.length },
  })
  assert.equal(compiler.held.length, ids.length)
  if ([0, 15, 31, 63, 99].includes(index)) record(index + 1)
}
compiler.reset()
await new Promise(resolve => setTimeout(resolve, 0))
assert.equal(compiler.held.length, 0)
record('reset')
console.log(JSON.stringify({ node: process.version, arch: process.arch,
  moduleSha256: createHash('sha256').update(readFileSync(modulePath)).digest('hex'),
  sourceBytes: 1048576, checkpoints: 16, observations,
  scope: 'Node SDK references only; external strings can retain full versions behind short slices. RSS includes allocator retention after reset.' }, null, 2))

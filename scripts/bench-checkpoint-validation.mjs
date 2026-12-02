#!/usr/bin/env node
// SDK-only control-plane benchmark. No TeX execution or browser-memory claim.
import { performance } from 'node:perf_hooks'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
const modulePath = resolve(process.argv[2] ?? 'lib/engine/heap-checkpoints.js')
const { HeapCheckpointCompiler } = await import(pathToFileURL(modulePath).href)
const source = '\\documentclass{book}\n\\begin{document}\n' +
  Array.from({ length: 24 }, (_, i) => `\\include{ch${i}}\n`).join('') + '\\end{document}\n'
const files = new Map([['main.tex', source], ...Array.from({ length: 24 }, (_, i) =>
  [`ch${i}.tex`, `Chapter ${i}. Text with math and prose.\n`.repeat(1400)])])
const engine = { supportsHeapCheckpoints: true, supportsSharedCheckpoints: true,
  dropHeapCheckpoints: async () => {} }
const records = Array.from({ length: 16 }, (_, i) => ({ id: `c${i}`, line: i + 3,
  bytes: 4096, ms: 0, inputs: ['/work/main.tex',
    ...Array.from({ length: i }, (_, j) => `/work/ch${j}.tex`)], inputsComplete: true }))
const result = { success: true, pdf: new Uint8Array([1]), log: '', errors: [], compileTime: 1,
  synctex: null, heapCheckpoints: records,
  heapCheckpointRetention: { ids: records.map(r => r.id), bytes: 65536 } }
const hc = new HeapCheckpointCompiler(engine, { maxCheckpoints: 16, minHeadBytes: 0 })
const samples = []
for (let k = 0; k < 35; k++) {
  const start = performance.now()
  hc.noteFull(source, files, result)
  const remembered = performance.now()
  for (let i = 0; i < 10; i++) {
    if (hc.previewCheckpointForEdit(source, files, 'ch20.tex', 1000) !== 'c15')
      throw new Error('Unexpected checkpoint selection')
  }
  samples.push({ rememberMs: remembered - start, selectMs: (performance.now() - remembered) / 10 })
}
// Repeated input replacement must not retain every historical source string.
const retained = []
if (globalThis.gc) {
  for (let step = 0; step < 101; step++) {
    files.set('ch0.tex', `${step}: ${files.get('ch0.tex').slice(files.get('ch0.tex').indexOf('Chapter'))}`)
    hc.invalidateFile('ch0.tex', files.get('ch0.tex'))
    hc.noteFull(source, files, result)
    if ([0, 25, 50, 100].includes(step)) {
      globalThis.gc()
      retained.push({ step, heapUsed: process.memoryUsage().heapUsed })
    }
  }
}
const median = key => samples.slice(5).map(s => s[key]).sort((a, b) => a - b)[15]
console.log(JSON.stringify({ node: process.version, arch: process.arch,
  moduleSha256: createHash('sha256').update(readFileSync(modulePath)).digest('hex'),
  sourceUnits: [...files.values()].reduce((n, s) => n + s.length, 0), checkpoints: 16,
  rememberMs: median('rememberMs'), selectMs: median('selectMs'), retained, samples,
  scope: 'SDK source validation only; retained is Node heap after GC, not engine or browser RSS' }, null, 2))

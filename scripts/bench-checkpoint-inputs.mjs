// Run in a fresh process for each SDK build. The fake engine isolates SDK overhead.

import { resolve } from 'node:path'
import { performance } from 'node:perf_hooks'
import { pathToFileURL } from 'node:url'

if (!global.gc) throw Error('Run node --expose-gc scripts/bench-checkpoint-inputs.mjs [lib]')
const file = process.argv[2] ?? 'lib'
const load = (name) => import(pathToFileURL(resolve(file, 'engine', `${name}.js`)).href)
const { IncrementalCompiler, editTouchesLabels } = await load('incremental')
const { HeapCheckpointCompiler } = await load('heap-checkpoints')
const { findPageBreaks, includePositions } = await load('checkpoint-boundaries')
const { extractPreamble } = await load('preamble-utils')
const { stripTexComments } = await load('tex-comments')
const out = {}
async function time(name, fn) {
  const times = []
  for (let i = 0; i < 18; i++) {
    const t = performance.now()
    await fn()
    times.push(performance.now() - t)
  }
  out[name] = +times
    .slice(3)
    .sort((a, b) => a - b)[7]
    .toFixed(4)
}
const engine = {
  supportsHeapCheckpoints: true,
  supportsSharedCheckpoints: true,
  supportsLineCheckpoints: true,
  buildCheckpoint: async () => ({ fmt: new Uint8Array([1]), headPdf: new Uint8Array([1]) }),
}
const pre = '\\documentclass{article}\n\\begin{document}\n'
const text = 'abc def '.repeat(131072),
  a = `A ${text}`,
  b = `B ${text}`
const many = '\\include{a}'.repeat(3000)
const comments = `${text.slice(0, 4096)}% example\n`.repeat(256)
const chapter = Array.from({ length: 800 }, (_, i) => `\\input{ch${i}}\n`).join('')
const main = pre + chapter
const f = new Map(Array.from({ length: 800 }, (_, i) => [`ch${i}.tex`, 'body']))
const hc = new HeapCheckpointCompiler(engine, { minHeadBytes: 0, maxCheckpoints: 16 })
const p = '\\usepackage{amsmath}\n'.repeat(8192) + pre
await time('suffix', () => editTouchesLabels(a, b))
await time('includes', () => includePositions(many))
await time('breaks', () => findPageBreaks(many))
await time('strip', () => stripTexComments(comments))
await time('plan', () => hc.armsForFullCompile(main, f))
await time('preamble', () => extractPreamble(p))
const inc = new IncrementalCompiler(engine, { minHeadBytes: 0, maxCheckpoints: 8 })
const head = `${pre}\\input{one}\n${'line\n\\clearpage\n'.repeat(8)}`
const files = new Map([
  ['one.tex', text],
  ['data.csv', '1,2,3\n'.repeat(500000)],
])
inc.noteFull(head, files)
const mem = () => {
  global.gc()
  global.gc()
  return process.memoryUsage().heapUsed
}
const before = mem()
for (let at = 0; at < 8; at++) await inc.prebuild(head, files, head.length - 16 * at)
out.count = inc.getRetentionStats().checkpointCount
out.keyRetained = mem() - before
if (out.count !== 8) throw Error('Expected eight distinct checkpoints')
await time('formatHit', () => inc.prebuild(head, files))
const { readResponseWithProgress } = await load('fetch-gz')
const n = 12 * 1024 * 1024
function response() {
  let at = 0
  const stream = new ReadableStream({
    pull(controller) {
      if (at >= n) {
        controller.close()
        return
      }
      const chunk = new Uint8Array(65536)
      chunk.fill(at / chunk.length)
      at += chunk.length
      controller.enqueue(chunk)
    },
  })
  return new Response(stream, { headers: { 'Content-Length': String(n) } })
}
async function download(onBytes) {
  const result = await readResponseWithProgress(response(), undefined, onBytes)
  if (result.length !== n || result[n - 1] !== 191) throw Error('Unexpected response bytes')
  return result
}
await time('download', () => download())
// Collect unreachable chunks just before assembly. Keep the returned view
// alive through the sample. This measures live buffers at a specific point.
global.gc()
global.gc()
const start = process.memoryUsage().arrayBuffers
const result = await download((received) => {
  if (received === n) global.gc()
})
out.downloadBuffers = process.memoryUsage().arrayBuffers - start
if (result[n - 1] !== 191) throw Error('Unexpected last byte')
console.log(JSON.stringify({ file, ...out }))

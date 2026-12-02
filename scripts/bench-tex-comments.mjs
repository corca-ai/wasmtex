#!/usr/bin/env node
// Directive-preparation microbenchmark, separate from engine/whole-compile timing.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { performance } from 'node:perf_hooks'
import { pathToFileURL } from 'node:url'

const modulePath = resolve(process.argv[2] ?? 'lib/engine/tex-comments.js')
const { stripTexComments } = await import(pathToFileURL(modulePath).href)
const source = {
  prose: 'Every function preserves the structure of its argument. Composition respects identity and associativity.\n\n'.repeat(12000),
  comments: 'Text with a \\% sign and % a line comment\n'.repeat(20000),
  backslashes: '\\'.repeat(200000) + 'x',
}
const cases = {}
let consumed = 0
for (const [name, text] of Object.entries(source)) {
  assert.equal(stripTexComments(text), text.replace(/(^|[^\\])((?:\\\\)*)%.*$/gm, '$1$2'))
  const samples = []
  for (let trial = 0; trial < 9; trial++) {
    const started = performance.now()
    for (let repeat = 0; repeat < 50; repeat++) consumed += stripTexComments(text).length
    const ms = (performance.now() - started) / 50
    if (trial > 1) samples.push(ms)
  }
  cases[name] = { units: text.length, msPerCall: [...samples].sort((a, b) => a - b)[3], samples }
}
console.log(JSON.stringify({ node: process.version, platform: process.platform, arch: process.arch,
  moduleSha256: createHash('sha256').update(readFileSync(modulePath)).digest('hex'), cases, consumed,
  scope: 'Comment removal only. No whole-compile latency or process memory claim.' }, null, 2))

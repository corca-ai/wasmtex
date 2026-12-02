#!/usr/bin/env node
// Initial project buffers must not remain owned by constructor configuration.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { setImmediate } from 'node:timers/promises'

assert.equal(typeof globalThis.gc, 'function', 'Run Node with --expose-gc')
const args = process.argv.slice(2)
const check = args.includes('--check')
const modulePath = resolve(args.find((arg) => arg !== '--check') ?? 'lib/headless.js')
const { WasmTexCompiler } = await import(pathToFileURL(modulePath).href)
const inputBytes = 64 * 2 ** 20
async function sample(stage) {
  for (let i = 0; i < 3; i++) {
    await setImmediate()
    globalThis.gc()
  }
  const { heapUsed, arrayBuffers, external, rss } = process.memoryUsage()
  return { stage, heapUsed, arrayBuffers, external, rss }
}
const samples = [await sample('before')]
const compiler = new WasmTexCompiler({
  files: {
    'main.tex': '\\documentclass{article}\\begin{document}Text\\end{document}',
    'image.bin': new Uint8Array(inputBytes).fill(7),
  },
})
samples.push(await sample('initial-input'))
compiler.setFile('image.bin', new Uint8Array([9]))
assert.deepEqual(compiler.getFile('image.bin'), new Uint8Array([9]))
samples.push(await sample('replaced-input'))
await compiler.loadProject({ 'main.tex': 'New project' })
assert.equal(compiler.getFile('image.bin'), null)
samples.push(await sample('replaced-project'))
compiler.dispose()
if (check) {
  assert.ok(samples[1].arrayBuffers - samples[0].arrayBuffers >= inputBytes,
    'The probe must initially retain the complete binary input')
  for (const sample of samples.slice(2)) {
    assert.ok(sample.arrayBuffers - samples[0].arrayBuffers < inputBytes / 4,
      `${sample.stage} still retains the obsolete ${inputBytes}-byte input`)
  }
}
console.log(JSON.stringify({
  node: process.version, platform: process.platform, arch: process.arch,
  moduleSha256: createHash('sha256').update(readFileSync(modulePath)).digest('hex'), inputBytes, samples,
  scope: 'Node SDK input retention after GC, without engine initialization. RSS is supplementary and allocator-dependent.' }, null, 2))

#!/usr/bin/env node
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { HeapCheckpointCompiler } from '../lib/engine/heap-checkpoints.js'
const folder = fileURLToPath(new URL('../verification/checkpoints/', import.meta.url))
const build = mkdtempSync(join(tmpdir(), 'wasmtex-lean-'))
const lean = process.env.LEAN ?? 'lean'
function run(args) {
  const result = spawnSync(lean, args, { cwd: folder, encoding: 'utf8', timeout: 120_000,
    env: { ...process.env, LEAN_PATH: build }, maxBuffer: 8 * 2 ** 20 })
  if (result.error || result.status !== 0)
    throw new Error(`${result.error ?? result.status}\n${result.stdout}\n${result.stderr}`)
  return result.stdout
}
try {
  const version = run(['--version'])
  assert.match(version, /version 4\.30\.0,/)
  const proof = run(['-o', join(build, 'Checkpoint.olean'), 'Checkpoint.lean'])
  process.stdout.write(proof)
  assert.doesNotMatch(proof, /sorryAx|warning:/)
  const wordProof = run(['WordBatch.lean'])
  process.stdout.write(wordProof)
  assert.doesNotMatch(wordProof, /sorryAx|warning:/)
  const heapProof = run(['-o', join(build, 'HeapPrefix.olean'), 'HeapPrefix.lean'])
  process.stdout.write(heapProof)
  assert.doesNotMatch(heapProof, /sorryAx|warning:/)
  const scanProof = run(['CheckpointScan.lean'])
  process.stdout.write(scanProof)
  assert.doesNotMatch(scanProof, /sorryAx|warning:/)
  const vectors = JSON.parse(run(['--run', 'Bridge.lean']))
  assert.ok(vectors.length > 1000)
  const engine = { supportsHeapCheckpoints: true, dropHeapCheckpoints: async () => {} }
  for (const row of vectors) {
    const source = String.fromCharCode(...row.source), target = String.fromCharCode(...row.target)
    const hc = new HeapCheckpointCompiler(engine, { minHeadBytes: 0 })
    hc.noteFull(source, new Map(), { success: true, pdf: new Uint8Array([1]),
      log: '', errors: [], compileTime: 0, synctex: null,
      heapCheckpoints: [{ id: 'proof', line: row.line, bytes: 1, ms: 0, inputs: [] }] })
    const actual = hc.previewCheckpointForEdit(target, new Map([['main.tex', target]]),
      'main.tex', target.length)
    assert.equal(actual, row.expected ? 'proof' : undefined, JSON.stringify(row))
  }
  console.log(`Lean reference agrees with the built SDK on ${vectors.length} UTF-16 cases`)
} finally {
  rmSync(build, { recursive: true, force: true })
}

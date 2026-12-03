#!/usr/bin/env node
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { HeapCheckpointCompiler } from '../lib/engine/heap-checkpoints.js'
import { stripTexComments } from '../lib/engine/tex-comments.js'
import { generateBiblatexBbl } from '../lib/headless.js'
const folder = fileURLToPath(new URL('../verification/checkpoints/', import.meta.url))
const build = mkdtempSync(join(tmpdir(), 'wasmtex-lean-'))
const lean = process.env.LEAN ?? 'lean'
// Keep every checked theorem within the documented kernel assumptions. A native
// decision tactic can emit its own axiom without a warning or sorryAx.
function kernelProof(output) {
  assert.doesNotMatch(output, /sorryAx|warning:/)
  const dependencies = [...output.matchAll(/depends on axioms:\s*\[([^\]]*)\]/g)]
  assert.ok(dependencies.length > 0 || output.includes('does not depend on any axioms'),
    'Missing Lean axiom dependency report')
  const allowed = new Set(['propext', 'Classical.choice', 'Quot.sound'])
  for (const [, names] of dependencies)
    for (const name of names.split(',').map(name => name.trim()).filter(Boolean))
      assert.ok(allowed.has(name), `Unexpected Lean axiom: ${name}`)
}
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
  kernelProof(proof)
  const wordProof = run(['WordBatch.lean'])
  process.stdout.write(wordProof)
  kernelProof(wordProof)
  const heapProof = run(['-o', join(build, 'HeapPrefix.olean'), 'HeapPrefix.lean'])
  process.stdout.write(heapProof)
  kernelProof(heapProof)
  const scanProof = run(['CheckpointScan.lean'])
  process.stdout.write(scanProof)
  kernelProof(scanProof)
  const commentProof = run(['-o', join(build, 'TexComments.olean'), 'TexComments.lean'])
  process.stdout.write(commentProof)
  kernelProof(commentProof)
  const comments = JSON.parse(run(['--run', 'TexCommentsBridge.lean']))
  assert.equal(comments.length, 7381)
  for (const row of comments) {
    const input = String.fromCharCode(...row.input)
    assert.equal(stripTexComments(input), String.fromCharCode(...row.output), JSON.stringify(row))
  }
  console.log(`Lean comment reference agrees with the built SDK on ${comments.length} UTF-16 cases`)
  const escapeProof = run(['-o', join(build, 'BblEscape.olean'), 'BblEscape.lean'])
  process.stdout.write(escapeProof)
  kernelProof(escapeProof)
  const escapes = JSON.parse(run(['--run', 'BblEscapeBridge.lean']))
  assert.equal(escapes.length, 9362)
  for (const row of escapes) {
    const input = String.fromCharCode(...row.input)
    const output = String.fromCharCode(...row.output)
    const key = row.key ? input : 'entry'
    const bbl = generateBiblatexBbl({ entries: [{ key, type: 'book',
      title: row.key ? 'title' : input, fields: {},
      location: { file: 'refs.bib', line: 1, column: 1 } }], citedKeys: [key] })
    assert.ok(bbl.includes(row.key ? `\\entry{${output}}{book}{}{}` : `\\field{title}{${output}}`),
      JSON.stringify(row))
  }
  console.log(`Lean BBL escaping reference agrees with the built SDK on ${escapes.length} UTF-16 cases`)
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

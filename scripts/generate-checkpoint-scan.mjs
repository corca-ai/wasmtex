#!/usr/bin/env node
import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import wabtFactory from 'wabt'

const wat = new URL('../wasm-build/checkpoint-scan.wat', import.meta.url)
const js = new URL('../wasm-build/checkpoint-scan.js', import.meta.url)
const wabt = await wabtFactory()
const module = wabt.parseWat('checkpoint-scan.wat', await readFile(wat, 'utf8'), { simd: true })
try {
  module.validate({ simd: true })
  const { buffer } = module.toBinary({ canonicalize_lebs: true, write_debug_names: false })
  assert.ok(WebAssembly.validate(buffer))
  const source = await readFile(js, 'utf8')
  const pattern = /var binary = new Uint8Array\(\[[\d, ]*\]\);/g
  assert.equal([...source.matchAll(pattern)].length, 1)
  const generated = source.replace(pattern, `var binary = new Uint8Array([${[...buffer].join(', ')}]);`)
  if (process.argv.includes('--write')) await writeFile(js, generated)
  else assert.equal(source, generated, 'Stale embedded scanner; run npm run check:checkpoint-scan -- --write')
  console.log(`Exact checkpoint-scan WAT/binary correspondence: ${buffer.length} bytes`)
} finally {
  module.destroy()
}

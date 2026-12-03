#!/usr/bin/env node
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const folder = join(root, 'verification/checkpoints')
const target = join(root, 'verification/rerun-contract.json')
const jar = process.env.TLA2TOOLS_JAR
assert.ok(jar, 'Set TLA2TOOLS_JAR to the pinned TLC jar; see docs/formal-verification.md')
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
assert.equal(hash(readFileSync(jar)),
  '71c10e61d3ffe3b55549a9915142f5e2da106449d83119ee5418524ac719aae7')
assert.ok(process.argv.slice(2).every(arg => arg === '--write'), 'Only --write is supported')

const stateKey = state => JSON.stringify([state.count, state.last.trace, state.last.aux])
const inputKey = input => JSON.stringify([
  input.kind, input.source.trace, input.source.aux, input.requested, input.changed,
])

function compact(raw) {
  const inputs = raw.inputs.toSorted((a, b) => inputKey(a) < inputKey(b) ? -1 :
    inputKey(a) > inputKey(b) ? 1 : 0)
  const rows = new Map()
  for (const row of raw.rows) {
    const key = `${stateKey(row.before)}:${inputKey(row.input)}`
    assert.ok(!rows.has(key), `Duplicate model transition: ${key}`)
    rows.set(key, row.result)
  }
  const states = [raw.initial]
  const ids = new Map([[stateKey(raw.initial), 0]])
  const transitions = []
  for (const state of states) {
    const outgoing = inputs.map(input => {
      const result = rows.get(`${stateKey(state)}:${inputKey(input)}`)
      assert.ok(result, 'Incomplete model transition table')
      const nextKey = stateKey(result.after)
      if (!ids.has(nextKey)) {
        ids.set(nextKey, states.length)
        states.push(result.after)
      }
      return [ids.get(nextKey), result.decision]
    })
    transitions.push(outgoing)
  }
  return { inputs, model: { limit: raw.limit, states: states.map(stateKey), transitions } }
}

const temporary = mkdtempSync(join(tmpdir(), 'wasmtex-rerun-contract-'))
try {
  const models = []
  let inputs
  for (const limit of [0, 1, 3, 5]) {
    const output = join(temporary, `${limit}.json`)
    const config = join(temporary, `${limit}.cfg`)
    writeFileSync(config, `SPECIFICATION Spec
CONSTANTS MaxReruns = ${limit}
          OutputFile = ${JSON.stringify(output)}
INVARIANTS TypeOK NoFalseNoProgress ResetStartsFresh BudgetRespected StoppedStateKept
CHECK_DEADLOCK FALSE
POSTCONDITION Export
`)
    const result = spawnSync(process.env.JAVA ?? 'java', [
      '-XX:+UseParallelGC', '-cp', resolve(jar), 'tlc2.TLC', '-noGenerateSpecTE',
      '-workers', '1', '-metadir', join(temporary, `states-${limit}`),
      '-config', config, 'RerunContract.tla',
    ], { cwd: folder, encoding: 'utf8', timeout: 120_000, maxBuffer: 8 * 2 ** 20 })
    const log = `${result.stdout ?? ''}${result.stderr ?? ''}`
    if (result.error || result.status !== 0 ||
        !log.includes('Model checking completed. No error has been found.'))
      throw new Error(`Rerun contract ${limit}: ${result.error ?? result.status}\n${log}`)
    const table = compact(JSON.parse(readFileSync(output, 'utf8')))
    assert.equal(table.model.limit, limit)
    if (inputs) assert.deepEqual(table.inputs, inputs)
    inputs = table.inputs
    models.push(table.model)
    console.log(`TLC rerun limit ${limit}: ${table.model.states.length} reachable controller states, ` +
      `${table.model.transitions.length * inputs.length} transitions`)
  }
  const sources = Object.fromEntries(['RerunPolicy.tla', 'RerunContract.tla'].map(name =>
    [name, hash(readFileSync(join(folder, name)))]))
  // One transition row per line keeps generated diffs bounded and reviewable.
  const data = { sources, inputs, models }
  const bytes = JSON.stringify(data, null, 2)
    .replace(/\[\n\s+(\d+),\n\s+("[a-z-]+")\n\s+\]/g, '[$1, $2]')
    .replace(/\[\n((?:\s+\[\d+, "[a-z-]+"\],?\n)+)\s+\]/g,
      (_, rows) => `[${rows.trim().split('\n').map(line => line.trim()).join(' ')}]`) + '\n'
  if (process.argv.includes('--write')) writeFileSync(target, bytes)
  else assert.equal(readFileSync(target, 'utf8'), bytes,
    'Rerun contract drift: run this command with --write and review the model change')
  console.log(`TLC implementation oracle ${process.argv.includes('--write') ? 'written' : 'verified'}`)
} finally {
  rmSync(temporary, { recursive: true, force: true })
}

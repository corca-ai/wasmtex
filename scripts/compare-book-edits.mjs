#!/usr/bin/env node
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
const paths = process.argv.slice(2)
assert.ok(paths.length >= 2, 'Pass at least two book report.json paths')
const reports = await Promise.all(paths.map(async path => JSON.parse(await readFile(path, 'utf8'))))
const baseline = reports[0]
for (const [index, report] of reports.entries()) {
  for (const key of ['engine', 'year', 'mirror', 'inputs', 'mainFile', 'editPath', 'from', 'to', 'repetitions', 'checkpointCount', 'checkpointMiB'])
    assert.deepEqual(report[key], baseline[key], `${paths[index]}: changed ${key}`)
  assert.equal(report.runs.length, report.repetitions + 1, 'Incomplete book run')
  for (const [stage, row] of report.runs.entries()) {
    for (const key of ['typesetHash', 'outputs', 'errors'])
      assert.deepEqual(row[key], baseline.runs[stage][key], `${paths[index]} stage ${stage}: changed ${key}`)
    assert.ok(row.passes.length && row.passes.every(pass => pass.success), 'Failed engine pass')
    if (stage > 0) assert.equal(row.upstreamMisses.length, 0, 'Warm upstream miss')
  }
}
console.log(`Preserved PDF/auxiliary/diagnostic output across ${reports.length} complete book runs`)

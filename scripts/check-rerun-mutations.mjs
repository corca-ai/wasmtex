#!/usr/bin/env node
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { checkRerunConformance, RerunConformanceError } from './lib/rerun-conformance.mjs'

export const mutations = [
  ['reset-retains-count', 'reset(): void {\n    this.count = 0', 'reset(): void {'],
  ['reset-retains-evidence', 'this.count = 0\n    this.lastSignature = null', 'this.count = 0'],
  ['clean-retains-count', 'this.count = 0\n      this.lastSignature = null', 'this.lastSignature = null'],
  ['clean-retains-evidence', 'this.count = 0\n      this.lastSignature = null', 'this.count = 0'],
  ['limit-off-by-one', 'this.count >= this.maxReruns', 'this.count > this.maxReruns'],
  ['limit-removed', 'this.count >= this.maxReruns', 'false'],
  ['wrong-stop-reason', "stopped: 'limit'", "stopped: 'no-progress'"],
  ['unknown-counts-as-equal', 'this.lastSignature !== null && ', ''],
  ['unknown-retains-old-evidence', 'this.lastSignature = signature',
    'this.lastSignature = signature ?? this.lastSignature'],
  ['auxiliary-request-ignored', '!needsRerun(log) && !auxiliaryChanged', '!needsRerun(log)'],
  ['auxiliary-change-cannot-progress', '!auxiliaryChanged && this.lastSignature', 'this.lastSignature'],
  ['progress-not-counted', 'this.count++', '/* omitted increment */'],
  ['progress-evidence-not-kept', 'this.lastSignature = signature', '/* omitted evidence */'],
  ['default-limit-changed', 'private maxReruns = 5', 'private maxReruns = 4'],
  ['colliding-fingerprint', "return content ?? ''", `let hash = 0
    for (const unit of (content ?? '').split('')) hash = (hash * 31 + unit.charCodeAt(0)) | 0
    return String(hash)`],
]

export function mutate(source, [name, before, after]) {
  assert.equal(source.split(before).length - 1, 1, `Mutation ${name} must match exactly once`)
  return source.replace(before, after)
}

async function load(source) {
  const javascript = stripTypeScriptTypes(source, { mode: 'transform' })
  return import(`data:text/javascript;base64,${Buffer.from(javascript).toString('base64')}`)
}

function check(module) {
  return checkRerunConformance(limit => limit === 5
    ? new module.RerunController() : new module.RerunController(limit), module.signatureOf)
}

async function main() {
  const source = readFileSync(new URL('../src/engine/rerun-controller.ts', import.meta.url), 'utf8')
  const baseline = check(await load(source))
  const built = check(await import('../lib/engine/rerun-controller.js'))
  assert.deepEqual(baseline, built)
  console.log(JSON.stringify({ sourceAndBuilt: baseline }))
  for (const mutation of mutations) {
    // Import must succeed first: a syntax/type-erasure failure is not a killed mutant.
    const module = await load(mutate(source, mutation))
    let counterexample
    assert.throws(() => check(module), error => {
      if (!(error instanceof RerunConformanceError)) return false
      counterexample = { limit: error.limit, calls: error.trace.length, trace: error.trace }
      return true
    }, `Surviving rerun mutation: ${mutation[0]}`)
    console.log(JSON.stringify({ killed: mutation[0], counterexample }))
  }
  console.log(`Rejected all ${mutations.length} semantic mutations; source and built SDK conform`)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main()

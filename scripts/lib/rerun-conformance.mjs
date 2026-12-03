import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

const root = new URL('../../verification/', import.meta.url)
const contract = JSON.parse(readFileSync(new URL('rerun-contract.json', root), 'utf8'))
assert.ok(contract.inputs.length > 0, 'Empty model input alphabet')
assert.deepEqual(contract.models.map(model => model.limit), [0, 1, 3, 5], 'Missing model limits')
for (const [name, expected] of Object.entries(contract.sources)) {
  const actual = createHash('sha256')
    .update(readFileSync(new URL(`checkpoints/${name}`, root))).digest('hex')
  assert.equal(actual, expected, 'TLA model changed: regenerate and check the rerun contract')
}
const outputs = {
  running: { rerun: true },
  converged: { rerun: false },
  limit: { rerun: false, stopped: 'limit' },
  'no-progress': { rerun: false, stopped: 'no-progress' },
  reset: undefined,
}

// Shortest input words that reach each model state. No implementation fields
// are read: all setup and observation use decide/reset at the public boundary.
function accessSequences(model) {
  const paths = new Map([[0, []]])
  for (const [state, path] of paths) {
    assert.equal(model.transitions[state].length, contract.inputs.length)
    for (const [input, [next, output]] of model.transitions[state].entries()) {
      assert.ok(Number.isInteger(next) && next >= 0 && next < model.states.length)
      assert.ok(Object.hasOwn(outputs, output))
      if (!paths.has(next)) paths.set(next, [...path, input])
    }
  }
  assert.equal(paths.size, model.states.length, 'Unreachable states in the generated contract')
  return paths
}

// Find a shortest observable distinction between two states. Null means their
// future outputs agree for this finite model, so no suffix can distinguish them.
function distinguish(model, left, right) {
  const queue = [[left, right, []]]
  const seen = new Set([`${left}:${right}`])
  for (const [a, b, prefix] of queue) {
    for (let input = 0; input < contract.inputs.length; input++) {
      const [nextA, outputA] = model.transitions[a][input]
      const [nextB, outputB] = model.transitions[b][input]
      const word = [...prefix, input]
      if (outputA !== outputB) return word
      const key = `${nextA}:${nextB}`
      if (nextA !== nextB && !seen.has(key)) {
        seen.add(key)
        queue.push([nextA, nextB, word])
      }
    }
  }
  return null
}

function observations(model, state, word) {
  return word.map(input => {
    const [next, output] = model.transitions[state][input]
    state = next
    return output
  }).join(',')
}

function characterization(model) {
  const candidates = new Map()
  const pairs = []
  for (let left = 0; left < model.states.length; left++) {
    for (let right = left + 1; right < model.states.length; right++) {
      const word = distinguish(model, left, right)
      if (word === null) continue
      pairs.push([left, right])
      candidates.set(word.join(','), word)
    }
  }
  const uncovered = new Set(pairs.map((_, index) => index))
  const choices = [...candidates.values()].map(word => {
    const outcomes = model.states.map((_, state) => observations(model, state, word))
    const covered = pairs.flatMap(([a, b], index) => outcomes[a] !== outcomes[b] ? [index] : [])
    return { word, covered }
  })
  const selected = [[]] // Also check each transition without any following calls.
  while (uncovered.size) {
    let best
    let gain = 0
    for (const choice of choices) {
      const count = choice.covered.filter(pair => uncovered.has(pair)).length
      if (count > gain) { best = choice; gain = count }
    }
    assert.ok(best, 'Missing characterization for an observably distinct pair of states')
    selected.push(best.word)
    for (const pair of best.covered) uncovered.delete(pair)
  }
  return selected
}

function makePlan(model) {
  const paths = accessSequences(model)
  const suffixes = characterization(model)
  const unique = new Map()
  const add = word => unique.set(word.join(','), word)
  for (const suffix of suffixes) add(suffix)
  for (const path of paths.values()) {
    for (let input = 0; input < contract.inputs.length; input++) {
      for (const suffix of suffixes) add([...path, input, ...suffix])
    }
  }
  const traces = [...unique.values()].sort((a, b) => a.length - b.length)
  return { model, suffixes, traces }
}
const plans = contract.models.map(makePlan)

export class RerunConformanceError extends Error {
  constructor(limit, trace, cause) {
    super(`Rerun contract mismatch (limit=${limit}): ${JSON.stringify(trace)}`, { cause })
    this.name = 'RerunConformanceError'
    this.limit = limit
    this.trace = trace
  }
}

function replay(controller, signatureOf, model, trace) {
  let state = 0
  for (let index = 0; index < trace.length; index++) {
    const action = trace[index]
    const input = contract.inputs[action]
    const [next, expected] = model.transitions[state][action]
    try {
      if (input.kind === 'reset') controller.reset()
      else {
        const signature = input.source.trace === 'unknown' ? null :
          signatureOf(JSON.stringify([input.source.trace, input.source.aux]))
        const log = input.requested ? 'Rerun to get cross-references right' : 'Output written.'
        assert.deepEqual(controller.decide(log, signature, input.changed), outputs[expected])
      }
    } catch (cause) {
      throw new RerunConformanceError(model.limit,
        trace.slice(0, index + 1).map(action => contract.inputs[action]), cause)
    }
    state = next
  }
}

/** Transition cover followed by distinguishing suffixes, not private-state inspection.
 * This finite suite does not prove conformance for arbitrary hidden implementation states.
 */
export function checkRerunConformance(create, signatureOf) {
  return plans.map(({ model, suffixes, traces }) => {
    let calls = 0
    for (const trace of traces) {
      replay(create(model.limit), signatureOf, model, trace)
      calls += trace.length
    }
    return { limit: model.limit, states: model.states.length,
      transitions: model.states.length * contract.inputs.length,
      suffixes: suffixes.length, traces: traces.length, calls }
  })
}

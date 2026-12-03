import { describe, expect, it } from 'vitest'
import { checkRerunConformance } from '../../scripts/lib/rerun-conformance.mjs'
import { needsRerun, RerunController, signatureOf } from './rerun-controller'

describe('rerun contract', () => {
  it('recognizes the supported engine and bibliography rerun messages', () => {
    for (const message of [
      'Rerun to get cross-references right',
      'Rerun to get citations correct',
      'Rerun to get outlines right',
      'Rerun LaTeX',
      'Please rerun LaTeX',
      'Label(s) may have changed. Rerun',
      'Please (re)run Biber',
      'Please (re)run BibTeX',
    ]) {
      expect(needsRerun(`Package warning: ${message}.\n`), message).toBe(true)
    }
    expect(needsRerun('Output written to main.pdf (1 page).\n')).toBe(false)
    expect(needsRerun('')).toBe(false)
  })

  it('conforms to the TLC transition and state-distinguishing sequences across resets and reuse', () => {
    checkRerunConformance(
      (limit) => (limit === 5 ? new RerunController() : new RerunController(limit)),
      signatureOf,
    )
  })

  it('preserves exact supplied evidence, including empty text and UTF-16 units', () => {
    for (const source of ['', 'Aa', 'BB', '\0', '\ud800', '\udc00', '\ud800\udc00']) {
      expect(signatureOf(source)).toBe(source)
    }
    expect(signatureOf(undefined)).toBe('')
  })
})

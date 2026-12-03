/** Whether the compile log asks for another LaTeX pass (cross-refs / bib). */
export function needsRerun(log: string): boolean {
  return (
    log.includes('Rerun to get cross-references right') ||
    log.includes('Rerun to get citations correct') ||
    log.includes('Rerun to get outlines right') ||
    log.includes('Rerun LaTeX') ||
    log.includes('Please rerun LaTeX') ||
    log.includes('Label(s) may have changed. Rerun') ||
    log.includes('Please (re)run Biber') ||
    log.includes('Please (re)run BibTeX')
  )
}

export interface RerunDecision {
  rerun: boolean
  /** When we decline to rerun despite the log asking: why we stopped. */
  stopped?: 'limit' | 'no-progress'
}

/**
 * Decides whether to auto-rerun the LaTeX compile to resolve cross-references,
 * and — crucially — guarantees termination. It caps the number of reruns and
 * detects non-convergence: if the supplied cross-reference state (`.aux` /
 * semantic trace) stops changing while the log still asks for a rerun, the
 * document is oscillating or stuck, so we stop instead of thrashing.
 */
export class RerunController {
  private count = 0
  private lastSignature: string | null = null

  constructor(private maxReruns = 5) {}

  /** Reset between user edits (a fresh document state). */
  reset(): void {
    this.count = 0
    this.lastSignature = null
  }

  /**
   * @param log        the compile log for the just-finished pass
   * @param signature  exact cross-reference state evidence, or null when incomplete; use
   *                   {@link signatureOf} if you only have the raw content
   */
  decide(log: string, signature: string | null, auxiliaryChanged = false): RerunDecision {
    if (!needsRerun(log) && !auxiliaryChanged) {
      // Converged: clear the no-progress baseline. The signature of a pass that did NOT
      // ask for a rerun must not seed it, or a later genuine rerun whose signature happens
      // to match this converged one would be wrongly declined as "no-progress".
      this.count = 0
      this.lastSignature = null
      return { rerun: false }
    }
    if (this.count >= this.maxReruns) return { rerun: false, stopped: 'limit' }
    if (!auxiliaryChanged && this.lastSignature !== null && signature === this.lastSignature) {
      return { rerun: false, stopped: 'no-progress' }
    }
    this.count++
    this.lastSignature = signature
    return { rerun: true }
  }
}

/** Keep exact state evidence: a fingerprint collision cannot establish no progress. */
export function signatureOf(content: string | undefined): string {
  return content ?? ''
}

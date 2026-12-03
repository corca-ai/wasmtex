interface Controller {
  reset(): void
  decide(log: string, signature: string | null, auxiliaryChanged?: boolean): {
    rerun: boolean
    stopped?: 'limit' | 'no-progress'
  }
}
export class RerunConformanceError extends Error {
  limit: number
  trace: unknown[]
}
export function checkRerunConformance(
  create: (limit: number) => Controller,
  signatureOf: (content: string | undefined) => string,
): { limit: number; states: number; transitions: number; suffixes: number; traces: number; calls: number }[]

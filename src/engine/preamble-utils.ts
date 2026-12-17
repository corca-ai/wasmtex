import { activeCommands } from './tex-comments'

export interface PreambleSplit {
  /** Everything before \begin{document} */
  preamble: string
  /** Everything from \begin{document} onwards (inclusive) */
  body: string
  /** Number of lines in the preamble portion */
  preambleLineCount: number
}

/** Locate the first active document marker without allocating a line array. */
export function documentStart(source: string): number {
  let at = -1
  activeCommands(source, /%|\\begin\{document\}/g, (m) => {
    at = m.index
    return false
  })
  return at
}

/** Split TeX source into preamble and body at the first document marker. */
export function extractPreamble(texSource: string): PreambleSplit | null {
  const idx = documentStart(texSource)
  if (idx < 0) return null
  const preamble = texSource.slice(0, idx)
  let preambleLineCount = 1
  for (let at = preamble.indexOf('\n'); at >= 0; at = preamble.indexOf('\n', at + 1))
    preambleLineCount++
  return { preamble, body: texSource.slice(idx), preambleLineCount }
}

/**
 * Simple string hash (djb2 variant). Returns a base-36 string.
 * Used to detect preamble changes without comparing full text.
 */
export function simpleHash(str: string): string {
  let h = 0
  for (let i = 0; i < str.length; i++) {
    h = ((h << 5) - h + str.charCodeAt(i)) | 0
  }
  return h.toString(36)
}

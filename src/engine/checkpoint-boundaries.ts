/**
 * Pure helpers for choosing where to place a mid-document checkpoint (#55).
 *
 * A checkpoint may only sit at an EXISTING page break (`\clearpage` / `\newpage` /
 * `\cleardoublepage`): those are the points where dumping mid-document keeps the head's
 * pagination byte-identical to a full compile. (Dumping mid-page would force a spurious
 * page break.) On an edit we reuse the latest such boundary that lies before the first
 * changed character — so the head text is provably unchanged and its checkpoint valid.
 */

import { activeCommands } from './tex-comments'

/** UTF-16 offsets just after explicit page breaks, including complete includes. */
export function findPageBreaks(source: string): number[] {
  const out: number[] = []
  activeCommands(
    source,
    /%|\\(?:clearpage|cleardoublepage|newpage)\b|\\include[ \t]*\{[^{}%\r\n]+\}/g,
    (m) => {
      out.push(m.index + m[0].length)
      return true
    },
  )
  return out
}

/** First active command offset per literal input name, without the .tex suffix. */
export function includePositions(source: string): Map<string, number> {
  const out = new Map<string, number>()
  activeCommands(source, /%|\\(?:include|input|subfile)[ \t]*\{([^{}%\r\n]+)\}/g, (m) => {
    const name = m[1]!.trim().replace(/\.tex$/, '')
    if (!out.has(name)) out.set(name, m.index)
    return true
  })
  return out
}

/** First index at which `a` and `b` differ; if one is a prefix of the other, the
 *  shorter length. Equal strings return their length. */
export function firstDifference(a: string, b: string): number {
  if (a === b) return a.length
  const n = Math.min(a.length, b.length)
  let i = 0
  // Skip identical spans with native string comparison before locating the
  // exact UTF-16 offset within the first different block.
  const block = 4096
  while (i + block <= n && a.slice(i, i + block) === b.slice(i, i + block)) i += block
  while (i < n && a.charCodeAt(i) === b.charCodeAt(i)) i++
  return i
}

/**
 * Pick the best checkpoint boundary for an edit: the latest page break at or before
 * `editOffset`, but no earlier than `minHead` bytes in (too-early checkpoints save
 * little). Returns null when no boundary qualifies (→ caller does a full compile).
 */
export function chooseBoundary(
  boundaries: number[],
  editOffset: number,
  minHead = 0,
): number | null {
  let best: number | null = null
  for (const b of boundaries) {
    if (b <= editOffset && b >= minHead) {
      if (best === null || b > best) best = b
    }
  }
  return best
}

/** Split `source` at `offset` into the checkpoint head (ending at the page break) and
 *  the tail to typeset from the checkpoint. */
export function splitAtBoundary(
  source: string,
  offset: number,
): { headText: string; tailText: string } {
  return { headText: source.slice(0, offset), tailText: source.slice(offset) }
}

/** djb2 hash (base-36), matching the worker's preamble-hash, for keying checkpoints
 *  by head content. */
export function hashString(str: string): string {
  let h = 0
  for (let i = 0; i < str.length; i++) {
    h = ((h << 5) - h + str.charCodeAt(i)) | 0
  }
  return (h >>> 0).toString(36)
}

// In V8 a short slice can retain an entire obsolete version of a long document.
// Join two nonempty pieces to materialize small heads. Bound the copy cost and
// keep the exact UTF-16 units, including unpaired surrogates.
export function capturedPrefix(text: string, end: number): string {
  if (text.length >= 256 * 1024 && end > 1 && end <= 64 * 1024)
    return [text.slice(0, end - 1), text[end - 1]].join('')
  return text.slice(0, end)
}

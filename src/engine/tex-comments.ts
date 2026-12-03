/** Strip TeX line comments while preserving line endings and escaped percents. */
export function stripTexComments(source: string): string {
  // Most chapter bodies have no comments. Keep that common case allocation-free.
  if (!source.includes('%')) return source
  let result = ''
  let kept = 0
  let escaped = false
  for (let cursor = 0; cursor < source.length; cursor++) {
    const ch = source[cursor]!
    if (ch === '\\') {
      escaped = !escaped
      continue
    }
    if (ch === '%' && !escaped) {
      result += source.slice(kept, cursor)
      do {
        cursor++
      } while (cursor < source.length && !isLineEnd(source[cursor]!))
      kept = cursor
    }
    escaped = false
  }
  return result + source.slice(kept)
}

function isLineEnd(ch: string): boolean {
  return ch === '\n' || ch === '\r' || ch === '\u2028' || ch === '\u2029'
}

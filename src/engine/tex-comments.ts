/** A percent following an even number of backslashes starts a comment. */
function escapedAt(source: string, at: number): boolean {
  let i = at
  while (i > 0 && source.charCodeAt(i - 1) === 92) i--
  return (at - i) % 2 === 1
}

/** Strip TeX line comments while preserving line endings and escaped percents. */
export function stripTexComments(source: string): string {
  let percent = source.indexOf('%')
  if (percent < 0) return source
  const lineEnd = /[\r\n\u2028\u2029]/g
  let result = ''
  let kept = 0
  while (percent >= 0) {
    if (escapedAt(source, percent)) {
      percent = source.indexOf('%', percent + 1)
      continue
    }
    result += source.slice(kept, percent)
    lineEnd.lastIndex = percent + 1
    const end = lineEnd.exec(source)
    if (!end) return result
    kept = end.index
    percent = source.indexOf('%', kept + 1)
  }
  return kept ? result + source.slice(kept) : source
}

// Scan comments and commands in source order. Skip the entire comment before
// looking for another command, even when the comment has an unclosed brace.
export function activeCommands(
  source: string,
  pattern: RegExp,
  visit: (m: RegExpExecArray) => boolean,
) {
  const end = /[\r\n]/g
  for (let m = pattern.exec(source); m; m = pattern.exec(source)) {
    if (escapedAt(source, m.index)) continue
    if (m[0] !== '%') {
      if (!visit(m)) return
      continue
    }
    end.lastIndex = pattern.lastIndex
    if (!end.test(source)) return
    pattern.lastIndex = end.lastIndex
  }
}

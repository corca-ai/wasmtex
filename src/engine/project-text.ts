import type { VirtualFS } from '../fs/virtual-fs'

// Only maps created here may be shared with an asynchronous checkpoint reader.
// Standalone compiler callers can edit their own maps after noteFull returns.
const owned = new WeakSet<Map<string, string>>()
const current = new WeakMap<VirtualFS, Map<string, string>>()

/** Internal immutable view, replaced on the first VFS mutation after publication. */
export function projectText(fs: VirtualFS): Map<string, string> {
  const cached = current.get(fs)
  if (cached) return cached
  const files = new Map<string, string>()
  for (const path of fs.listFiles()) {
    if (!path.endsWith('.tex')) continue
    const content = fs.readFile(path)
    if (typeof content === 'string') files.set(path, content)
  }
  owned.add(files)
  current.set(fs, files)
  const unsubscribe = fs.onChange(() => {
    unsubscribe()
    current.delete(fs)
  })
  return files
}

export function snapshotWithMain(
  files: Map<string, string>,
  main: string,
  source: string,
): Map<string, string> {
  if (owned.has(files) && files.get(main) === source) return files
  const snapshot = new Map(files)
  snapshot.set(main, source)
  return snapshot
}

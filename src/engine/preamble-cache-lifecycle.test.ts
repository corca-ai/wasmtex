import { describe, expect, it } from 'vitest'
import { MemoryBinaryStore } from './persistent-cache'
import { PreambleSnapshotCache } from './preamble-cache'

class PausedWriteStore extends MemoryBinaryStore {
  private notifyWriting!: () => void
  readonly writing = new Promise<void>((resolve) => {
    this.notifyWriting = resolve
  })
  release!: () => void
  private gate = new Promise<void>((resolve) => {
    this.release = resolve
  })

  constructor(private suffix = '\0') {
    super()
  }

  pause(suffix: string): void {
    this.suffix = suffix
  }

  override async set(key: string, value: ArrayBuffer): Promise<void> {
    if (key.endsWith(this.suffix)) {
      this.suffix = '\0'
      this.notifyWriting()
      await this.gate
    }
    await super.set(key, value)
  }
}

const key = 'a'.repeat(64)
const snapshot = {
  key,
  workerHash: 'worker-hash',
  format: Uint8Array.of(1, 2, 3).buffer,
  inputFiles: [],
  projectDependencies: [],
}

// Drain operations that only await the synchronous in-memory store. A blocked
// operation still waits on its explicit gate; there are no timer deadlines.
const drainStore = () => new Promise<void>((resolve) => setImmediate(resolve))

describe('preamble cache operation ordering', () => {
  it('clears a preceding save even when its format write is still pending', async () => {
    const store = new PausedWriteStore(':fmt')
    const cache = new PreambleSnapshotCache({ store })
    const saving = cache.save(snapshot)
    await store.writing
    const clearing = cache.clear()
    await drainStore()
    store.release()
    await Promise.all([saving, clearing])
    expect(await store.keys()).toEqual([])
    await expect(cache.load(key)).resolves.toBeNull()
  })

  it('does not let a load restore its recency index after clear', async () => {
    const store = new PausedWriteStore()
    const cache = new PreambleSnapshotCache({ store })
    await cache.save(snapshot)
    store.pause(':index')
    const loading = cache.load(key)
    await store.writing
    const clearing = cache.clear()
    await drainStore()
    store.release()
    await Promise.all([loading, clearing])
    expect(await store.keys()).toEqual([])
  })
})

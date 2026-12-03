import { expect, test } from '@playwright/test'

for (const operation of ['set', 'delete'] as const) {
  test(`persistent storage rejects a ${operation} whose request succeeds but transaction aborts`, async ({ page }) => {
    await page.route('**/cache-storage-abort.html', route => route.fulfill({
      contentType: 'text/html', body: '<!doctype html><title>Cache storage abort</title>',
    }))
    await page.goto('/cache-storage-abort.html')
    const result = await page.evaluate(async operation => {
      const { IndexedDbBinaryStore } = await import('/src/engine/persistent-cache.ts')
      const name = `wasmtex-cache-abort-${crypto.randomUUID()}`
      const store = new IndexedDbBinaryStore(name)
      await store.set('key', new Uint8Array([1]).buffer)
      const method = operation === 'set' ? 'put' : 'delete'
      const original = IDBObjectStore.prototype[method]
      let requestSucceeded = false
      // Abort the actual browser transaction after the request succeeds. This
      // reproduces the commit-failure boundary without replacing storage.
      IDBObjectStore.prototype[method] = function (...args) {
        const request = Reflect.apply(original, this, args)
        if (this.transaction.db.name === name) {
          request.addEventListener('success', () => {
            requestSucceeded = true
            this.transaction.abort()
          }, { once: true })
        }
        return request
      }
      let outcome = 'resolved'
      try {
        if (operation === 'set') await store.set('key', new Uint8Array([2]).buffer)
        else await store.delete('key')
      } catch (error) {
        outcome = (error as DOMException).name
      } finally {
        IDBObjectStore.prototype[method] = original
      }
      const retained = Array.from(new Uint8Array((await store.get('key'))!))
      await store.set('key', new Uint8Array([3]).buffer)
      const recovered = Array.from(new Uint8Array((await store.get('key'))!))
      await new Promise<void>((resolve, reject) => {
        const request = indexedDB.deleteDatabase(name)
        request.onsuccess = () => resolve()
        request.onerror = () => reject(request.error)
      })
      return { requestSucceeded, outcome, retained, recovered }
    }, operation)
    expect(result).toEqual({ requestSucceeded: true, outcome: 'AbortError', retained: [1], recovered: [3] })
  })
}

test('persistent storage releases a deleted database and opens a fresh connection', async ({ page }) => {
  await page.route('**/cache-storage-lifecycle.html', route => route.fulfill({
    contentType: 'text/html', body: '<!doctype html><title>Cache storage lifecycle</title>',
  }))
  await page.goto('/cache-storage-lifecycle.html')
  const result = await page.evaluate(async () => {
    const { IndexedDbBinaryStore } = await import('/src/engine/persistent-cache.ts')
    const name = `wasmtex-cache-lifecycle-${crypto.randomUUID()}`
    const store = new IndexedDbBinaryStore(name)
    const remove = () => new Promise<string>((resolve, reject) => {
      const request = indexedDB.deleteDatabase(name)
      request.onsuccess = () => resolve('deleted')
      request.onblocked = () => resolve('blocked')
      request.onerror = () => reject(request.error)
    })
    await store.set('key', new Uint8Array([1, 2, 3]).buffer)
    const deletion = await remove()
    if (deletion !== 'deleted') return { deletion }
    const missing = await store.get('key')
    await store.set('key', new Uint8Array([4, 5]).buffer)
    const bytes = Array.from(new Uint8Array((await store.get('key'))!))
    return { deletion, missing, bytes, cleanup: await remove() }
  })
  expect(result).toEqual({ deletion: 'deleted', missing: null, bytes: [4, 5], cleanup: 'deleted' })
})

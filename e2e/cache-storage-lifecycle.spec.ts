import { expect, test } from '@playwright/test'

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

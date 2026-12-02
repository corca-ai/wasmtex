import { expect, test } from '@playwright/test'
import type { WasmTex } from '../src/wasmtex'

type ProbeScope = typeof globalThis & {
  inputOwnership: { component: WasmTex; input: WeakRef<Uint8Array> }
}

test('the editor releases replaced constructor input buffers', async ({ page }) => {
  await page.route('**/editor-input-ownership.html', route => route.fulfill({
    contentType: 'text/html',
    body: '<!doctype html><title>Editor input ownership</title><div id="editor" style="height:400px"></div><div id="preview"></div>',
  }))
  await page.goto('/editor-input-ownership.html')
  await page.evaluate(async () => {
    const { WasmTex } = await import('/src/wasmtex.ts')
    const { configureMonacoWorkers } = await import('/src/editor/workers.ts')
    configureMonacoWorkers()
    const bytes = new Uint8Array(64 * 2 ** 20).fill(7)
    const component = new WasmTex('#editor', '#preview', {
      files: { 'main.tex': 'Original source', 'image.bin': bytes }, serviceWorker: false,
    })
    ;(globalThis as ProbeScope).inputOwnership = { component, input: new WeakRef(bytes) }
  })
  const session = await page.context().newCDPSession(page)
  try {
    await session.send('HeapProfiler.collectGarbage')
    expect(await page.evaluate(() => (globalThis as ProbeScope).inputOwnership.input.deref()?.byteLength)).toBe(64 * 2 ** 20)
    await page.evaluate(() => {
      ;(globalThis as ProbeScope).inputOwnership.component.setFile('image.bin', new Uint8Array([9]))
    })
    await session.send('HeapProfiler.collectGarbage')
    await session.send('HeapProfiler.collectGarbage')
    expect(await page.evaluate(() => (globalThis as ProbeScope).inputOwnership.input.deref() === undefined)).toBe(true)
    expect(await page.evaluate(() => {
      const component = (globalThis as ProbeScope).inputOwnership.component
      return { source: component.getFile('main.tex'), bytes: [...component.getFile('image.bin') as Uint8Array] }
    })).toEqual({ source: 'Original source', bytes: [9] })
  } finally {
    await page.evaluate(() => (globalThis as ProbeScope).inputOwnership.component.dispose())
    await session.detach()
  }
})

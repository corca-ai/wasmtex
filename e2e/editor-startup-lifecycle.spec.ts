import { expect, test } from '@playwright/test'

for (const timing of ['during', 'after'] as const) {
  test(`editor initialization settles when called ${timing} disposal`, async ({ page }) => {
    await page.route('**/editor-startup.html', route => route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><title>Editor startup disposal</title><div id="editor" style="height:400px"></div><div id="preview"></div>',
    }))
    await page.goto('/editor-startup.html')
    const result = await page.evaluate(async timing => {
      const { WasmTex } = await import('/src/wasmtex.ts')
      const { configureMonacoWorkers } = await import('/src/editor/workers.ts')
      const { setWorkerFactory } = await import('/src/engine/worker-host.ts')
      configureMonacoWorkers()
      const workers: Worker[] = []
      const restore = setWorkerFactory(path => {
        const worker = new Worker(path)
        workers.push(worker)
        return worker
      })
      const component = new WasmTex('#editor', '#preview', {
        files: { 'main.tex': '\\documentclass{article}\\begin{document}Hi\\end{document}' },
        assetBaseUrl: '/', serviceWorker: false, skipFormatPreload: true,
        warmupCache: { files: [{ format: 11, filename: 'pdftex.map', data: new ArrayBuffer(4) }], notFound: [], bloomFilter: new ArrayBuffer(4) },
      })
      try {
        if (timing === 'after') component.dispose()
        const pending = component.init()
        component.dispose()
        const settled = await Promise.race([
          pending.then(() => true),
          new Promise<boolean>(resolve => setTimeout(() => resolve(false), 500)),
        ])
        return { settled, workers: workers.length, pages: document.querySelectorAll('.pdf-page-container').length }
      } finally {
        component.dispose()
        for (const worker of workers) worker.terminate()
        restore()
      }
    }, timing)
    expect(result).toEqual({ settled: true, workers: timing === 'during' ? 1 : 0, pages: 0 })
  })
}

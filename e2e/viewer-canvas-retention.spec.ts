import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { PDFDocument, rgb } from 'pdf-lib'
import type { SynctexData } from '../src/synctex/synctex-parser'
import type { PdfViewer } from '../src/viewer/pdf-viewer'

type ProbeScope = typeof globalThis & {
  viewerLifetime: WeakRef<PdfViewer>[]
  navigationOwnership: { viewer: PdfViewer; data: WeakRef<SynctexData>; handler: WeakRef<() => void> }

  canvasOwnership: {
    viewer: PdfViewer
    canvases: WeakRef<HTMLCanvasElement>[]
    inputs: Uint8Array[]
  }
}

test.beforeEach(async ({ page }) => {
  await page.route('**/test-pdf.worker.mjs', route => route.fulfill({
    contentType: 'text/javascript',
    body: readFileSync(new URL('../node_modules/pdfjs-dist/build/pdf.worker.mjs', import.meta.url)),
  }))
  await page.route('**/viewer-canvas-ownership.html', route => route.fulfill({
    contentType: 'text/html',
    body: '<!doctype html><title>Viewer canvas ownership</title><div id="preview" style="width:1000px;height:800px;overflow:auto"></div>',
  }))
  await page.goto('/viewer-canvas-ownership.html')
})

for (const scenario of [
  { name: '32 pages', count: 32, width: 612, height: 792, retained: 2 },
  { name: 'one oversized page', count: 1, width: 2048, height: 2048, retained: 0 },
]) test(`shrinking and destroying ${scenario.name} releases surplus canvas backing stores`, async ({ page }) => {
  const inputs = await Promise.all([scenario.count, 1].map(async (count, index) => {
    const width = index === 0 ? scenario.width : 612
    const height = index === 0 ? scenario.height : 792
    const doc = await PDFDocument.create()
    for (let i = 0; i < count; i++) doc.addPage([width, height]).drawRectangle({
      x: 0, y: 0, width, height, color: rgb(i / 32, 0, 1),
    })
    return Array.from(await doc.save())
  }))
  await page.evaluate(async inputs => {
    const { PdfViewer } = await import('/src/viewer/pdf-viewer.ts')
    const pdfjs = await import('/e2e/fixtures/pdfjs.ts')
    pdfjs.GlobalWorkerOptions.workerSrc = '/test-pdf.worker.mjs'
    const viewer = new PdfViewer(document.querySelector<HTMLElement>('#preview')!)
    const bytes = inputs.map(input => Uint8Array.from(input))
    await viewer.render(bytes[0]!)
    const canvases = [...document.querySelectorAll('canvas')].map(canvas => new WeakRef(canvas))
    ;(globalThis as ProbeScope).canvasOwnership = { viewer, canvases, inputs: bytes }
    await viewer.render(bytes[1]!)
  }, inputs)
  const session = await page.context().newCDPSession(page)
  try {
    await session.send('HeapProfiler.collectGarbage')
    await session.send('HeapProfiler.collectGarbage')
    const retained = await page.evaluate(() => {
      const probe = (globalThis as ProbeScope).canvasOwnership
      const old = probe.canvases.flatMap(ref => ref.deref() ?? [])
      const canvas = document.querySelector('canvas')!
      return {
        oldCount: old.length,
        oldPixelBytes: old.reduce((bytes, canvas) => bytes + canvas.width * canvas.height * 4, 0),
        pages: document.querySelectorAll('.pdf-page-container').length,
        pixel: [...canvas.getContext('2d')!.getImageData(0, 0, 1, 1).data],
      }
    })
    console.log(`Canvas retention after shrinking ${scenario.name}`, JSON.stringify(retained))
    expect(retained.pages).toBe(1)
    expect(retained.pixel).toEqual([0, 0, 255, 255])
    expect(retained.oldCount).toBeLessThanOrEqual(scenario.retained)
    expect(retained.oldPixelBytes).toBeLessThanOrEqual(16 * 2 ** 20)
    // Re-expansion must still paint every page correctly after releasing old buffers.
    const pixels = await page.evaluate(async () => {
      const probe = (globalThis as ProbeScope).canvasOwnership
      await probe.viewer.render(probe.inputs[0]!)
      const canvases = [...document.querySelectorAll('canvas')]
      probe.canvases.push(...canvases.map(canvas => new WeakRef(canvas)))
      return canvases.map(canvas => [...canvas.getContext('2d')!.getImageData(0, 0, 1, 1).data])
    })
    expect(pixels).toEqual(Array.from({ length: scenario.count }, (_, i) => [Math.round(i / 32 * 255), 0, 255, 255]))
    await page.evaluate(() => (globalThis as ProbeScope).canvasOwnership.viewer.destroy())
    await session.send('HeapProfiler.collectGarbage')
    await session.send('HeapProfiler.collectGarbage')
    expect(await page.evaluate(() => (globalThis as ProbeScope).canvasOwnership.canvases.reduce((bytes, ref) => {
      const canvas = ref.deref()
      return bytes + (canvas ? canvas.width * canvas.height * 4 : 0)
    }, 0))).toBe(0)
    // PDF.js destroys its worker document asynchronously after the DOM teardown.
    await expect.poll(async () => {
      await session.send('HeapProfiler.collectGarbage')
      return page.evaluate(() => (globalThis as ProbeScope).canvasOwnership.canvases.filter(ref => ref.deref()).length)
    }).toBe(0)
  } finally {
    await page.evaluate(() => (globalThis as ProbeScope).canvasOwnership.viewer.destroy())
    await session.detach()
  }
})

test('a paint completing after viewer destruction cannot retain its canvas', async ({ page }) => {
  const doc = await PDFDocument.create()
  doc.addPage([612, 792]).drawText('Completed before destruction')
  const input = [...await doc.save()]
  await page.evaluate(async input => {
    const { PdfViewer } = await import('/src/viewer/pdf-viewer.ts')
    const pdfjs = await import('/e2e/fixtures/pdfjs.ts')
    pdfjs.GlobalWorkerOptions.workerSrc = '/test-pdf.worker.mjs'
    const bytes = Uint8Array.from(input)
    const probe = await pdfjs.getDocument({ data: bytes.slice() }).promise
    const prototype = Object.getPrototypeOf(await probe.getPage(1))
    const originalRender = prototype.render
    const originalCreate = document.createElement.bind(document)
    const canvases: WeakRef<HTMLCanvasElement>[] = []
    document.createElement = ((...args: Parameters<typeof originalCreate>) => {
      const element = originalCreate(...args)
      if (element instanceof HTMLCanvasElement) canvases.push(new WeakRef(element))
      return element
    }) as typeof document.createElement
    let reached!: () => void
    let release!: () => void
    const waiting = new Promise<void>(resolve => { reached = resolve })
    const held = new Promise<void>(resolve => { release = resolve })
    prototype.render = function (...args: unknown[]) {
      const task = originalRender.apply(this, args)
      return { promise: task.promise.then(async () => { reached(); await held }) }
    }
    const viewer = new PdfViewer(document.querySelector<HTMLElement>('#preview')!)
    ;(globalThis as ProbeScope).canvasOwnership = { viewer, canvases, inputs: [bytes] }
    try {
      const rendering = viewer.render(bytes)
      await waiting
      viewer.destroy()
      release()
      await rendering
    } finally {
      release()
      prototype.render = originalRender
      document.createElement = originalCreate
      await probe.destroy()
    }
  }, input)
  const session = await page.context().newCDPSession(page)
  try {
    await session.send('HeapProfiler.collectGarbage')
    await session.send('HeapProfiler.collectGarbage')
    expect(await page.evaluate(() => ({
      retained: (globalThis as ProbeScope).canvasOwnership.canvases.filter(ref => ref.deref()).length,
      visible: document.querySelectorAll('canvas').length,
    }))).toEqual({ retained: 0, visible: 0 })
  } finally {
    await page.evaluate(() => (globalThis as ProbeScope).canvasOwnership.viewer.destroy())
    await session.detach()
  }
})


test('destroyed viewers release navigation data and ignore late callback registration', async ({ page }) => {
  await page.evaluate(async () => {
    const { PdfViewer } = await import('/src/viewer/pdf-viewer.ts')
    const viewer = new PdfViewer(document.querySelector<HTMLElement>('#preview')!)
    const data = { inputs: new Map([[1, 'main.tex']]), pages: new Map(), magnification: 1000, unit: 1, xOffset: 0, yOffset: 0 }
    const handler = () => {}
    viewer.setSynctexData(data)
    viewer.setInverseSearchHandler(handler)
    viewer.setDownloadHandler(handler)
    ;(globalThis as ProbeScope).navigationOwnership = { viewer, data: new WeakRef(data), handler: new WeakRef(handler) }
  })
  const session = await page.context().newCDPSession(page)
  try {
    await session.send('HeapProfiler.collectGarbage')
    expect(await page.evaluate(() => !!(globalThis as ProbeScope).navigationOwnership.data.deref())).toBe(true)
    await page.evaluate(() => {
      const probe = (globalThis as ProbeScope).navigationOwnership
      const data = probe.data.deref()!, handler = probe.handler.deref()!
      probe.viewer.destroy()
      // A delayed host continuation must not install these references again.
      probe.viewer.setSynctexData(data)
      probe.viewer.setInverseSearchHandler(handler)
      probe.viewer.setDownloadHandler(handler)
    })
    await session.send('HeapProfiler.collectGarbage')
    await session.send('HeapProfiler.collectGarbage')
    expect(await page.evaluate(() => {
      const probe = (globalThis as ProbeScope).navigationOwnership
      return { data: !!probe.data.deref(), handler: !!probe.handler.deref() }
    })).toEqual({ data: false, handler: false })
  } finally {
    await page.evaluate(() => (globalThis as ProbeScope).navigationOwnership.viewer.destroy())
    await session.detach()
  }
})

for (const render of [false, true]) test(`destroyed viewers can be collected while their host remains mounted (rendered: ${render})`, async ({ page }) => {
  const doc = await PDFDocument.create()
  doc.addPage([200, 100]).drawText('Viewer lifetime', { x: 10, y: 50, size: 12 })
  const input = [...await doc.save()]
  await page.evaluate(async ({ input, render }) => {
    const { PdfViewer } = await import('/src/viewer/pdf-viewer.ts')
    const pdfjs = await import('/e2e/fixtures/pdfjs.ts')
    pdfjs.GlobalWorkerOptions.workerSrc = '/test-pdf.worker.mjs'
    const host = document.querySelector<HTMLElement>('#preview')!
    const viewers: WeakRef<PdfViewer>[] = []
    for (let i = 0; i < 3; i++) {
      const viewer = new PdfViewer(host)
      if (render) await viewer.render(Uint8Array.from(input))
      viewers.push(new WeakRef(viewer))
      viewer.destroy()
    }
    ;(globalThis as ProbeScope).viewerLifetime = viewers
  }, { input, render })
  const session = await page.context().newCDPSession(page)
  try {
    await expect.poll(async () => {
      await session.send('HeapProfiler.collectGarbage')
      return page.evaluate(() => ({
        hostMounted: document.querySelector('#preview')!.isConnected,
        retained: (globalThis as ProbeScope).viewerLifetime.filter(ref => ref.deref()).length,
      }))
    }).toEqual({ hostMounted: true, retained: 0 })
  } finally { await session.detach() }
})

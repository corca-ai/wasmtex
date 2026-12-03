import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { PDFDocument, rgb } from 'pdf-lib'

test.beforeEach(async ({ page }) => {
  await page.route('**/test-pdf.worker.mjs', route => route.fulfill({
    contentType: 'text/javascript',
    body: readFileSync(new URL('../node_modules/pdfjs-dist/build/pdf.worker.mjs', import.meta.url)),
  }))
  await page.route('**/editor-output-ownership.html', route => route.fulfill({
    contentType: 'text/html',
    body: '<!doctype html><title>Editor output ownership</title><div id="editor" style="height:400px"></div><div id="preview" style="width:600px;height:500px;overflow:auto"></div>',
  }))
  await page.goto('/editor-output-ownership.html')
})

test('project export preserves the selected binary asset and active text edits', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const { WasmTex } = await import('/src/wasmtex.ts')
    const { configureMonacoWorkers } = await import('/src/editor/workers.ts')
    configureMonacoWorkers()
    const asset = new Uint8Array([0, 255, 128, 7])
    const component = new WasmTex('#editor', '#preview', {
      files: { 'main.tex': 'Original source', 'asset.bin': asset }, serviceWorker: false,
    })
    try {
      component.setFile('main.tex', 'Edited source')
      component.openFile('asset.bin')
      const snapshots = [component.saveProject(), component.saveProject()]
      const live = component.getFile('asset.bin')
      component.openFile('main.tex')
      component.setFile('main.tex', 'Further edit')
      return {
        exported: snapshots.map(files => ({
          source: files['main.tex'],
          bytes: files['asset.bin'] instanceof Uint8Array ? [...files['asset.bin']] : files['asset.bin'],
        })),
        live: live instanceof Uint8Array ? [...live] : live,
        resumed: component.saveProject()['main.tex'],
      }
    } finally { component.dispose() }
  })
  expect(result).toEqual({
    exported: [0, 1].map(() => ({ source: 'Edited source', bytes: [0, 255, 128, 7] })),
    live: [0, 255, 128, 7], resumed: 'Further edit',
  })
})

for (const boundary of ['document', 'page'] as const) {
  for (const action of ['scale', 'fit', 'zoom', 'reset', 'newer', 'destroy'] as const) {
    test(`PDF ${boundary} load retains document ownership across ${action}`, async ({ page }) => {
      const inputs = await Promise.all([100, 200, 300].map(async (width, index) => {
        const document = await PDFDocument.create()
        document.addPage([width, 100]).drawRectangle({
          x: 0, y: 0, width, height: 100, color: rgb(index / 2, 0, 1 - index / 2),
        })
        return Array.from(await document.save())
      }))
      const result = await page.evaluate(async ({ inputs, boundary, action }) => {
        const { PdfViewer } = await import('/src/viewer/pdf-viewer.ts')
        const pdfjs = await import('/e2e/fixtures/pdfjs.ts')
        pdfjs.GlobalWorkerOptions.workerSrc = '/test-pdf.worker.mjs'
        const host = document.querySelector<HTMLElement>('#preview')!
        const viewer = new PdfViewer(host)
        const bytes = inputs.map(input => Uint8Array.from(input))
        // A real document supplies the pdf.js page boundary; no parser or renderer is replaced.
        const probe = await pdfjs.getDocument({ data: bytes[0].slice() }).promise
        const prototype = Object.getPrototypeOf(probe)
        const originalGetPage = prototype.getPage
        let release!: () => void
        let reached!: () => void
        const held = new Promise<void>(resolve => { release = resolve })
        const waiting = new Promise<void>(resolve => { reached = resolve })
        try {
          await viewer.render(bytes[0])
          let defer = boundary === 'page'
          if (defer) prototype.getPage = async function (number: number) {
            if (defer) { defer = false; reached(); await held }
            return originalGetPage.call(this, number)
          }
          const pending = viewer.render(bytes[1])
          if (boundary === 'page') await waiting
          let newer: Promise<number> | undefined
          if (action === 'scale') viewer.setScale(2)
          else if (action === 'fit') viewer.fitToWidth()
          else if (action === 'zoom') {
            [...host.querySelectorAll('button')].find(button => button.textContent === '+')!.click()
          } else if (action === 'reset') {
            host.querySelector('.zoom-label')!.dispatchEvent(new MouseEvent('dblclick'))
          } else if (action === 'newer') newer = viewer.render(bytes[2])
          else viewer.destroy()
          release()
          await pending
          await newer
          const last = viewer.getLastPdf()
          const identity = bytes.findIndex(input => input.length === last?.length && input.every((value, i) => value === last[i]))
          const canvas = host.querySelector('canvas')
          const pixel = canvas ? [...canvas.getContext('2d')!.getImageData(0, 0, 1, 1).data] : null
          return { identity, pixel, width: canvas?.style.width ?? null,
            pages: host.querySelectorAll('.pdf-page-container').length }
        } finally {
          release()
          prototype.getPage = originalGetPage
          viewer.destroy()
          await probe.destroy()
        }
      }, { inputs, boundary, action })
      if (action === 'destroy') expect(result).toEqual({ identity: -1, pixel: null, width: null, pages: 0 })
      else expect(result).toEqual({
        identity: action === 'newer' ? 2 : 1,
        pixel: action === 'newer' ? [255, 0, 0, 255] : [128, 0, 128, 255],
        width: { scale: '400px', fit: '1000px', zoom: '350px', reset: '200px', newer: '450px' }[action],
        pages: 1,
      })
    })
  }
}

test('destruction between first-page measurement and adoption cannot revive the viewer', async ({ page }) => {
  const document = await PDFDocument.create()
  document.addPage([200, 100])
  const input = Array.from(await document.save())
  const result = await page.evaluate(async input => {
    const { PdfViewer } = await import('/src/viewer/pdf-viewer.ts')
    const pdfjs = await import('/e2e/fixtures/pdfjs.ts')
    pdfjs.GlobalWorkerOptions.workerSrc = '/test-pdf.worker.mjs'
    const probe = await pdfjs.getDocument({ data: Uint8Array.from(input) }).promise
    const prototype = Object.getPrototypeOf(await probe.getPage(1))
    const viewport = prototype.getViewport
    const host = document.querySelector<HTMLElement>('#preview')!
    const viewer = new PdfViewer(host)
    let measured = false
    prototype.getViewport = function (...args: unknown[]) {
      const result = viewport.apply(this, args)
      if (!measured) {
        measured = true
        queueMicrotask(() => viewer.destroy())
      }
      return result
    }
    try {
      await viewer.render(Uint8Array.from(input))
      return { measured, retained: viewer.getLastPdf() !== null, pages: host.querySelectorAll('canvas').length }
    } finally {
      prototype.getViewport = viewport
      viewer.destroy()
      await probe.destroy()
    }
  }, input)
  expect(result).toEqual({ measured: true, retained: false, pages: 0 })
})

test('a delayed old PDF text index cannot replace the new document navigation', async ({ page }) => {
  const inputs = await Promise.all(['OLD_DOCUMENT_ALPHA', 'NEW_DOCUMENT_BETA'].map(async text => {
    const document = await PDFDocument.create()
    document.addPage([300, 100]).drawText(text, { x: 20, y: 50, size: 12 })
    return Array.from(await document.save())
  }))
  const result = await page.evaluate(async inputs => {
    const { PdfViewer } = await import('/src/viewer/pdf-viewer.ts')
    const pdfjs = await import('/e2e/fixtures/pdfjs.ts')
    pdfjs.GlobalWorkerOptions.workerSrc = '/test-pdf.worker.mjs'
    const bytes = inputs.map(input => Uint8Array.from(input))
    const probe = await pdfjs.getDocument({ data: bytes[0].slice() }).promise
    const prototype = Object.getPrototypeOf(await probe.getPage(1))
    const original = prototype.getTextContent
    const host = document.querySelector<HTMLElement>('#preview')!
    const viewer = new PdfViewer(host)
    viewer.setSources([['old.tex', 'OLD_DOCUMENT_ALPHA'], ['new.tex', 'NEW_DOCUMENT_BETA']])
    const locations: string[] = []
    viewer.setInverseSearchHandler(location => locations.push(location.file))
    let reached!: () => void
    let release!: () => void
    let defer = true
    const waiting = new Promise<void>(resolve => { reached = resolve })
    const held = new Promise<void>(resolve => { release = resolve })
    prototype.getTextContent = async function (...args: unknown[]) {
      const content = await original.apply(this, args)
      if (defer) { defer = false; reached(); await held }
      return content
    }
    try {
      const previous = viewer.render(bytes[0])
      await waiting
      await viewer.render(bytes[1])
      release()
      await previous
      const canvas = host.querySelector('canvas')!
      const rect = canvas.getBoundingClientRect()
      canvas.dispatchEvent(new MouseEvent('click', {
        bubbles: true, clientX: rect.left + 45, clientY: rect.top + 70,
      }))
      const last = viewer.getLastPdf()
      return { locations, current: bytes[1].every((value, i) => last?.[i] === value) }
    } finally {
      release()
      prototype.getTextContent = original
      viewer.destroy()
      await probe.destroy()
    }
  }, inputs)
  expect(result).toEqual({ locations: ['new.tex'], current: true })
})


test('a render requested after viewer destruction cannot revive its document or controls', async ({ page }) => {
  const document = await PDFDocument.create()
  document.addPage([200, 100]).drawText('Late completion', { x: 10, y: 50, size: 12 })
  const input = Array.from(await document.save())
  const result = await page.evaluate(async input => {
    const { PdfViewer } = await import('/src/viewer/pdf-viewer.ts')
    const pdfjs = await import('/e2e/fixtures/pdfjs.ts')
    pdfjs.GlobalWorkerOptions.workerSrc = '/test-pdf.worker.mjs'
    const host = document.querySelector<HTMLElement>('#preview')!
    const viewer = new PdfViewer(host)
    await viewer.render(Uint8Array.from(input))
    viewer.destroy()
    await viewer.render(Uint8Array.from(input))
    viewer.setToolbarVisible(true)
    const result = { pdf: viewer.getLastPdf() !== null, controls: host.querySelectorAll('button').length, pages: host.querySelectorAll('.pdf-page-container').length }
    viewer.destroy()
    return result
  }, input)
  expect(result).toEqual({ pdf: false, controls: 0, pages: 0 })
})

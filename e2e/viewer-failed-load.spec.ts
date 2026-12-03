import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { PDFDocument, rgb } from 'pdf-lib'

/** A valid catalog whose first page points at a scalar instead of a page dictionary. */
function brokenFirstPage(): number[] {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>',
    'null',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 100] >>',
  ]
  let source = '%PDF-1.7\n'
  const offsets: number[] = []
  for (const [index, object] of objects.entries()) {
    offsets.push(source.length)
    source += `${index + 1} 0 obj\n${object}\nendobj\n`
  }
  const xref = source.length
  source += 'xref\n0 5\n0000000000 65535 f \n'
  for (const offset of offsets) source += `${String(offset).padStart(10, '0')} 00000 n \n`
  source += `trailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return Array.from(new TextEncoder().encode(source))
}

for (const phase of ['document', 'page'] as const) {
test(`a failed ${phase} load releases its task and keeps the displayed PDF usable`, async ({ page }) => {
  await page.route('**/test-pdf.worker.mjs', route => route.fulfill({
    contentType: 'text/javascript',
    body: readFileSync(new URL('../node_modules/pdfjs-dist/build/pdf.worker.mjs', import.meta.url)),
  }))
  await page.route('**/viewer-failed-load.html', route => route.fulfill({
    contentType: 'text/html',
    body: '<!doctype html><title>PDF failure recovery</title><div id="preview" style="width:600px;height:500px;overflow:auto"></div>',
  }))
  await page.goto('/viewer-failed-load.html')
  const document = await PDFDocument.create()
  document.addPage([200, 100]).drawRectangle({ x: 0, y: 0, width: 200, height: 100, color: rgb(1, 0, 0) })
  const good = Array.from(await document.save())
  const result = await page.evaluate(async ({ good, broken }) => {
    const { PdfViewer } = await import('/src/viewer/pdf-viewer.ts')
    const pdfjs = await import('/e2e/fixtures/pdfjs.ts')
    pdfjs.GlobalWorkerOptions.workerSrc = '/test-pdf.worker.mjs'
    const host = document.querySelector<HTMLElement>('#preview')!
    const viewer = new PdfViewer(host)
    const probeTask = pdfjs.getDocument({ data: Uint8Array.from(good) })
    const probe = await probeTask.promise
    const prototype = Object.getPrototypeOf(probe)
    const getPage = prototype.getPage
    const taskPrototype = Object.getPrototypeOf(probeTask)
    const destroy = taskPrototype.destroy
    const failed = new Set<object>()
    const destroyed = new Set<object>()
    // Observe real PDF.js documents; loading, parsing and cleanup remain unchanged.
    prototype.getPage = function (number: number) {
      return getPage.call(this, number).catch((error: unknown) => {
        failed.add(this.loadingTask)
        throw error
      })
    }
    taskPrototype.destroy = function () {
      destroyed.add(this)
      return destroy.call(this)
    }
    try {
      await viewer.render(Uint8Array.from(good))
      const errors: string[] = []
      for (let attempt = 0; attempt < 3; attempt++) {
        try { await viewer.render(Uint8Array.from(broken)) }
        catch (error) { errors.push((error as Error).message) }
      }
      const last = viewer.getLastPdf()
      const kept = good.every((byte, index) => last?.[index] === byte)
      const released = destroyed.size
      await viewer.render(Uint8Array.from(good))
      const canvas = host.querySelector('canvas')!
      return { errors, failedDocuments: failed.size, released, kept,
        recoveredPixel: [...canvas.getContext('2d')!.getImageData(0, 0, 1, 1).data] }
    } finally {
      prototype.getPage = getPage
      taskPrototype.destroy = destroy
      viewer.destroy()
      await probe.destroy()
      for (const doc of failed) if (!destroyed.has(doc)) await destroy.call(doc)
    }
  }, { good, broken: phase === 'page' ? brokenFirstPage() : Array.from(new TextEncoder().encode('invalid PDF data')) })
  expect(result).toEqual({ errors: Array(3).fill(phase === 'page' ? 'Page dictionary kid reference points to wrong type of object.' : 'Invalid PDF structure.'), failedDocuments: phase === 'page' ? 3 : 0, released: 3, kept: true, recoveredPixel: [255, 0, 0, 255] })
})
}

import type * as pdfjsLib from 'pdfjs-dist'

interface PageRenderResult {
  wrapper: HTMLDivElement
  canvas: HTMLCanvasElement
  pageNum: number
}

const MAX_POOLED_CANVASES = 2
const MAX_POOLED_PIXEL_BYTES = 16 * 2 ** 20

function pixelBytes(canvas: HTMLCanvasElement): number {
  return canvas.width * canvas.height * 4
}

function releasePixels(canvas: HTMLCanvasElement): void {
  canvas.width = 0
  canvas.height = 0
}

/** Renders PDF pages to canvases. Separated from PdfViewer for testability
 *  and to isolate future optimizations (canvas reuse, visible-first, etc.). */
export class PageRenderer {
  private canvasPool: HTMLCanvasElement[] = []
  private destroyed = false

  /** Render a single page into a wrapper div with canvas.
   *  Reuses canvases from the pool when available. */
  async renderPage(
    doc: pdfjsLib.PDFDocumentProxy,
    pageNum: number,
    scale: number,
  ): Promise<PageRenderResult> {
    this.assertLive()
    const page = await doc.getPage(pageNum)
    this.assertLive()
    const viewport = page.getViewport({ scale })

    const wrapper = document.createElement('div')
    wrapper.className = 'pdf-page-container'
    wrapper.dataset.pageNum = String(pageNum)

    const canvas = this.acquireCanvas()
    const dpr = window.devicePixelRatio || 1
    const pxWidth = Math.floor(viewport.width * dpr)
    const pxHeight = Math.floor(viewport.height * dpr)

    // Only resize if dimensions changed (avoids clearing a reusable canvas unnecessarily)
    if (canvas.width !== pxWidth || canvas.height !== pxHeight) {
      canvas.width = pxWidth
      canvas.height = pxHeight
    }
    canvas.style.width = `${viewport.width}px`
    canvas.style.height = `${viewport.height}px`
    canvas.style.aspectRatio = `${viewport.width} / ${viewport.height}`

    const ctx = canvas.getContext('2d')!
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    try {
      await page.render({ canvasContext: ctx, viewport, canvas }).promise
      this.assertLive()
      wrapper.appendChild(canvas)
      return { wrapper, canvas, pageNum }
    } catch (error) {
      releasePixels(canvas)
      throw error
    }
  }

  /** Keep a small reuse allowance; a shorter document must release old pixels. */
  recycle(canvases: HTMLCanvasElement[]): void {
    for (const c of canvases) {
      const bytes = this.canvasPool.reduce((total, canvas) => total + pixelBytes(canvas), 0)
      if (
        !this.destroyed &&
        this.canvasPool.length < MAX_POOLED_CANVASES &&
        bytes + pixelBytes(c) <= MAX_POOLED_PIXEL_BYTES
      )
        this.canvasPool.push(c)
      else releasePixels(c)
    }
  }

  /** Retire the pool, including canvases returned by an already-running paint. */
  destroy(): void {
    this.destroyed = true
    for (const canvas of this.canvasPool) releasePixels(canvas)
    this.canvasPool = []
  }

  private assertLive(): void {
    if (this.destroyed) throw new Error('Page renderer has been destroyed')
  }

  private acquireCanvas(): HTMLCanvasElement {
    return this.canvasPool.pop() ?? document.createElement('canvas')
  }
}

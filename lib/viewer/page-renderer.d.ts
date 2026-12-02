import type * as pdfjsLib from 'pdfjs-dist';
interface PageRenderResult {
    wrapper: HTMLDivElement;
    canvas: HTMLCanvasElement;
    pageNum: number;
}
/** Renders PDF pages to canvases. Separated from PdfViewer for testability
 *  and to isolate future optimizations (canvas reuse, visible-first, etc.). */
export declare class PageRenderer {
    private canvasPool;
    private destroyed;
    /** Render a single page into a wrapper div with canvas.
     *  Reuses canvases from the pool when available. */
    renderPage(doc: pdfjsLib.PDFDocumentProxy, pageNum: number, scale: number): Promise<PageRenderResult>;
    /** Keep a small reuse allowance; a shorter document must release old pixels. */
    recycle(canvases: HTMLCanvasElement[]): void;
    /** Retire the pool, including canvases returned by an already-running paint. */
    destroy(): void;
    private assertLive;
    private acquireCanvas;
}
export {};

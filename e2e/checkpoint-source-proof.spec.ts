import { expect, test } from '@playwright/test'

const year = process.env.TEXLIVE_VERSION === '2026' ? '2026' : '2025'
const mirror = process.env.TEXLIVE_URL ?? (year === '2026'
  ? 'https://texlive.corca.ai/snapshots/2026-d26706764b740276/2026/'
  : 'https://texlive.corca.ai/snapshots/2025-2e1df8aa17d29d66/2025/')

test('a colliding chapter-prefix edit cannot reuse already typeset text', async ({ page }) => {
  test.setTimeout(180_000)
  await page.route('**/checkpoint-proof.html', route => route.fulfill({
    contentType: 'text/html', body: '<!doctype html><title>Checkpoint source proof</title>',
  }))
  await page.goto('/checkpoint-proof.html')
  const result = await page.evaluate(async ({ year, mirror, entry }) => {
    const { WasmTexCompiler } = await import(entry)
    const pdfjs = await import('/node_modules/pdfjs-dist/build/pdf.mjs')
    pdfjs.GlobalWorkerOptions.workerSrc = '/node_modules/pdfjs-dist/build/pdf.worker.mjs'
    const main = '\\documentclass{article}\n\\begin{document}\n\\input{chapter}\n\\end{document}\n'
    const chapter = 'Aa\n\n' + 'The following paragraph preserves the checkpoint prefix. '.repeat(40) +
      '\n\nTarget paragraph for the local checkpoint.\n\nLast paragraph.\n'
    const compiler = new WasmTexCompiler({ engine: 'pdflatex', texliveVersion: year,
      texliveUrl: mirror, files: { 'main.tex': main, 'chapter.tex': chapter }, incremental: true,
      heapCheckpointOptions: { maxCheckpoints: 4, maxBytes: 128 * 2 ** 20, minHeadBytes: 0 } })
    const text = async (bytes: Uint8Array) => {
      const pdf = await pdfjs.getDocument({ data: bytes.slice() }).promise
      try {
        const strings: string[] = []
        for (let i = 1; i <= pdf.numPages; i++) {
          const content = await (await pdf.getPage(i)).getTextContent()
          for (const item of content.items) if ('str' in item) strings.push(item.str)
        }
        return strings.join(' ')
      } finally { await pdf.destroy() }
    }
    try {
      await compiler.init()
      const initial = await compiler.compile({ incrementalPreparation: {
        path: 'chapter.tex', offset: chapter.indexOf('Target paragraph'),
      } })
      if (!initial.success || !initial.pdf) throw new Error(initial.log)
      if (!initial.heapCheckpoints?.some(cp => cp.path === 'chapter.tex' && cp.prefixSafe))
        throw new Error('The test did not capture a chapter-local checkpoint')
      compiler.setFile('chapter.tex', chapter.replace('Aa', 'BB'))
      const preview = await compiler.previewPages(2)
      if (!preview) throw new Error('Earlier checkpoint must still support the changed prefix')
      const compiled = await compiler.compile()
      if (!compiled.success || !compiled.pdf) throw new Error(compiled.log)
      return { initial: await text(initial.pdf), preview: await text(preview.pdf), final: await text(compiled.pdf) }
    } finally { compiler.dispose() }
  }, { year, mirror, entry: process.env.WASMTEX_PROOF_SDK_ENTRY ?? '/src/headless.ts' })
  expect(result.initial).toContain('Aa')
  expect(result.preview).toContain('BB')
  expect(result.preview).not.toContain('Aa')
  expect(result.final).toContain('BB')
  expect(result.final).not.toContain('Aa')
})

import { expect, test } from '@playwright/test'

test.skip(process.env.TEXLIVE_VERSION === '2025', 'Tagged export requires the 2026 kernel')
const mirror = 'https://texlive.corca.ai/snapshots/2026-d26706764b740276/2026/'

for (const transition of ['entry', 'project', 'binary'] as const) {
  test(`accessible export uses the current ${transition} and its files`, async ({ page }) => {
    test.setTimeout(180_000)
    await page.route('**/accessible-lifecycle.html', route => route.fulfill({
      contentType: 'text/html', body: '<!doctype html><title>Export document ownership</title>',
    }))
    await page.goto('/accessible-lifecycle.html')
    const out = await page.evaluate(async ({ transition, mirror }) => {
      const { WasmTexCompiler } = await import('/src/headless.ts')
      const pdfjs = await import('/node_modules/pdfjs-dist/build/pdf.mjs')
      pdfjs.GlobalWorkerOptions.workerSrc = '/node_modules/pdfjs-dist/build/pdf.worker.mjs'
      const document = (body: string) => String.raw`\documentclass{article}
\begin{document}
${body}
\end{document}
`
      const changed = document(String.raw`CurrentDocument \IfFileExists{obsolete.tex}{StaleFile}{CleanProject}`)
      const binary = new TextEncoder().encode('PreviousDocument')
      const compiler = new WasmTexCompiler({
        engine: 'pdflatex', texliveVersion: '2026', texliveUrl: mirror,
        files: {
          'main.tex': document(transition === 'binary' ? String.raw`\input{body.tex}` : 'PreviousDocument'),
          'other.tex': changed, 'obsolete.tex': 'Old input', 'body.tex': binary,
        },
      })
      const exportText = async () => {
        const exported = await compiler.exportAccessiblePdf()
        if (!exported.result.success || !exported.result.pdf) throw Error(exported.result.log)
        const pdf = await pdfjs.getDocument({ data: exported.result.pdf.slice() }).promise
        try {
          const content = await (await pdf.getPage(1)).getTextContent()
          return { text: content.items.filter(item => 'str' in item).map(item => item.str).join(' '),
            tagged: exported.tagging?.tagged,
          }
        } finally { await pdf.destroy() }
      }
      try {
        await compiler.init()
        const first = await exportText()
        if (transition === 'entry') compiler.setMainFile('other.tex')
        else if (transition === 'binary') {
          binary.set(new TextEncoder().encode('CurrentDocument!'))
          compiler.setFile('body.tex', binary)
        }
        else await compiler.loadProject({ 'main.tex': changed })
        return { first, changed: await exportText(), repeated: await exportText() }
      } finally { compiler.dispose() }
    }, { transition, mirror })
    await test.info().attach('export-sequence', { body: JSON.stringify(out, null, 2), contentType: 'application/json' })
    expect(out.first.tagged).toBe(true)
    expect(out.first.text).toContain('PreviousDocument')
    expect(out.changed.text).toContain('CurrentDocument')
    expect(out.changed.text).not.toContain('PreviousDocument')
    expect(out.changed.tagged).toBe(true)
    if (transition !== 'binary')
      expect(out.changed.text).toContain(transition === 'entry' ? 'StaleFile' : 'CleanProject')
    expect(out.repeated).toEqual(out.changed)
  })
}

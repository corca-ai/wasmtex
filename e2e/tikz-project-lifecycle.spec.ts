import { expect, test } from '@playwright/test'

const year = process.env.TEXLIVE_VERSION === '2025' ? '2025' : '2026'
const mirror = year === '2025'
  ? 'https://texlive.corca.ai/snapshots/2025-2e1df8aa17d29d66/2025/'
  : 'https://texlive.corca.ai/snapshots/2026-d26706764b740276/2026/'

for (const transition of ['project', 'flush', 'binary'] as const) {
test(`${transition} transition renders the current project's figures`, async ({ page }) => {
  test.setTimeout(180_000)
  await page.route('**/tikz-project-lifecycle.html', route => route.fulfill({
    contentType: 'text/html', body: '<!doctype html><title>Project figure ownership</title>',
  }))
  await page.goto('/tikz-project-lifecycle.html')
  const out = await page.evaluate(async ({ year, mirror, transition }) => {
    const { WasmTexCompiler } = await import('/src/headless.ts')
    const pdfjs = await import('/node_modules/pdfjs-dist/build/pdf.mjs')
    pdfjs.GlobalWorkerOptions.workerSrc = '/node_modules/pdfjs-dist/build/pdf.worker.mjs'
    const binary = new TextEncoder().encode(String.raw`\begin{tikzpicture}\node {PersistentFigure};\end{tikzpicture}`)
    const document = (label: string) => String.raw`\documentclass{article}
\usepackage{tikz}
\usetikzlibrary{external}
\tikzexternalize
\begin{document}
${label}
${transition === 'binary' ? String.raw`\input{figure.tex}` : new TextDecoder().decode(binary)}
\end{document}
`
    const compiler = new WasmTexCompiler({
      engine: 'pdflatex', texliveVersion: year, texliveUrl: mirror,
      files: { 'main.tex': document('FirstProject'), 'figure.tex': binary },
      tikzExternalization: { mode: 'document', workers: 1, idleMs: 30_000 },
    })
    const compile = async () => {
      const result = await compiler.compile()
      if (!result.pdf) throw Error(result.log)
      const pdf = await pdfjs.getDocument({ data: result.pdf.slice() }).promise
      try {
        const content = await (await pdf.getPage(1)).getTextContent()
        return { success: result.success,
          text: content.items.filter(item => 'str' in item).map(item => item.str).join(' '),
          figures: result.telemetry?.tikzExternalization,
          errors: result.errors,
        }
      } finally { await pdf.destroy() }
    }
    try {
      await compiler.init()
      const first = await compile()
      if (transition === 'project') await compiler.loadProject({ 'main.tex': document('SecondProject') })
      else if (transition === 'binary') {
        binary.set(new TextEncoder().encode(String.raw`\begin{tikzpicture}\node {UpdatedFigureXYZ};\end{tikzpicture}`))
        compiler.setFile('figure.tex', binary)
        compiler.setFile('main.tex', document('SecondProject'))
      } else {
        compiler.setFile('main.tex', document('SecondProject'))
        await compiler.flushCache()
      }
      const second = await compile()
      const repeated = await compile()
      return { first, second, repeated }
    } finally { compiler.dispose() }
  }, { year, mirror, transition })
  expect(out.first.success).toBe(true)
  expect(out.first.text).toContain('PersistentFigure')
  expect(out.first.figures).toMatchObject({ compiled: 1, reused: 0, failed: [] })
  expect(out.second.success, JSON.stringify(out.second.errors)).toBe(true)
  expect(out.second.text).toContain('SecondProject')
  expect(out.second.text).toContain(transition === 'binary' ? 'UpdatedFigureXYZ' : 'PersistentFigure')
  expect(out.second.text).not.toContain('FirstProject')
  expect(out.second.figures).toMatchObject({ compiled: 1, reused: 0, failed: [] })
  expect(out.repeated.figures).toMatchObject({ compiled: 0, reused: 1, failed: [] })
  expect(out.repeated.text).toContain(transition === 'binary' ? 'UpdatedFigureXYZ' : 'PersistentFigure')
})
}

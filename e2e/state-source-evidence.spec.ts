import { expect, test } from '@playwright/test'

const year = process.env.TEXLIVE_VERSION === '2026' ? '2026' : '2025'
const entry = process.env.WASMTEX_STATE_SDK_ENTRY ?? '/lib/headless.js'
const legacyPreambleImport = process.env.WASMTEX_LEGACY_PREAMBLE_IMPORT === '1'
const mirror = year === '2026'
  ? 'https://texlive.corca.ai/snapshots/2026-d26706764b740276/2026/'
  : 'https://texlive.corca.ai/snapshots/2025-2e1df8aa17d29d66/2025/'

for (const scenario of ['preamble', 'format checkpoint', 'reference convergence'] as const) {
  test(`${scenario} distinguishes colliding source text`, async ({ page }) => {
    test.setTimeout(180_000)
    await page.route('**/state-source-evidence.html', route => route.fulfill({
      contentType: 'text/html', body: '<!doctype html><title>Exact state evidence</title>',
    }))
    await page.goto('/state-source-evidence.html')
    const result = await page.evaluate(async ({ scenario, year, mirror, entry }) => {
      const { WasmTexCompiler } = await import(entry)
      const pdfjs = await import('/node_modules/pdfjs-dist/build/pdf.mjs')
      pdfjs.GlobalWorkerOptions.workerSrc = '/node_modules/pdfjs-dist/build/pdf.worker.mjs'
      const source = scenario === 'preamble'
        ? '\\documentclass{article}\n\\newcommand{\\tagged}{Aa}\n\\begin{document}\n\\tagged{} Body.\n\\end{document}\n'
        : scenario === 'format checkpoint'
          ? '\\documentclass{article}\n\\begin{document}\nAa\n\n' +
            'A paragraph in the cached head with enough text for a format checkpoint. '.repeat(40) +
            '\n\\clearpage\nTail original.\n\\end{document}\n'
          : String.raw`\documentclass{article}
\begin{document}
\makeatletter
\def\chosen{Aa}
\@ifundefined{r@Aa}{}{\def\chosen{BB}}
\@ifundefined{r@BB}{}{\def\chosen{CC}}
\@ifundefined{r@CC}{}{\def\chosen{CC}}
\expandafter\label\expandafter{\chosen}
State: \chosen
\makeatother
\end{document}
`
      const create = (main: string) => new WasmTexCompiler({ engine: 'pdflatex', texliveVersion: year,
        texliveUrl: mirror, files: { 'main.tex': main },
        incremental: scenario === 'format checkpoint', heapCheckpoints: false,
        persistentPreambleCache: scenario === 'preamble',
        completionProfile: { id: `source-proof-${year}`, mirrorRevision: mirror.split('/')[4] ?? null } })
      let compiler = create(source)
      const text = async (bytes: Uint8Array) => {
        const pdf = await pdfjs.getDocument({ data: bytes.slice() }).promise
        try {
          const content = await (await pdf.getPage(1)).getTextContent()
          return content.items.filter(item => 'str' in item).map(item => item.str).join(' ')
        } finally { await pdf.destroy() }
      }
      const compile = async () => {
        const result = await compiler.compile()
        if (!result.success || !result.pdf) throw new Error(result.log)
        return { text: await text(result.pdf), rebuilt: result.preambleRebuilt,
          used: result.preambleSnapshot, settled: result.telemetry?.referencesSettled }
      }
      try {
        await compiler.init()
        const initial = await compile()
        if (scenario === 'reference convergence') return { initial }
        if (scenario === 'format checkpoint' &&
          !await compiler.prepareIncrementalCompile('main.tex', source.indexOf('Tail original')))
          throw new Error('The test did not prepare the format checkpoint')
        const changed = source.replace('Aa', 'BB')
        compiler.setFile('main.tex', changed)
        const edited = await compile()
        compiler.setFile('main.tex', changed.replace('Body.', 'Body edited.').replace('Tail original', 'Tail edited'))
        const repeated = await compile()
        if (scenario !== 'preamble') return { initial, edited, repeated }
        // Flush waits for the durable preamble write before replacing this worker.
        await compiler.flushCache()
        compiler.dispose()
        compiler = create(changed)
        await compiler.init()
        const restored = await compile()
        return { initial, edited, repeated, restored }
      } finally { compiler.dispose() }
    }, { scenario, year, mirror, entry })
    if (scenario === 'reference convergence') {
      expect(result.initial.text).toContain('CC')
      expect(result.initial.settled).toBe(true)
    } else {
      expect(result.initial.text).toContain('Aa')
      expect(result.edited?.text).toContain('BB')
      expect(result.repeated?.text).toContain('BB')
      expect(result.repeated?.text).not.toContain('Aa')
      if (scenario === 'preamble') {
        expect(result.edited?.rebuilt).toBe(true)
        expect(result.repeated?.used).toBe(true)
        expect(result.repeated?.rebuilt).toBe(false)
        expect(result.restored?.text).toContain('BB')
        expect(result.restored?.used).toBe(true)
        expect(result.restored?.rebuilt).toBe(legacyPreambleImport)
      }
    }
  })
}

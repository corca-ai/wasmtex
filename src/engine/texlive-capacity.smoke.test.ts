import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { WasmTexCompiler } from '../headless'
import { engineWorkerUrl } from './engine-assets'
import { installNodeWorkerHost, type NodeWorkerHostInstallation } from './node-host'
import { smokeTexliveProfile } from './smoke-texlive-profile'
import { CompileWorkerDriver } from './wasmtex-worker'

// Exercise actual controller + WASM limits, including a second run after heap reset.
// Point WASMTEX_SMOKE_PUBLIC_DIR at the candidate assets to qualify a release.
describe.runIf(process.env.TEXLIVE_CAPACITY_SMOKE === '1')('TeX Live capacities (#249)', () => {
  let host: NodeWorkerHostInstallation | undefined
  afterEach(() => host?.dispose())
  const profile = smokeTexliveProfile()
  const options = {
    assetBaseUrl: 'http://assets.local/',
    texliveVersion: profile.version,
    texliveUrl: profile.url,
  }

  function installHost() {
    host = installNodeWorkerHost({
      publicDir: process.env.WASMTEX_SMOKE_PUBLIC_DIR ?? join(import.meta.dirname, '../../public'),
      assetBaseUrl: options.assetBaseUrl,
    })
  }

  for (const engine of ['pdflatex', 'xelatex'] as const) {
    it(`${engine} loads more than 500 distinct fonts from the existing format`, async () => {
      installHost()
      const compiler = new WasmTexCompiler({
        ...options,
        engine,
        files: {
          'main.tex': String.raw`\documentclass{article}
\newcount\n \n=1
\loop
  \expandafter\font\csname f\the\n\endcsname=cmr10 at \the\n.5pt
  \advance\n by 1
\ifnum\n<600 \repeat
\begin{document}Capacity test.\end{document}`,
        },
      })
      try {
        await compiler.init()
        for (let run = 0; run < 2; run++) {
          const result = await compiler.compile()
          expect(result.success, result.log).toBe(true)
          expect(result.log).not.toContain('font_max)=500')
          expect(result.pdf?.length).toBeGreaterThan(0)
        }
      } finally {
        compiler.dispose()
      }
    }, 180_000)
  }

  for (const family of ['bibtex', 'bibtex8'] as const) {
    it(`${family} preserves long global and entry strings in the complete bbl`, async () => {
      installHost()
      const engine = new CompileWorkerDriver(
        engineWorkerUrl(options.assetBaseUrl, profile.version, family),
        profile.url,
        profile.version,
      )
      const authors = Array.from({ length: 60 }, (_, i) => `Family${i}, Given Middle`).join(' and ')
      const label = 'L'.repeat(400)
      try {
        await engine.init()
        // ASCII fixture: avoid a platform-dependent default CS-file lookup in BibTeX8.
        if (family === 'bibtex8') await engine.writeFile('88591lat.csf', '% ASCII fixture\n')
        await engine.writeFile(
          'main.aux',
          '\\citation{paper}\n\\bibdata{refs}\n\\bibstyle{capacity}\n',
        )
        await engine.writeFile('refs.bib', `@article{paper,author={${authors}},title={${label}}}`)
        await engine.writeFile(
          'capacity.bst',
          `ENTRY { author title } {} { label }
STRINGS { names }
FUNCTION {article} { author " " * 'names := title 'label := names write$ newline$ label write$ newline$ }
READ
ITERATE {call.type$}
`,
        )
        for (let run = 0; run < 2; run++) {
          const result = await engine.run(`compile${family}`, { url: 'main' })
          expect(result.message?.result, result.log).toBe('ok')
          expect(result.log).not.toContain('string-size')
          const bbl = (await engine.readFile('main.bbl'))?.replace(/\s+/g, ' ').trim()
          expect(bbl).toBe(`${authors} ${label}`)
        }
      } finally {
        engine.terminate()
      }
    }, 60_000)
  }
})

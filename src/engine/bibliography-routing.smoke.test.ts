import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { WasmTexCompiler } from '../headless'
import { installNodeWorkerHost } from './node-host'
import { smokeTexliveProfile } from './smoke-texlive-profile'

const RUN = process.env.WASMTEX_BIBLIOGRAPHY_SMOKE === '1'
const PROFILE = smokeTexliveProfile()

describe.runIf(RUN)('native bibliography routing and lite output', () => {
  it('resolves class-loaded citations and prints both supported sort orders', async () => {
    const assetBaseUrl = 'http://assets.local/'
    const host = installNodeWorkerHost({
      publicDir: process.env.WASMTEX_SMOKE_PUBLIC_DIR ?? resolve('public'),
      assetBaseUrl,
    })
    const compiler = new WasmTexCompiler({
      assetBaseUrl,
      texliveVersion: PROFILE.version,
      texliveUrl: PROFILE.url,
      files: {
        'main.tex': String.raw`\documentclass{custom}
\begin{document}Cite \cite{b,a}.\printbibliography\end{document}`,
        'custom.cls': '\\ProvidesClass{custom}\\LoadClass{article}',
        'REFS.BIB': `@book{a,author={Alpha, Alice},title={First Title},year={2025}}
@book{b,author={Beta, Bob},title={Second Title},year={2026}}`,
      },
    })
    try {
      await compiler.init()
      for (const [style, sort, keys] of [
        ['numeric', 'nty', ['a', 'b']],
        ['numeric', 'none', ['b', 'a']],
        ['authoryear', 'nty', ['a', 'b']],
        ['authoryear', '', ['a', 'b']],
        ['numeric', 'nty', ['a&b<c>', 'b']],
      ] as const) {
        const [alpha, beta] = [...keys].sort()
        compiler.setFile(
          'main.tex',
          String.raw`\documentclass{custom}
\begin{document}\section{Current}\label{current}Reference \ref{current}.
Cite \cite{${beta},${alpha}}.\printbibliography\end{document}`,
        )
        compiler.setFile(
          'REFS.BIB',
          `@book{${alpha},author={Alpha, Alice},title={First Title},year={2025}}
@book{${beta},author={Beta, Bob},title={Second Title},year={2026}}`,
        )
        compiler.setFile(
          'custom.cls',
          String.raw`\ProvidesClass{custom}\LoadClass{article}
\RequirePackage[style=${style}${sort ? `,sorting=${sort}` : ''}]{biblatex}\addbibresource{REFS.BIB}
\AtEveryBibitem{\typeout{WASMTEX-BIB-KEY:\thefield{entrykey}}}`,
        )
        const result = await compiler.compile()
        expect(result.success, result.log).toBe(true)
        expect(result.pdf?.length).toBeGreaterThan(0)
        expect(
          result.errors.filter((error) => error.severity === 'error'),
          result.log,
        ).toEqual([])
        expect(result.log).not.toMatch(/Citation .+ undefined|Empty bibliography/)
        expect(result.log).not.toMatch(/undefined references|Please rerun LaTeX/)
        expect(result.telemetry?.referencesSettled).toBe(true)
        expect(
          [...result.log.matchAll(/WASMTEX-BIB-KEY:([^\r\n]+)/g)].map((match) => match[1]),
        ).toEqual(keys)
      }
    } finally {
      compiler.dispose()
      host.dispose()
    }
  }, 180_000)
})

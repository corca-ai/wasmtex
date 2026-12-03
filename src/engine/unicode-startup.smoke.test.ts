import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { WasmTexLuatexEngine } from './luatex-engine'
import { installNodeWorkerHost } from './node-host'
import { smokeTexliveProfile } from './smoke-texlive-profile'
import { WasmTexXetexEngine } from './xetex-engine'

const RUN = process.env.WASMTEX_UNICODE_STARTUP_SMOKE === '1'
const PROFILE = smokeTexliveProfile()

describe.runIf(RUN)('Unicode worker restart', () => {
  it.each([
    ['xelatex', WasmTexXetexEngine],
    ['lualatex', WasmTexLuatexEngine],
  ] as const)(
    '%s reinstalls its retained format into a new worker',
    async (_name, Engine) => {
      const assetBaseUrl = 'http://assets.local/'
      const host = installNodeWorkerHost({
        publicDir: process.env.WASMTEX_SMOKE_PUBLIC_DIR ?? resolve('public'),
        assetBaseUrl,
      })
      const engine = new Engine({
        assetBaseUrl,
        texliveVersion: PROFILE.version,
        texliveUrl: PROFILE.url,
      })
      try {
        for (const session of [0, 1]) {
          await engine.init()
          await engine.writeFile(
            'main.tex',
            `\\documentclass{article}\\begin{document}Session ${session}.` +
              `\\typeout{WORKER-SESSION-${session}}\\end{document}`,
          )
          engine.setMainFile('main.tex')
          const result = await engine.compile()
          expect(result.success, result.log).toBe(true)
          expect(result.pdf?.length).toBeGreaterThan(0)
          expect(result.log).toContain(`WORKER-SESSION-${session}`)
          engine.terminate()
        }
      } finally {
        engine.terminate()
        host.dispose()
      }
    },
    180_000,
  )
})

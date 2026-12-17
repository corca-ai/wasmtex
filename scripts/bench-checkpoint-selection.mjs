import { chromium, webkit, firefox } from 'playwright'
import { createServer } from 'vite'
const server = await createServer({ configFile: false, server: { host: '127.0.0.1', port: 0 } })
await server.listen()
try {
  for (const engine of [chromium, webkit, firefox]) {
    const browser = await engine.launch()
    try {
      for (const path of ['report/baseline', 'lib', 'lib', 'report/baseline']) {
        const p = await browser.newPage()
        await p.goto(server.resolvedUrls.local[0] + 'package.json')
        const res = await p.evaluate(async (path) => {
          const { HeapCheckpointCompiler } = await import(
            '/' + path + '/engine/heap-checkpoints.js'
          )
          const { firstDifference } = await import('/' + path + '/engine/checkpoint-boundaries.js')
          const text = ('a'.repeat(511) + '\n').repeat(2048)
          const changed = text.slice(0, -1) + '!'
          const files = new Map([
            ['main.tex', 'x'],
            ['a.tex', text],
          ])
          const hc = new HeapCheckpointCompiler(
            { supportsHeapCheckpoints: true, dropHeapCheckpoints: async () => {} },
            { maxCheckpoints: 16 },
          )
          hc.noteFull('x', files, {
            heapCheckpoints: Array.from({ length: 16 }, (_, i) => ({
              line: 1 + 128 * i,
              id: String(i),
              bytes: 1,
              inputs: ['/work/main.tex', '/work/a.tex'],
              path: 'a.tex',
              prefixSafe: true,
              inputsComplete: true,
            })),
          })
          const select = [],
            edit = []
          for (let r = 0; r < 15; r++) {
            const t = performance.now()
            for (let i = 0; i < 10; i++)
              if (hc.previewCheckpointForEdit('x', files, 'a.tex', text.length) !== '15')
                throw Error('selection')
            const mid = performance.now()
            for (let i = 0; i < 10; i++)
              if (firstDifference(text, changed) !== text.length - 1) throw Error('offset')
            if (r >= 4) {
              select.push((mid - t) / 10)
              edit.push((performance.now() - mid) / 10)
            }
          }
          return [select.sort((a, b) => a - b)[5], edit.sort((a, b) => a - b)[5]]
        }, path)
        console.log(browser.version(), path, res)
        await p.close()
      }
    } finally {
      await browser.close()
    }
  }
} finally {
  await server.close()
}

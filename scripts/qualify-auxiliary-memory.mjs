#!/usr/bin/env node
// Real browser workers: alternate exact assets, compare output/diagnostics and
// measure worker initialization, first/repeated/changed/rejected/recovery jobs.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, extname, resolve, relative, join } from 'node:path'
import { chromium, webkit, firefox } from '@playwright/test'

const args = process.argv.slice(2)
const arg = (key, fallback) => { const at = args.indexOf(`--${key}`); return at < 0 ? fallback : args[at + 1] }
const baseline = resolve(arg('baseline'))
const candidate = resolve(arg('candidate'))
const year = arg('year', '2026')
const mirror = arg('texlive-url')
const browserName = arg('browser', 'chromium')
const repetitions = Number(arg('repetitions', '5'))
const output = resolve(arg('out', 'report/auxiliary-memory.json'))
assert.ok(['2025', '2026'].includes(year) && mirror?.endsWith(`/${year}/`))
assert.ok(Number.isSafeInteger(repetitions) && repetitions >= 1 && repetitions <= 20)
assert.ok(['chromium', 'webkit', 'firefox'].includes(browserName))
const responseCache = new Map()
let misses = 0
const server = createServer(async (req, res) => {
  try {
    const path = new URL(req.url, 'http://localhost').pathname
    if (path === '/') { res.end('<html><body>Auxiliary worker qualification</body></html>'); return }
    if (path.startsWith('/mirror/')) {
      const url = mirror + path.slice('/mirror/'.length)
      if (!responseCache.has(url)) {
        misses++
        const result = await fetch(url)
        assert.ok([200, 404].includes(result.status), `${result.status}: ${url}`)
        responseCache.set(url, { status: result.status, body: Buffer.from(await result.arrayBuffer()) })
      }
      const cached = responseCache.get(url)
      res.writeHead(cached.status).end(cached.body)
      return
    }
    const match = /^\/(baseline|candidate)\/(.+)$/.exec(path)
    assert.ok(match)
    const base = match[1] === 'baseline' ? baseline : candidate
    const file = resolve(base, match[2])
    assert.ok(!relative(base, file).startsWith('..'))
    res.setHeader('Content-Type', extname(file) === '.js' ? 'text/javascript' : 'application/wasm')
    res.end(await readFile(file))
  } catch (error) { console.error(error); res.writeHead(500).end(String(error)) }
})
await new Promise(r => server.listen(0, '127.0.0.1', r))
const browser = await ({ chromium, webkit, firefox })[browserName].launch()
const baseUrl = `http://127.0.0.1:${server.address().port}`
const digest = bytes => createHash('sha256').update(bytes).digest('hex')
const report = { browser: browser.version(), browserName, node: process.version, platform: process.platform,
  baseline, candidate, mirror, year, inputs: {}, samples: [],
  limitations: 'Fresh browser context and worker per sample, one browser process; wasm code caching can persist. Latency is local asset delivery with prepared immutable mirror responses. Snapshot storage is not process RSS.' }
await mkdir(dirname(output), { recursive: true })
const cleanLog = text => text.replace(/(?:Sorting|Output written|Time spent)[^\n]*seconds?[^\n]*/g, line => line.replace(/\d+(?:\.\d+)? seconds?/g, '<time> seconds'))
try {
  for (const family of ['bibtex', 'bibtex8', 'makeindex']) {
    report.inputs[family] = {}
    for (const [name, directory] of Object.entries({ baseline, candidate }))
      report.inputs[family][name] = Object.fromEntries(await Promise.all(['worker.js', 'js', 'wasm'].map(async suffix => {
        const filename = `wasmtex-${family}.${suffix}`
        return [filename, digest(await readFile(join(directory, filename)))]
      })))
    let reference
    for (let repeat = -1; repeat < repetitions; repeat++) {
      for (const arm of repeat % 2 ? ['baseline', 'candidate'] : ['candidate', 'baseline']) {
        const context = await browser.newContext()
        try {
          const page = await context.newPage()
          await page.goto(baseUrl)
          const beforeMisses = misses
          const sample = await page.evaluate(async ({ family, arm }) => {
            const began = performance.now()
            const worker = new Worker(`/${arm}/wasmtex-${family}.worker.js`)
            globalThis.auxiliaryWorker = worker
            const wait = command => new Promise((resolve, reject) => {
              const timer = setTimeout(() => reject(Error(`Timeout: ${command ?? 'init'}`)), 120000)
              worker.onerror = error => { clearTimeout(timer); reject(Error(error.message)) }
              worker.onmessage = event => {
                if (event.data.cmd !== command) return
                clearTimeout(timer)
                resolve(event.data)
              }
            })
            const ready = await wait(undefined)
            if (ready.result !== 'ok') throw Error('Worker initialization failed')
            const initMs = performance.now() - began
            worker.postMessage({ cmd: 'settexliveurl', url: `${location.origin}/mirror/` })
            const call = async (data, command = data.cmd) => {
              const promise = wait(command)
              worker.postMessage(data)
              return promise
            }
            const write = async (url, src) => {
              const result = await call({ cmd: 'writefile', url, src })
              if (result.result !== 'ok') throw Error(`write failed: ${url}`)
            }
            const read = async url => (await call({ cmd: 'readfile', url })).data
            const stages = []
            await write(family, '')
            for (const stage of ['first', 'repeat', 'changed', 'rejected', 'recovery']) {
              const bad = stage === 'rejected'
              const changed = stage === 'changed'
              const title = changed ? 'Changed exact bibliography title' : 'Exact bibliography title'
              if (family === 'makeindex') {
                const entries = Array.from({ length: 1200 }, (_, i) => `\\indexentry{Entry ${i % 113}}{${i + (changed ? 7 : 1)}}`).join('\n')
                await write('main.idx', bad ? 'malformed index entry\n' : entries)
              } else {
                await write('main.aux', bad ? '\\relax\n' : '\\relax\n\\citation{*}\n\\bibstyle{plain}\n\\bibdata{refs}\n')
                await write('refs.bib', Array.from({ length: 120 }, (_, i) => `@book{ref${i},author={Author ${i}},title={${title} ${i}},year={2026},publisher={Press}}`).join('\n'))
              }
              const start = performance.now()
              const result = await call({ cmd: `compile${family}`, url: 'main' }, 'compile')
              const ms = performance.now() - start
              if (!bad && result.result !== 'ok') throw Error(result.log)
              const output = await read(`main.${family === 'makeindex' ? 'ind' : 'bbl'}`)
              if (!bad && !output) throw Error('Missing native output')
              stages.push({ stage, ms, result: result.result, log: result.log, output })
            }
            return { initMs, stages }
          }, { family, arm })
          const worker = page.workers().find(w => w.url().includes(`wasmtex-${family}.worker.js`))
          sample.memory = await worker.evaluate(() => ({
            capacity: wasmMemory.buffer.byteLength,
            snapshot: self.initmem.byteLength,
          }))
          sample.misses = misses - beforeMisses
          const semantics = sample.stages.map(({ stage, result, log, output }) => ({ stage, result, log: cleanLog(log), output }))
          reference ??= semantics
          assert.deepEqual(semantics, reference, `${family} ${arm} repeat ${repeat}`)
          assert.equal(sample.stages[0].output, sample.stages[1].output, 'Repeat changed native output')
          assert.equal(sample.stages[0].output, sample.stages[4].output, 'Failed native job poisoned recovery')
          assert.notEqual(sample.stages[0].output, sample.stages[2].output, 'Changed input had no effect')
          if (repeat >= 0) {
            assert.equal(sample.misses, 0, 'Unprepared mirror traffic during measurement')
            report.samples.push({ family, arm, repeat, ...sample })
          }
          console.log(JSON.stringify({ family, arm, repeat, initMs: sample.initMs, memory: sample.memory }))
          await writeFile(output, JSON.stringify(report, null, 2) + '\n')
        } finally { await context.close() }
      }
    }
  }
  report.passed = true
  await writeFile(output, JSON.stringify(report, null, 2) + '\n')
} finally { await browser.close(); server.close() }

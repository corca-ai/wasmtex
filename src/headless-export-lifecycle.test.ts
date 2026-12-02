import { afterEach, expect, it, vi } from 'vitest'
import { checkpointEngine } from './__tests__/heap-checkpoint-engine'
import * as accessible from './engine/accessible-export'
import * as factory from './engine/compile-engine'
import { WasmTexCompiler } from './headless'

afterEach(() => vi.restoreAllMocks())

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((yes) => {
    resolve = yes
  })
  return { promise, resolve }
}

const tagging: accessible.PdfTaggingReport = {
  tagged: false,
  lang: null,
  uaPart: null,
  figures: 0,
  figuresWithAlt: 0,
  headings: 0,
  tables: 0,
  title: null,
}
const source = '\\documentclass{article}\n\\begin{document}Original\\end{document}'

it.each([
  'file',
  'entry',
  'project',
  'dispose',
] as const)('rejects an export finalized after the %s changed', async (change) => {
  vi.spyOn(factory, 'createCompileEngine').mockImplementation(() => checkpointEngine())
  const inspecting = deferred<void>()
  const inspected = deferred<accessible.PdfTaggingReport>()
  vi.spyOn(accessible, 'inspectPdfTagging').mockImplementation(() => {
    inspecting.resolve()
    return inspected.promise
  })
  const compiler = new WasmTexCompiler({ files: { 'main.tex': source, 'other.tex': source } })
  await compiler.init()
  const pending = compiler.exportAccessiblePdf()
  const rejected = expect(pending).rejects.toMatchObject({ name: 'AbortError' })
  await inspecting.promise
  if (change === 'file') compiler.setFile('main.tex', source.replace('Original', 'Edited'))
  else if (change === 'entry') compiler.setMainFile('other.tex')
  else if (change === 'project') await compiler.loadProject({ 'main.tex': source })
  else compiler.dispose()
  inspected.resolve(tagging)
  try {
    await rejected
    await compiler.init()
    await expect(compiler.exportAccessiblePdf()).resolves.toMatchObject({
      result: { success: true },
    })
  } finally {
    compiler.dispose()
  }
})

it('does not start a sibling from source captured before lazy export setup was invalidated', async () => {
  const create = vi
    .spyOn(factory, 'createCompileEngine')
    .mockImplementation(() => checkpointEngine())
  const compiler = new WasmTexCompiler({ files: { 'main.tex': source } })
  await compiler.init()
  const pending = compiler.exportAccessiblePdf()
  const rejected = expect(pending).rejects.toMatchObject({ name: 'AbortError' })
  compiler.setFile('main.tex', source.replace('Original', 'Edited'))
  try {
    await rejected
    expect(create).toHaveBeenCalledOnce()
  } finally {
    compiler.dispose()
  }
})

it('rejects an overlapping export while preserving the first export owner', async () => {
  const started = deferred<void>()
  const completed = deferred<void>()
  vi.spyOn(factory, 'createCompileEngine').mockImplementation(() => {
    const engine = checkpointEngine()
    engine.compile.mockImplementation(async () => {
      started.resolve()
      await completed.promise
      return {
        success: true,
        pdf: new Uint8Array([1]),
        log: '',
        errors: [],
        compileTime: 1,
        synctex: null,
      }
    })
    return engine
  })
  vi.spyOn(accessible, 'inspectPdfTagging').mockResolvedValue(tagging)
  const compiler = new WasmTexCompiler({ files: { 'main.tex': source } })
  const settled = <T>(promise: Promise<T>) =>
    promise.then(
      (value) => ({ status: 'fulfilled' as const, value }),
      (reason: unknown) => ({ status: 'rejected' as const, reason }),
    )
  try {
    await compiler.init()
    const first = settled(compiler.exportAccessiblePdf())
    await started.promise
    const second = settled(compiler.exportAccessiblePdf())
    // Give the second request time to reach its admission boundary before the
    // first engine responds. Its attempted admission must not mutate the owner.
    await new Promise<void>((resolve) => setTimeout(resolve, 0))
    const third = settled(compiler.exportAccessiblePdf())
    completed.resolve()
    expect(await second).toMatchObject({
      status: 'rejected',
      reason: { message: expect.stringMatching(/in progress/) },
    })
    expect(await first).toMatchObject({ status: 'fulfilled', value: { result: { success: true } } })
    expect(await third).toMatchObject({
      status: 'rejected',
      reason: { message: expect.stringMatching(/in progress/) },
    })
  } finally {
    completed.resolve()
    compiler.dispose()
  }
})

import { expect, it } from 'vitest'
import { VirtualFS } from '../fs/virtual-fs'
import { projectText, snapshotWithMain } from './project-text'

it('preserves sorted text snapshots through replacement, removal and sync', () => {
  const fs = new VirtualFS({ empty: true })
  fs.writeFile('z.tex', 'old')
  fs.writeFile('a.tex', '')
  fs.writeFile('image.tex', Uint8Array.of(1))
  fs.writeFile('other.sty', 'style')
  const old = projectText(fs)
  fs.markSynced()
  expect(snapshotWithMain(projectText(fs), 'a.tex', '')).toBe(old)
  fs.writeFile('z.tex', 'new')
  const next = projectText(fs)
  fs.deleteFile('a.tex')
  expect([...projectText(fs)]).toEqual([['z.tex', 'new']])
  expect([...next]).toEqual([
    ['a.tex', ''],
    ['z.tex', 'new'],
  ])
  expect([...old]).toEqual([
    ['a.tex', ''],
    ['z.tex', 'old'],
  ])
  expect(snapshotWithMain(next, 'a.tex', 'override').get('a.tex')).toBe('override')
  expect(next.get('a.tex')).toBe('')
})

it('isolates caller-owned maps even when the main file is identical', () => {
  const files = new Map([
    ['main.tex', ''],
    ['part.tex', 'before'],
  ])
  const saved = snapshotWithMain(files, 'main.tex', '')
  files.clear()
  expect(saved.get('part.tex')).toBe('before')
})

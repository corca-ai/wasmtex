import { gzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { mergeTailSynctex } from './synctex-merge'
import { SynctexParser } from './synctex-parser'

const header = `SyncTeX Version:1
Input:1:main.tex
Output:pdf
Magnification:1000
Unit:1
X Offset:0
Y Offset:0
Content:
`
const sheet = (page: number, records: string) => `{${page}\n${records}\n}${page}\n`
const finish = 'Postamble:\nCount:10\nPost scriptum:\n'
const pt = (sp: number) => (sp / 65536) * (72 / 72.27)

describe('SyncTeX record compatibility (#250)', () => {
  it('reuses the last vertical coordinate across node kinds, input records and pages', () => {
    const parser = new SynctexParser()
    const records = [
      '[1,1:0,6553600:13107200,6553600,0',
      '(1,2:65536,655360:655360,65536,32768',
      'x1,2:131072,=',
      'r1,3:196608,1310720:65536,32768,0',
      'Input:2:chapter.tex',
      'g2,4:262144,=',
      ')',
      ']',
    ].join('\n')
    const data = parser.parseText(header + sheet(1, records) + sheet(2, 'x2,5:327680,=') + finish)
    expect(data.pages.get(1)?.map((n) => n.v)).toEqual([
      pt(6553600),
      pt(655360),
      pt(655360),
      pt(1310720),
      pt(1310720),
    ])
    expect(data.pages.get(2)?.[0]?.v).toBe(pt(1310720))
    // State belongs to one parse, even when the parser object is reused.
    const fresh = parser.parseText(header + sheet(1, 'x1,1:0,=') + finish)
    expect(fresh.pages.get(1)?.[0]?.v).toBe(pt(-1))
  })

  it('preserves rule dimensions, tree membership and forward source indexing', () => {
    const parser = new SynctexParser()
    const data = parser.parseText(
      header +
        sheet(
          1,
          '[1,1:0,6553600:13107200,6553600,0\n(1,7:65536,655360:655360,65536,32768\nr1,7:131072,=:196608,32768,16384\n)\n]',
        ) +
        finish,
    )
    const rule = data.pages.get(1)?.[2]
    expect(rule).toMatchObject({
      type: 'rule',
      line: 7,
      h: pt(131072),
      v: pt(655360),
      width: pt(196608),
      height: pt(32768),
      depth: pt(16384),
      children: [],
    })
    expect(rule?.parent?.children).toContain(rule)
    expect(data.friendIndex?.get('1:7')).toContain(rule)
    expect(parser.forwardLookupAll(data, 'main.tex', 7)).toHaveLength(1)
    expect(parser.inverseLookupDetailed(data, 1, pt(131072), pt(655360))).toMatchObject({
      source: { file: 'main.tex', line: 7 },
      nodeType: 'rule',
      region: { x: pt(131072), width: pt(196608), height: expect.closeTo(pt(49152), 10) },
    })
  })

  it('retains rule-only records without using them as nearest-node fallback targets', () => {
    const parser = new SynctexParser()
    const data = parser.parseText(header + sheet(1, 'r1,7:65536,655360:196608,32768,0') + finish)
    expect(data.pages.get(1)).toHaveLength(1)
    expect(parser.inverseLookup(data, 1, pt(65536), pt(655360))).toBeNull()
  })

  it('applies magnification to coordinates but not header offsets', () => {
    const parser = new SynctexParser()
    const source =
      header
        .replace('Magnification:1000', 'Magnification:1200')
        .replace('Unit:1', 'Unit:2')
        .replace('X Offset:0', 'X Offset:65536')
        .replace('Y Offset:0', 'Y Offset:32768') +
      sheet(
        1,
        '[1,1:65536,6553600:13107200,6553600,0\n(1,2:65536,655360:655360,65536,32768\nx1,2:131072,655360\n)\n]',
      ) +
      finish
    const data = parser.parseText(source)
    // TeX Live 2025 reference CLI, source 143f1723: synctex view -i 2:0:main.tex.
    const box = data.pages.get(1)?.[1]
    expect(box?.h).toBeCloseTo(4.383562, 5)
    expect(box?.v).toBeCloseTo(24.906601, 5)
    expect(box?.width).toBeCloseTo(23.910336, 5)
  })

  it('isolates different raw/gzip streams across cooperative repeat-coordinate boundaries', async () => {
    const parser = new SynctexParser()
    const stream = (v: number, compact: boolean) =>
      header +
      sheet(
        1,
        `[1,1:0,${v}:13107200,6553600,0\n(1,2:65536,${v}:655360,65536,32768\n` +
          Array.from({ length: 16000 }, (_, i) => `x1,${i + 3}:131072,${compact ? '=' : v}`).join(
            '\n',
          ) +
          '\n)\n]',
      ) +
      finish
    // Each stream sets v only before the first yield. Every later leaf reuses it,
    // including the first record after each cooperative boundary.
    const first = stream(655360, true)
    const second = stream(1310720, true)
    expect(first.length).toBeGreaterThan(256 * 1024)
    const [raw, other, zipped] = await Promise.all([
      parser.parse(new TextEncoder().encode(first)),
      parser.parse(new TextEncoder().encode(second)),
      parser.parse(gzipSync(second)),
    ])
    for (const [data, expected] of [
      [raw, pt(655360)],
      [other, pt(1310720)],
      [zipped, pt(1310720)],
    ] as const) {
      const nodes = data.pages.get(1) ?? []
      expect(nodes).toHaveLength(16002)
      expect(nodes.map((node) => node.v)).toEqual(Array(16002).fill(expected))
      expect(nodes[1]?.children).toHaveLength(16000)
    }
  })

  it('keeps compressed rules and source columns through incremental tail merging', () => {
    const parser = new SynctexParser()
    const records =
      '[1,1:0,6553600:13107200,6553600,0\n(1,2:65536,655360:655360,65536,32768\nr1,2,8:131072,=:196608,32768,16384\n)\n]'
    const head = parser.parseText(header + sheet(1, records) + finish)
    const tail = parser.parseText(
      header.replace('main.tex', 'tail.tex') + sheet(1, records) + finish,
    )
    const merged = mergeTailSynctex({
      head,
      tail,
      headPageCount: 1,
      tailLineOffset: 10,
      mainFile: 'main.tex',
      tailFile: 'tail.tex',
    })
    expect(merged?.friendIndex?.get('1:12')?.find((n) => n.type === 'rule')).toMatchObject({
      page: 2,
      line: 12,
      column: 8,
      v: pt(655360),
    })
    expect(merged && parser.forwardLookupAll(merged, 'main.tex', 12)).toHaveLength(1)
  })
})

#!/usr/bin/env node
import { createHash } from 'node:crypto'
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { composeFormatReceipt, validateBuildReceipt } from './lib/engine-build-receipt.mjs'

// Preserve the original generation receipt even after Actions expires its run.
// These hashes cover the complete embedded schema-1 receipt, including file
// hashes, rather than the enclosing assembly, which changes on engine updates.

const origins = {
  '2025/pdftex/33882993861': '7f6380297137a5069dbb42fa435e7975b4a3fcdd81d7176e330295394e96b568',
  '2025/xetex/33882993816': '496162025ff5e7a0207017de61a9c74db36dc1aedcc9d2b8f83aa1c3ea8c84fc',
  '2025/luahbtex/41850257797': '02dc73b7b5b313c2ba989b9c2c2e5346a8c37187638ca6da0c315534468109e3',
  '2026/pdftex/33885489901': '6b37002a4956305d548fefe23a7e7bbcd33dcd9fe3925b0751aeb8acc6d7dcff',
  '2026/xetex/33885502236': '2a2dddf755e9ac9878bd4e220a7872314c6c6c83db930ccb6db61a7d4ff149d3',
  '2026/luahbtex/41850257797': '0fb83826e86e18bc8103db83e6ac6740f1fd8823751810bd8ef2f53c0c94df64',
}

function digest(bytes) {
  return createHash('sha256').update(bytes).digest('hex')
}

async function publishedFormats({ year, family, run, directory, config, request = fetch }) {
  const expected = origins[`${year}/${family}/${run}`]
  if (!expected) throw new Error('No pinned format generation for this run')
  async function download(name) {
    const response = await request(`https://corca-ai.github.io/wasmtex/wasmtex/${year}/${name}`)
    if (!response.ok) throw new Error(`${name} download failed with ${response.status}`)
    return Buffer.from(await response.arrayBuffer())
  }
  const assembly = JSON.parse(await download(`BUILD-RECEIPT.${family}.json`))
  const formats = assembly.generationReceipts?.formats
  if (!formats || digest(JSON.stringify(formats)) !== expected) {
    throw new Error('Published format receipt does not match the pinned generation')
  }
  const failures = validateBuildReceipt(formats, { config })
  if (failures.length) throw new Error(failures.join('\n'))
  for (const file of formats.files.filter(file => /\.fmt(?:\.gz)?$/.test(file.name))) {
    const bytes = await download(file.name)
    if (bytes.length !== file.bytes || digest(bytes) !== file.sha256) {
      throw new Error(`Published format mismatch for ${file.name}`)
    }
    writeFileSync(join(directory, file.name), bytes)
  }
  return formats
}

const args = Object.fromEntries(Array.from({ length: (process.argv.length - 2) / 2 }, (_, i) =>
  [process.argv[2 + i * 2], process.argv[3 + i * 2]]))
for (const key of ['--year', '--assets', '--formats', '--family']) {
  if (!args[key]) throw new Error(`missing ${key}`)
}
if (!['2025', '2026'].includes(args['--year'])) throw new Error('unsupported annual line')
if (!['pdftex', 'xetex', 'luahbtex'].includes(args['--family'])) throw new Error('unsupported format family')
const config = JSON.parse(readFileSync(new URL(`./corresponding-source-${args['--year']}.json`, import.meta.url)))
const filename = `BUILD-RECEIPT.${args['--family']}.json`
const assets = resolve(args['--assets'])
const baseline = resolve(args['--formats'])
if (assets === baseline) throw new Error('generation inputs must be distinct directories')
const engine = JSON.parse(readFileSync(join(assets, filename)))
const run = args['--published-run']
const formats = run
  ? await publishedFormats({ year: args['--year'], family: args['--family'], run, directory: baseline, config })
  : JSON.parse(readFileSync(join(baseline, filename)))
for (const [receipt, actualDirectory] of [[engine, assets], [formats, run ? undefined : baseline]]) {
  const failures = validateBuildReceipt(receipt, { config, actualDirectory })
  if (failures.length) throw new Error(failures.join('\n'))
}
// A pinned baseline may be the engine run itself. Both inputs have been
// verified above; preserve its original receipt bytes and registered identity.
if (JSON.stringify(engine) === JSON.stringify(formats)) {
  console.log(`${args['--year']} ${engine.family}: format already belongs to this engine receipt`)
  process.exit(0)
}
const composed = composeFormatReceipt({ engine, formats, config })
for (const file of composed.files) {
  if (/\.fmt(?:\.gz)?$/.test(file.name)) copyFileSync(join(baseline, file.name), join(assets, file.name))
}
const failures = validateBuildReceipt(composed, { config, actualDirectory: assets })
if (failures.length) throw new Error(failures.join('\n'))
writeFileSync(join(assets, filename), `${JSON.stringify(composed, null, 2)}\n`)
console.log(`${args['--year']} ${engine.family}: engine ${engine.sourceRevision}, unchanged formats ${formats.sourceRevision}`)

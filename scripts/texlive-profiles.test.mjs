import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import test from 'node:test'
import {
  buildRunsFor,
  validateEngineReleaseComponents,
} from './lib/engine-release-components.mjs'

const root = resolve(import.meta.dirname, '..')
const value = JSON.parse(readFileSync(resolve(root, 'scripts/texlive-profiles-2026.json'), 'utf8'))
const licenseManifest = JSON.parse(
  readFileSync(resolve(root, 'public/wasmtex/2026/LICENSE-MANIFEST.json'), 'utf8'),
)
const releaseComponentsConfig = JSON.parse(
  readFileSync(resolve(root, 'scripts/engine-release-components.json'), 'utf8'),
)
const sha256 = /^[a-f0-9]{64}$/
const releaseId = /^2026-[a-f0-9]{16}$/
const revision = /^2026-[a-f0-9]{16}$/

test('2026 profiles expose only exact immutable mirror and engine identities', () => {
  assert.equal(value.schemaVersion, 3)
  assert.equal(value.texliveYear, '2026')
  assert.deepEqual(
    value.profiles.map((profile) => profile.id),
    ['2026-initial', '2026-20260826', '2026-20260826-8b79469', '2026-20260826-189e605', '2026-20260826-ef72b73', '2026-20260826-52bd7d6', '2026-20260826-b614b6f', '2026-20260826-6d5129f', '2026-20260826-dce598a', '2026-20260826-76825fe', '2026-20260826-9147f57', '2026-20260826-16ccfa6', '2026-20260826-6ecd87c', '2026-20260826-ba0b219', '2026-20260826-e688469', '2026-20260826-3c2c13b', '2026-20260826-d64ba6b', '2026-20260826-4c355db', '2026-20260826-b6584b4', '2026-20260826-47ff73b', '2026-20260826-0e90bf7', '2026-20260826-a2ba15e', '2026-20260826-dbaca62', '2026-20260826-4dbc8d3', '2026-20260826-f5d9443', '2026-20260826-e70bd01', '2026-20261202-a67ed2c', '2026-20261203-6890bd2', '2026-20261228-53edf88', '2026-20261229-d9b9285'],
  )
  for (const profile of value.profiles) {
    assert.match(profile.mirror.revision, revision)
    assert.match(profile.mirror.provenanceSha256, sha256)
    assert.equal(
      profile.mirror.url,
      `https://texlive.corca.ai/snapshots/${profile.mirror.revision}/2026/`,
    )
    assert.ok(!profile.mirror.url.includes('/latest/'))
    assert.ok(Number.isSafeInteger(profile.mirror.objects) && profile.mirror.objects > 0)
    assert.match(profile.engine.releaseId, releaseId)
    assert.equal(profile.engine.tag, `engine-${profile.engine.releaseId}`)
    assert.ok(profile.engine.sourceRevisions.length > 0)
    assert.deepEqual(
      profile.engine.sourceRevisions,
      [...new Set(profile.engine.sourceRevisions)].sort(),
    )
    for (const sourceRevision of profile.engine.sourceRevisions) {
      assert.match(sourceRevision, /^[a-f0-9]{40}$/)
    }
    assert.match(profile.engine.correspondingSourceSha256, sha256)
    // Profiles from before Metafont stay as published.
    const families = Object.keys(profile.engine.buildRuns).sort()
    assert.deepEqual(families.filter((family) => family !== 'metafont'), [
      'bibtex8',
      'luahbtex',
      'makeindex',
      'pdftex-bibtex',
      'xetex',
    ])
    assert.equal(new Set(Object.values(profile.engine.buildRuns)).size, families.length)
    assert.equal(profile.qualification.browserGoldens, 7)
    assert.equal(profile.qualification.nodeBrowserParity, 7)
    assert.deepEqual(profile.qualification.representativeEngines, [
      'pdflatex',
      'xelatex',
      'lualatex',
    ])
  }
})

test('checked-in 2026 distribution is legally bound to its exact engine profile', () => {
  const profile = value.profiles.find((candidate) => candidate.id === value.distributionProfileId)
  assert.ok(profile)
  const releaseComponents = validateEngineReleaseComponents(releaseComponentsConfig, '2026')
  assert.deepEqual(profile.mirror, {
    ...releaseComponents.mirror,
    objects: profile.mirror.objects,
  })
  assert.deepEqual(profile.engine.buildRuns, buildRunsFor(releaseComponents))
  assert.ok(licenseManifest.correspondingSource.url.includes(`/engine-${profile.engine.releaseId}/`))
  assert.equal(
    licenseManifest.correspondingSource.sha256,
    profile.engine.correspondingSourceSha256,
  )
})

test('2026 discovery points to a qualified immutable profile and will stop at final', () => {
  assert.equal(value.discovery.name, '2026-latest')
  assert.ok(value.profiles.some((profile) => profile.id === value.discovery.profileId))
  assert.equal(value.discovery.frozenAtFinal, false)
  assert.equal(value.finalization.status, 'pending-texlive-2027-release')
  assert.equal(value.finalization.source, 'systems/texlive/2026/tlnet-final')
  assert.equal(value.finalization.freezeDiscoveryAtFinal, true)
})

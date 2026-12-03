#!/usr/bin/env node
// Tool installations stay outside the repository; all generated TLC state is temporary.
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
const root = fileURLToPath(new URL('..', import.meta.url))
const folder = join(root, 'verification/checkpoints')
const jar = process.env.TLA2TOOLS_JAR
if (!jar) throw new Error('Set TLA2TOOLS_JAR to the pinned tla2tools.jar (see docs/formal-verification.md)')
if (createHash('sha256').update(readFileSync(jar)).digest('hex') !==
    '71c10e61d3ffe3b55549a9915142f5e2da106449d83119ee5418524ac719aae7')
  throw new Error('TLC jar does not match the pinned 1.8.0 release')
const state = mkdtempSync(join(tmpdir(), 'wasmtex-tlc-'))
try {
  const models = [
    ['CheckpointLifecycle', 'CheckpointLifecycle', null],
    ['LegacyHash', 'CheckpointLifecycle', 'HeldProofsMatch'],
    ['LegacyGeneration', 'CheckpointLifecycle', 'NoStaleCompletion'],
    ['RerunConvergence', 'RerunConvergence', null],
    ['LegacyRerunHash', 'RerunConvergence', 'NoFalseNoProgress'],
    ['LegacyRerunTraceOnly', 'RerunConvergence', 'NoFalseNoProgress'],
    ['SiblingOwnership', 'SiblingOwnership', null],
    ['LegacySiblingOwnership', 'SiblingOwnership', 'SiblingsOwned'],
    ['LegacyExportEpoch', 'SiblingOwnership', 'NoStaleExport'],
    ['ViewerOwnership', 'ViewerOwnership', null],
    ['LegacyViewerGate', 'ViewerOwnership', 'LatestDocumentKept'],
    ['LegacyViewerDestroy', 'ViewerOwnership', 'DestroyedStaysEmpty'],
    ['ViewerLoadLifecycle', 'ViewerLoadLifecycle', null],
    ['LegacyViewerLoadFailure', 'ViewerLoadLifecycle', 'FailedLoadsReleased'],
    ['UnguardedViewerAdoption', 'ViewerLoadLifecycle', 'NoStaleAdoption'],
    ['PreambleCache', 'PreambleCache', null],
    ['LegacyCacheWrite', 'PreambleCache', 'ClearIsFinal'],
    ['LegacyCachePreparation', 'PreambleCache', 'ClearIsFinal'],
    ['WorkerStartup', 'WorkerStartup', null],
    ['LegacyStartupSignal', 'WorkerStartup', 'NoRetiredIO'],
    ['LegacyStartupFailure', 'WorkerStartup', 'NoFailedIO'],
    ['LegacyStartupCompletion', 'WorkerStartup', 'NoStaleSuccess'],
  ]
  for (const [config, module, counterexample] of models) {
    const result = spawnSync(process.env.JAVA ?? 'java', ['-XX:+UseParallelGC', '-cp', resolve(jar), 'tlc2.TLC',
      '-noGenerateSpecTE', '-workers', '1', '-metadir', join(state, config), '-config', `${config}.cfg`,
      `${module}.tla`], { cwd: folder, encoding: 'utf8', timeout: 120_000 })
    const log = `${result.stdout ?? ''}${result.stderr ?? ''}`
    process.stdout.write(log)
    if (result.error || (counterexample === null
      ? result.status !== 0 || !log.includes('Model checking completed. No error has been found.')
      : result.status !== 12 || !log.includes(`Invariant ${counterexample} is violated`)))
      throw new Error(`Unexpected TLC result for ${config}: ${result.error ?? result.status}`)
  }
} finally {
  rmSync(state, { recursive: true, force: true })
}

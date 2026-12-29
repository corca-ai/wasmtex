# Unwritten pdfTeX heap ranges, 29 December 2026

pdfTeX allocates far more array space than most documents write. On macOS and
Windows, reading a page that was never written makes it resident, so snapshot,
checkpoint and reset scans cost memory for capacity no document used. The
engine now exports the ranges it has not written, and the controller skips
them. The [runtime](../engine.md) describes the policy.

Both annual builds use commit `74db7560ce46f1ac26c906f9ebfdac90fd62db2a` and
pdfTeX worker SHA-256
`b7de6bd8134ea94f34603dafacb7c6907896165bed22dec1c11cdaa3a141b71a`.
The worker grew from 109,904 to 111,542 bytes (30,465 to 30,966 with gzip -9).
Its size budget moved from 110,000 to 112,000 bytes on both lines.
In 2026 the checkpoint binary grew by 626 bytes. Formats and package mirrors
are unchanged, as are the other engine families.

| Line | Baseline | Candidate and corresponding source | Build | Annual checks |
| --- | --- | --- | --- | --- |
| 2025 | `2025-575bb3880bda8fe6` | [2025-5aa5166fd9d8c0f6](https://github.com/corca-ai/wasmtex/releases/tag/engine-2025-5aa5166fd9d8c0f6) | [run 52536671096](https://github.com/corca-ai/wasmtex/actions/runs/52536671096) | [run 52539102553](https://github.com/corca-ai/wasmtex/actions/runs/52539102553) |
| 2026 | `2026-53edf88d59201c85` | [2026-d9b9285443d10319](https://github.com/corca-ai/wasmtex/releases/tag/engine-2026-d9b9285443d10319) | [run 52536676249](https://github.com/corca-ai/wasmtex/actions/runs/52536676249) | [run 52539107512](https://github.com/corca-ai/wasmtex/actions/runs/52539107512) |

Both annual output checks reported zero differences.

## Range correctness

A skipped range must hold only zeros. An instrumented worker read every
reported range at each scan during browser editing sessions: 92 scans with the
2026 engine and 31 with the 2025 engine found no nonzero word. A separate
native-harness stress run also covered truncated format loads. Review of an
earlier candidate found that a partly loaded format could report written
memory; the released engine reports its main-memory ranges only after a format
load has set their bounds.

## Linux Chromium book measurements

The 24-chapter, 24-section workload used 16 slots and 192 MiB, in the order
baseline, candidate, candidate, baseline with five warm edits per run. Timings
are arithmetic means. The RSS column comes from separate single runs.

| Year | Mean warm edit, ms | Mean cold compile, ms | Sampled browser peak RSS, MiB |
| --- | --- | --- | --- |
| 2025 | 2,025.4 → 2,011.9 | 9,447 → 9,157 | 839.7 → 837.7 |
| 2026 | 2,457.6 → 2,420.6 | 11,494 → 11,012 | 839.8 → 837.0 |

Linux maps an unwritten page to a shared zero page when it is read, so no RSS
saving is expected there. The small timing changes are no basis for a speed
claim.

## macOS Chromium in CorTeX

A production CorTeX build served locally compiled its pdfLaTeX sample with the
2026 engines, two runs each, alternating. The renderer process fell from 1,571
and 1,624 MB to 1,286 and 1,290 MB while the document was open. These are one
machine's process totals for one document, not a general guarantee. Windows
was not measured.

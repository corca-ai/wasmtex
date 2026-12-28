# Preview transfer and bounded restore, 28 December 2026

The [paired engine build](https://github.com/corca-ai/wasmtex/actions/runs/52203515851)
uses SDK release commit `7c172cbd9c72ac743a4fc32b132b3afb0f444bc5`.
Both pdfTeX workers have SHA-256
`620f225bc0ed0ecaf88872cd95a6269e31b0ab39a515e857774a1da343b3032a`.
The worker grew from 109,073 to 109,904 bytes (29,973 to 30,440 with gzip -9).
It can send a preview snapshot directly to its sibling, bounds fragmented
restore scans and avoids repeated allocations when counting retained data.
The [runtime](../engine.md#heap-checkpoint-allocation) describes the policy.
The BibTeX controller differs only in a comment. All native binaries, core
JavaScript, format bytes and package mirrors matched the preceding releases.

| Line | Baseline | Candidate and corresponding source | Annual checks |
| --- | --- | --- | --- |
| 2025 | `2025-8c6e06bfa485b81a` | [2025-575bb3880bda8fe6](https://github.com/corca-ai/wasmtex/releases/tag/engine-2025-575bb3880bda8fe6) | [run 52205234713](https://github.com/corca-ai/wasmtex/actions/runs/52205234713) |
| 2026 | `2026-6890bd20ebd9bc85` | [2026-53edf88d59201c85](https://github.com/corca-ai/wasmtex/releases/tag/engine-2026-53edf88d59201c85) | [run 52205240345](https://github.com/corca-ai/wasmtex/actions/runs/52205240345) |

Both runs used the catalog from `f40562d1953b1c80fa0a481badf03d1a140980cf`
and the same SDK on both sides. Original format runs had expired. The assembly
checked the complete original generation receipts against pinned hashes and
checked each published format's size and SHA-256 before composing the new
receipts. Both annual output checks reported zero differences. Browser tests
covered lifecycle, preview isolation, cache identity and nested output.

## Linux Chromium book measurements

The 24-chapter, 24-section workload used 16 slots and 192 MiB. Each annual
comparison ran baseline, candidate, candidate, baseline with five warm edits
per run. Normalized PDFs, auxiliary files and diagnostics matched. Timings
are arithmetic means. The RSS column comes from separate single runs.

| Year | Mean warm edit, ms | Mean cold compile, ms | Sampled browser peak RSS, MiB |
| --- | --- | --- | --- |
| 2025 | 2,154.0 → 2,136.8 | 10,236 → 9,894 | 837.3 → 838.3 |
| 2026 | 2,634.8 → 2,604.3 | 12,601 → 12,013 | 855.1 → 834.9 |

Retained checkpoint bytes matched at each edit. Aggregate browser RSS can
double-count shared pages and polling can miss peaks. The small timing changes
and mixed RSS results give no basis for a general memory or speed guarantee.
These comparisons isolate the worker update and exclude SDK-only gains.

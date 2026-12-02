# Checkpoint scanning and auxiliary snapshots — December 2026

This record qualifies two controller optimizations after the separate
[SDK source-proof correction](checkpoint-proof-2026-12.md).
The first candidate below was superseded before publication by the
[exact cached/rerun state correction](state-evidence-2026-12.md). Its measurements
remain intermediate evidence; the final qualification at the end of this record
binds the corrected release to a fresh run of the same gates.
[Compile performance](../compile-performance.md) owns current behavior and
[formal verification](../formal-verification.md) owns the proof boundary.

## Decision and rejected alternatives

A 24-chapter, 24-section book with 16 retained checkpoints spent about 35% of
sampled worker CPU in `hcSparseImage`. Its eight-word zero and equality predicates
now batch integer OR/XOR operations, keeping the scalar tail and existing block
allocation/sharing rules. Lean quantifies these predicates over every 32-bit
pattern. Scalar-oracle tests exercise every word position, edits, reversion,
sharing and memory growth. The native engine and format bytes do not change.

BibTeX, BibTeX8 and makeindex previously retained a full independent initial heap
copy. The candidate scans the zero suffix in 64-byte SIMD blocks, then copies
only the occupied prefix. Reset still writes that prefix and clears all remaining
memory, including later growth. Lean proves partition and exact reconstruction;
actual WASM and controller tests connect its model to the implementation. The
scanner is read-only, capture is synchronous and memory is not shared. Unsupported
SIMD falls back to the full independent copy.

An earlier JavaScript-only suffix scan was rejected: its approximately 7 ms scan
of 64 MiB cost more than the approximately 4 ms full copy. The adopted 125-byte
WASM scanner avoids that regression in the measured browser workload. No TeX
capacity, checkpoint count/byte ceiling, native ABI, package or format changes
are part of this release. Persistent indexes and reference counting were not
needed; the existing ownership rules remain.

## Exact inputs

| Annual line | Baseline engine | Candidate engine | Immutable mirror |
| --- | --- | --- | --- |
| 2025 | `2025-c4f4b4aab22c9cd3` | `2025-a01e22bcaf93d25d` | `2025-2e1df8aa17d29d66` |
| 2026 | `2026-e70bd014ab144891` | `2026-85487a76c28d7559` | `2026-d26706764b740276` |

The baseline component catalog is commit
`cd94dd34426c31d8c2c16ac6fe657e1fd21469c4`. Paired pdfTeX/BibTeX builds are
[2025 run 46858836482](https://github.com/corca-ai/wasmtex/actions/runs/46858836482)
and [2026 run 46858841747](https://github.com/corca-ai/wasmtex/actions/runs/46858841747),
from `9a83c05c24156e4a32bfd739773f667860a7f3af`. Both annual lines use
[BibTeX8 run 46858837423](https://github.com/corca-ai/wasmtex/actions/runs/46858837423)
and [makeindex run 46858837518](https://github.com/corca-ai/wasmtex/actions/runs/46858837518),
whose receipts bind merge source `734bd67a95d2bdf1ede6889c75ccd16ca084316a`.
Other families and original format-generation runs stay pinned. Every native
WASM, generated core JS and base format is byte-identical to its annual baseline;
only the four authored controllers and their provenance/metadata change.

The intermediate source archives were built and checked, but not published, by runs
[46862421714](https://github.com/corca-ai/wasmtex/actions/runs/46862421714) and
[46862427209](https://github.com/corca-ai/wasmtex/actions/runs/46862427209).
Their SHA-256 values are respectively
`e9bcb160b7fde890c734c0b3cee7124a615fbefbf5f2da3567606c5ffe228f9c` and
`313ddcbfcc619b0b863e160365c2b4a055298c518f6d2ca63dcefaa8fed01af8`.
The archives include every receipt-bound source revision, the WAT scanner and
embedded binary, build inputs and original format sources.

The pdfTeX controller grows from 105,120 to 106,180 bytes, or 334 extra bytes
with gzip-9. Each auxiliary controller adds 1,490 uncompressed bytes, or
591/594/594 gzip-9 bytes for BibTeX/BibTeX8/makeindex. Both annual pdfTeX controller
ceilings move explicitly from 106,000 to 107,000 bytes for this measured CPU
tradeoff. Other artifact and runtime ceilings remain unchanged.

## Reproduction and interpretation

The manual [qualification workflow](../../.github/workflows/checkpoint-memory-qualification.yml)
composes exact receipt-bound candidates and preserves the baseline formats. It
compares Node/browser output and lifecycle behavior, then runs each performance
probe serially on one Ubuntu 24.04 runner. Each annual line has its own runner;
only within-runner baseline/candidate timings are compared.

`qualify-auxiliary-memory.mjs` alternates baseline and candidate workers seven
pairs per tool and browser, after preparing immutable mirror responses. It
checks first, repeated, changed, rejected and recovered jobs against exact output
and diagnostic hashes. Each sample gets a fresh context/worker in one browser
process; WASM code caching may persist. These are local-delivery timings, not
cold Internet download latency. Snapshot storage is distinct from WASM capacity
and process RSS.

The whole-book probe uses 24 chapters, 24 sections, 16 checkpoints, a 192 MiB
checkpoint budget, bibliography and index. ABBA order includes six compiles per
process: initial, then five edit/revert operations. Comparisons retain every
PDF byte except dates and document IDs and compare auxiliary output and errors
exactly. Warm edits must have no new mirror misses. RSS is sampled in separate
browser processes so instrumentation does not contaminate the timing runs.
These bounds differ from a consuming application's checkpoint admission; the
measurements are not application input-to-paint percentiles or additive to the
separate SDK validation speedup.

## Qualification results

The final Linux runs passed for [2025](https://github.com/corca-ai/wasmtex/actions/runs/46865106966)
and [2026](https://github.com/corca-ai/wasmtex/actions/runs/46867762908). Each ran
nine Node/browser parity cases, 28 browser output/lifecycle cases, and root/nested
comparisons of `article.tex` and `fonts-and-microtype.tex`. Both comparison fixtures
used the preloaded `pdflatex` format. All six book PDFs, `.aux`, `.toc`, `.ind`
and diagnostics agreed across the four timing runs; the separate memory runs
also agreed. Auxiliary worker checks covered their `.bbl`/`.ind` output and
diagnostics, including rejected-input recovery, in both browsers. PDF comparison
normalizes only dates and document IDs; golden outputs were not refreshed.

The runners used Node 24.22.3, Chromium 145.0.7632.6 and WebKit 26.0 on Ubuntu
24.04. Whole-book timing used Chromium. Initial compile timing begins after
compiler initialization and includes all three settling passes; it is not total
startup latency. Each later edit used one pass with no new mirror misses.

| Line | Initial compile mean, baseline → candidate | Five-edit sequence mean, baseline → candidate | Sequence reduction |
| --- | --- | --- | --- |
| 2025 | 16.082 → 13.993 s | 21.129 → 19.210 s | 9.1% |
| 2026 | 18.838 → 15.999 s | 29.120 → 25.597 s | 12.1% |

These are means of two baseline and two candidate sequences in ABBA order,
not confidence intervals. The five edits have different costs, so pooling
their median would overstate the gain. Separate 100 ms RSS sampling observed
1,398.5 → 1,269.5 MiB for 2025 and 1,400.9 → 1,276.1 MiB for 2026, reductions of
129.0 and 124.8 MiB. Each RSS result is one process-tree sample series per arm;
shared pages can be counted more than once, polling can miss peaks, and these
observations do not establish a device-independent memory budget.

The retained auxiliary copies had the following exact sizes in every native
sample, for both years and browsers. Working WASM capacity was unchanged.

| Tool | Baseline snapshot | Candidate snapshot | Working capacity |
| --- | --- | --- | --- |
| BibTeX | 67,108,864 B | 106,496 B | 64 MiB |
| BibTeX8 | 134,217,728 B | 114,688 B | 128 MiB |
| makeindex | 67,108,864 B | 200,704 B | 64 MiB |

If all three workers are present, their independent initial copies total
421,888 B instead of 256 MiB. This sum is neither engine working memory nor RSS.
Median auxiliary timings in milliseconds follow; each cell is baseline →
candidate over seven alternating pairs. `First total` includes worker
initialization and its first compile.

| Line | Browser | Tool | Initialization | First total | Repeated compile |
| --- | --- | --- | --- | --- | --- |
| 2025 | Chromium | BibTeX | 65.1 → 30.6 | 139.1 → 104.1 | 11.3 → 6.3 |
| 2025 | Chromium | BibTeX8 | 112.4 → 41.8 | 242.7 → 170.3 | 15.1 → 9.1 |
| 2025 | Chromium | makeindex | 64.1 → 29.8 | 127.8 → 92.3 | 8.5 → 4.1 |
| 2025 | WebKit | BibTeX | 75 → 39 | 151 → 122 | 11 → 8 |
| 2025 | WebKit | BibTeX8 | 121 → 51 | 256 → 183 | 17 → 9 |
| 2025 | WebKit | makeindex | 74 → 36 | 143 → 112 | 9 → 5 |
| 2026 | Chromium | BibTeX | 53.5 → 27.4 | 103.5 → 74.2 | 14.3 → 11.9 |
| 2026 | Chromium | BibTeX8 | 89.7 → 37.1 | 171.6 → 112.4 | 22.4 → 17.3 |
| 2026 | Chromium | makeindex | 52.5 → 26.7 | 92.6 → 63.3 | 12.3 → 9.2 |
| 2026 | WebKit | BibTeX | 61 → 31 | 110 → 83 | 14 → 11 |
| 2026 | WebKit | BibTeX8 | 96 → 47 | 178 → 124 | 24 → 18 |
| 2026 | WebKit | makeindex | 57 → 32 | 100 → 75 | 12 → 9 |

Changed, rejected and recovery-stage medians also decreased in every measured
tool/browser/year combination. The isolated first-compile stage was slightly
slower for WebKit BibTeX and makeindex: 78 → 82 and 69 → 76 ms in 2025, and
50 → 51 and 42 → 44 ms in 2026. Their initialization-plus-first totals still
improved. The two annual runners had different absolute throughput; comparisons
between years would not isolate an engine effect.

## Preserved format hashes

| Line | Format | SHA-256 |
| --- | --- | --- |
| 2025 | `wasmtex-luatex.fmt.gz` | `ae8d91969476536758a18aaf6da91cb94f056b3bc568878a2852a7b8ff43e070` |
| 2025 | `wasmtex-pdftex.fmt` | `2c84dce536ab2c15d1430225ed6f18a10ef3d191e9c1e528557772ac1a8bf8dc` |
| 2025 | `wasmtex-xetex.fmt.gz` | `258e48b659a8bff856137085635995395a837463031f01699b6c98d19f25e360` |
| 2026 | `wasmtex-luatex.fmt.gz` | `1e58b5d1ee400e937c5b690cc4e34af20458c42162b0340f8c06903c40a5ed0b` |
| 2026 | `wasmtex-pdftex.fmt` | `fd1f4c0411b9bceb8562acd847b62da030b3b803b72799bff6c73dc095935bb5` |
| 2026 | `wasmtex-xetex.fmt.gz` | `0b2bb28f6de7793488fdc11cfc1f6ff42c631d93486530f879036ec4b5307513` |

## Final corrected candidate, 2026-12-02

The final candidate also fixes the preamble, format-checkpoint and rerun
collisions described in the [state-evidence record](state-evidence-2026-12.md).
The intermediate candidate above was never published. Both sides of this final
controller comparison use the 0.1.3 SDK source through Vite (`/src/headless.ts`) from
`bddfe8be1f2d271b2f7c1d3190b11660c4d32ede`; the baseline engine catalog remains
`cd94dd34426c31d8c2c16ac6fe657e1fd21469c4`. SDK-only costs and the retained-source
tradeoff remain separate measurements in the [source-proof record](checkpoint-proof-2026-12.md).

| Annual line | Final engine | Paired pdfTeX/BibTeX build | Final qualification | Source archive build |
| --- | --- | --- | --- | --- |
| 2025 | `2025-085679f90ef15c15` | [46878505581](https://github.com/corca-ai/wasmtex/actions/runs/46878505581) | [46879442668](https://github.com/corca-ai/wasmtex/actions/runs/46879442668) | [46879448918](https://github.com/corca-ai/wasmtex/actions/runs/46879448918) |
| 2026 | `2026-a67ed2c033d192f0` | [46878511916](https://github.com/corca-ai/wasmtex/actions/runs/46878511916) | [46881211834](https://github.com/corca-ai/wasmtex/actions/runs/46881211834) | [46881218154](https://github.com/corca-ai/wasmtex/actions/runs/46881218154) |

Both paired engine builds bind source `bddfe8be1f2d271b2f7c1d3190b11660c4d32ede`.
BibTeX8/makeindex and the other families retain the runs listed above. All 26
native WASM, generated core/helper JavaScript and original format files per year
are byte-identical to the annual baseline. The format hashes and immutable
mirrors listed above still apply. Source archive SHA-256 values are:

- 2025: `58370e189ec127c5195ec7c9ed762786651b937c0c94559787c3a1cfad42f08b`.
- 2026: `ffaf4a0e5cda77005cda8f3e16327c8395753e91eb5d7d5db28bba7f4fa5bf85`.

The final pdfTeX controller is 106,817 bytes (472 extra gzip-9 bytes versus the
published baseline); auxiliary deltas are unchanged. The total additional
controller transfer is 2,251 gzip-9 bytes per annual set. The 107,000-byte pdfTeX
controller ceiling remains satisfied. The archives were built without
publication from the fixed `wt/exact-format-evidence` ref, then checked against
the final receipt-bound manifests. Publishing uses that same source ref and
component inputs so the archive bytes remain reproducible.

### Correctness and environment

Both complete qualification workflows passed on Ubuntu 24.04, Node 24.22.3,
Chromium 145.0.7632.6 and WebKit 26.0. Each runs nine Node/cross-host tests,
31 Chromium lifecycle/output tests, and root/nested article and font/microtype
PDF comparisons. Preamble edits, durable restore, format checkpoints and rerun
collisions are now part of the annual browser gate and use the built SDK
(`/lib/headless.js`). Auxiliary first, repeated, changed, rejected and recovered
jobs match output and diagnostics in all seven
baseline/candidate pairs per browser. The book comparison matches all six
initial/edit PDFs plus auxiliary/index state; only dates and document IDs are
normalized, as before. Original formats are loaded, not regenerated.

The same 24-chapter × 24-section book, 16 checkpoints and 192 MiB checkpoint
ceiling runs in baseline/candidate/candidate/baseline order. Every initial
compile uses three passes, every measured warm edit one pass, and all warm
mirror-miss lists are empty. Arithmetic means below combine two independent
runs for each side. The warm sequence is five edits; initial compile excludes
engine initialization.

| Annual line | Five-edit baseline → candidate, ms | Reduction | Initial compile baseline → candidate, ms |
| --- | --- | --- | --- |
| 2025 | 18,341.30 → 16,569.25 | 9.7% | 14,597.45 → 12,387.60 |
| 2026 | 28,208.10 → 25,040.25 | 11.2% | 18,596.25 → 15,634.05 |

Separate 100 ms RSS sampling reports aggregate browser-process peaks of
1,394.09 → 1,273.23 MiB for 2025 and 1,404.78 → 1,274.59 MiB for 2026. These
single-run pairs sum shared pages across processes and may miss shorter peaks;
they are not per-tab attribution, heap capacity, an enforced budget, or a
production percentile. Retained auxiliary snapshots total 412 KiB instead of
256 MiB; working memory capacities remain 64/128/64 MiB.

### Final auxiliary timings

Values are medians of seven pairs in milliseconds. Initial total is measured
per sample before taking its median, so it need not equal the sum of medians.
This table separates preparation from the first actual job and warm repeats.

| Year/browser | Tool | Init baseline → candidate | First job baseline → candidate | Init + first baseline → candidate | Repeat baseline → candidate |
| --- | --- | --- | --- | --- | --- |
| 2025 Chromium | BibTeX | 63.9 → 33.9 | 81.2 → 76.5 | 144.8 → 109.8 | 8.7 → 5.9 |
| 2025 Chromium | BibTeX8 | 108.0 → 47.2 | 142.4 → 137.2 | 250.8 → 183.8 | 13.6 → 7.8 |
| 2025 Chromium | makeindex | 62.0 → 31.5 | 68.9 → 66.3 | 131.1 → 97.8 | 6.6 → 4.5 |
| 2025 WebKit | BibTeX | 74 → 38 | 83 → 81 | 155 → 120 | 9 → 6 |
| 2025 WebKit | BibTeX8 | 117 → 57 | 146 → 139 | 263 → 195 | 14 → 8 |
| 2025 WebKit | makeindex | 73 → 38 | 74 → 77 | 147 → 115 | 8 → 4 |
| 2026 Chromium | BibTeX | 52.7 → 27.4 | 49.3 → 45.7 | 102.0 → 73.0 | 14.1 → 11.0 |
| 2026 Chromium | BibTeX8 | 87.8 → 36.6 | 79.8 → 74.3 | 167.6 → 110.8 | 22.6 → 16.7 |
| 2026 Chromium | makeindex | 52.2 → 26.1 | 39.2 → 36.5 | 92.0 → 62.7 | 12.0 → 8.7 |
| 2026 WebKit | BibTeX | 60 → 34 | 48 → 50 | 109 → 82 | 14 → 12 |
| 2026 WebKit | BibTeX8 | 95 → 45 | 80 → 75 | 177 → 120 | 23 → 18 |
| 2026 WebKit | makeindex | 57 → 31 | 41 → 48 | 98 → 78 | 12 → 9 |

WebKit's first job alone increases in three rows (most visibly makeindex 2026,
41 → 48 ms); initialization plus first job and repeat medians improve in every
row. These are isolated native jobs, not end-to-end document or application
latencies. All changed/rejected/recovered job outputs and diagnostics match.

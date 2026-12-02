# Sparse checkpoint search and sibling ownership, December 2026

This record compares the checkpoint/state release at
`7000f2ee1d74b06aedc741ff281e4fac35d2dc11` with the SIMD controller at
`ae3d29ffb1d4e16a562d0643f7263fbc2fdc39c8`, then records the SDK ownership
headless corrections through `69f03b68e73876a75803ba23355795fa6e2d0ad0` and
editor input ownership at `1f732ea05ee7ffd641239d83a65060e8b16ff402`.
[Compile performance](../compile-performance.md) owns current decisions;
[formal verification](../formal-verification.md) owns proof boundaries.
Raw reports belong to the linked Actions artifacts and ignored `report/`.

## Decision and mechanism

Keep the read-only SIMD search for occupied 4 KiB pages, both when capturing a
sparse checkpoint and when clearing memory before restoring one. The original
eight-word exact comparisons still select shared immutable pages. Reset writes
only occupied pages, leaving already-zero memory untouched; a partial leading
page retains byte-fill behavior. Unsupported SIMD or unsupported extents keep
the previous scalar implementation. Capacity, checkpoint count/byte budgets,
native TeX code, ABI and formats remain unchanged.

The motivating Chromium profile sampled about 3,068 ms in `hcSparseImage` over
a 24-chapter, 24-section book with repeated edits. Instrumented captures spent
about 159 ms building page candidates versus 3,176 ms searching/comparing bytes
across 96 captures. The approximately 410 MiB extent contained only about
44.5 MiB of occupied pages. These are diagnostic observations, not release timing.

The 121-byte scanner examines 64 bytes per iteration and returns the containing
page or the length sentinel. Caching by `WebAssembly.Memory`, rather than its
replaceable buffer, preserves memory-growth behavior. Avoiding stores into
untouched regions can preserve operating-system zero-page sharing; it does not
shrink the WASM extent or the live checkpoint budget.

## Exact artifacts

| Annual line | Baseline engine | Candidate engine | Native build | Source build |
| --- | --- | --- | --- | --- |
| 2025 | `2025-085679f90ef15c15` | `2025-8c6e06bfa485b81a` | [46926821548](https://github.com/corca-ai/wasmtex/actions/runs/46926821548) | [46928284095](https://github.com/corca-ai/wasmtex/actions/runs/46928284095) |
| 2026 | `2026-a67ed2c033d192f0` | `2026-6890bd20ebd9bc85` | [46926825418](https://github.com/corca-ai/wasmtex/actions/runs/46926825418) | [46929730969](https://github.com/corca-ai/wasmtex/actions/runs/46929730969) |

Both source builds used the fixed controller revision above with publication
disabled during qualification. Their archive SHA-256 values are:

- 2025: `7baa2ddc8b2b4c759469fbe1ebc2f51df8fa2021dceb2d15c332565bb3fb89b0`.
- 2026: `e68e68206fa2a2c2e472ceb3f79eb28fb560447be4eb07464f70248a967a0032`.

Each 42-file annual tree preserves 37 files byte for byte. Differences are the
pdfTeX controller, the paired pdfTeX/BibTeX receipts, the license manifest and
the asset manifest. In particular the paired build leaves BibTeX worker bytes
unchanged. All native WASM, generated core JS, original format bytes and other
engine families remain unchanged. Original format generation receipts are
preserved rather than relabeled as newly generated formats. The immutable
package mirrors remain `2025-2e1df8aa17d29d66` and `2026-d26706764b740276`.

The pdfTeX worker grows from 106,817 to 109,073 bytes, and gzip-9 from 29,162 to
29,973 bytes: +2,256 raw and +811 compressed bytes. Both annual raw controller
ceilings move from 107,000 to 110,000 bytes to contain the scanner and selective
reset. Native artifact budgets and capacities do not change.

## Linux Chromium qualification

[2025 qualification](https://github.com/corca-ai/wasmtex/actions/runs/46928277089)
and [2026 qualification](https://github.com/corca-ai/wasmtex/actions/runs/46929728632)
use Ubuntu 24.04, Node 24.22.3 and Chromium 145.0.7632.6. Each arm uses the same
SDK at the controller revision, isolating engine changes. Four fresh-browser
runs alternate baseline/candidate/candidate/baseline. Each compiles the
24-by-24 synthetic book, with bibliography/index, 16 checkpoints and a 192 MiB
retention allowance, followed by five chapter edits. Times below are means of
two runs per arm, not confidence intervals or production percentiles.

| Annual line | Initial compile, baseline / candidate (ms) | Mean warm edit, baseline / candidate (ms) | Warm change |
| --- | ---: | ---: | ---: |
| 2025 | 16,254.35 / 10,621.50 | 5,119.62 / 2,972.24 | −41.94% |
| 2026 | 16,124.90 / 10,628.50 | 5,097.93 / 2,968.45 | −41.77% |

Each edit's retained checkpoint bytes are exactly equal between arms, ranging
from about 78 to 92 million bytes. PDF bytes, after removing only dates/document
IDs, auxiliary files and diagnostics match at every step. Annual qualification
also exercises root/nested entries, preloaded formats, fonts/microtype,
cross-host output, bibliography/index rejection and recovery, checkpoint
invalidation, and provisional/canonical output.

Separate browser runs sample aggregate process-tree RSS every 100 ms. Their
baseline/candidate peaks are 1,271.40 / 930.44 MiB for 2025 and
1,277.75 / 930.32 MiB for 2026. There is one memory run per arm. Shared pages may
be counted more than once and polling can miss peaks; these are not private
memory, retained JS bytes, device budgets or application-wide savings.
Timing comparisons exclude the sampling overhead.

An isolated Linux Node 24.23.0 primitive with a 410 MiB heap and a dirty 4 MiB
prefix measured about 457 versus 56 MiB RSS for full-fill versus selective reset.
This supports the demand-paging explanation but is not a TeX/browser benchmark.
macOS Chromium did not reproduce that RSS saving in its book experiment.

## WebKit tradeoff and rejected variants

On macOS arm64, WebKit 26.0 with checkpoints enabled improved initial/total
book time but increased warm-edit time. A BAAB comparison measured a five-edit
mean of 28,060.5 → 29,668 ms (+5.73%); an ABBA repeat measured
25,655.5 → 26,682.5 ms (+4.00%). Initial plus five-edit totals fell by about
9.5% and 11.6%, respectively. A separate scan-only versus selective-reset
comparison showed a 4.51% warm increase. The full cause of the engine-time
increase is not established; this is a retained cost, not a universal speedup.
The local machine was not exclusively reserved for these experiments.

CorTeX already uses plain pdfTeX on WebKit. A separate ABBA run with
`--heap false` measured initial means 3,325.5 / 3,330 ms and five-edit means
5,312 / 5,340 ms, with exact output preservation. That approximately 0.5%
warm difference does not establish a meaningful gain or regression. It also
does not qualify real iOS devices or prove whole-application typing latency.

Separate Ubuntu WebKit 26.0 plain-policy ABBA runs also preserve every output:
[2025](https://github.com/corca-ai/wasmtex/actions/runs/46935488042) measured
2,400.6 / 2,396.4 ms per warm edit (−0.17%), and
[2026](https://github.com/corca-ai/wasmtex/actions/runs/46935489431) measured
1,471.8 / 1,479.9 ms (+0.55%). Initial means were 10,917 / 7,948 ms and
5,273.5 / 4,925.5 ms, respectively; cold network/setup variability prevents
attributing those differences to the unchanged plain engine path.

The Linux checkpoint-enabled WebKit experiments did not qualify a comparison.
Both [2025](https://github.com/corca-ai/wasmtex/actions/runs/46932861943) and
[2026](https://github.com/corca-ai/wasmtex/actions/runs/46932860249) exhausted
their one-hour job allowance in the first, baseline arm: 2025 saved the initial
compile and one edit, while 2026 saved the initial compile and three edits.
Neither reached candidate timing. The underlying hang is unresolved, so these
partial artifacts establish no candidate speed or output claim. The later
workflow bounds each book process externally as well as inside the page.

Grouping reset calls into 64 KiB regions did not establish a convincing
improvement: 27,706.5 / 27,465 ms for five edits, with slightly slower initial
time. It was not adopted. Clearing a contiguous occupied prefix was rejected
before a whole-engine comparison: the last occupied page ended near 343 MiB,
so that strategy would dirty large interior zero gaps despite retaining only
about 45 MiB of actual page content. Neither prototype enters released assets.

## SDK correctness and retained inputs

The SDK at `69f03b6` addresses independently reproduced lifecycle failures:

- Project replacement or cache flush could leave a figure cache referring to
  PDFs removed from the main workspace. Entry changes could leave the tagged
  export on the old entry, and project replacement could leave deleted inputs.
  Workspace transitions now retire figure/export siblings and their caches.
- Edits or disposal during asynchronous export setup/inspection could publish
  stale results. Input generations now fence those continuations. Concurrent
  export admission rejects the newcomer without cancelling the first owner.
- Resubmitting a mutated `Uint8Array` could skip synchronization by object
  identity. Both tagged exports and retained figure workers now forget the
  path's synchronization evidence on explicit writes. Native PDF text tests
  reproduce old content before the fix and require changed/repeated output.
- Constructor configuration kept the initial file map alive after replacement.
  Configuration now excludes that map. In the explicit-GC Node 24.22.1 probe,
  replacing a 64 MiB binary input releases 64 MiB of ArrayBuffer storage; the
  preceding SDK retained it. macOS allocator RSS did not fall equivalently.

The browser editor had the same initial-map retention at `69f03b6`. A real
Chromium component, without engine initialization, retained a replaced 64 MiB
buffer after forced GC. At `1f732ea`, separating configuration from initial
files lets the buffer's `WeakRef` clear while the new one-byte file and editor
source remain intact. The regression fails before and passes after the fix.
Only `lib/wasmtex2.js` changes in the rebuilt library; the full headless module
closure is byte-identical, so this correction does not alter the recorded
engine/host compile comparisons. This is object reachability evidence, not RSS.

The open editor reports [#202](https://github.com/corca-ai/wasmtex/issues/202)
and [#203](https://github.com/corca-ai/wasmtex/issues/203) also reproduced against
`0dafd46`: repeated project exports replaced a selected binary asset with the
hidden text model, and scale/fit/zoom during either PDF load boundary discarded
the new PDF. The native browser regression failed seven cases while four
newer-document/destroy controls passed. One guarded text flush now owns both
file switches and export. PDF load admission and repaint use separate gates,
with all scale controls sharing `setScale`. Thirteen browser cases pass,
including reset-to-100%, exact PDF identity, actual canvas color and width.
The viewer TLA+ model checks 108 distinct states and requires the old shared
gate's counterexample. It does not model canvas execution or failed PDF I/O.

Further real-PDF qualification found a stale text-index write at `451ec00`:
while the displayed/downloaded PDF was current, a delayed previous document's
text extraction changed an inverse-search click from `new.tex` to `old.tex`.
`TextMapper.clear()` now advances its indexing generation, and the viewer checks
paint ownership after both page acquisition and indexing. The same native
browser sequence and the focused asynchronous mapper unit fail before and pass
after this correction. This is separate from the load-admission TLA+ model.

The subsequent canvas-lifetime regression against `6ef6be6` kept all 32 old
canvases after replacing a 32-page PDF with one page: 139,594,752 RGBA pixel
bytes (133.1 MiB) remained reachable after forced GC. A paint finishing after
viewer destruction also returned one canvas to the retired viewer's pool.
The pool now retains at most two canvases and 16 MiB of pixels; surplus,
failed and retired canvases release their backing dimensions. The same
32-to-one sequence retains 8,724,672 bytes (8.3 MiB), and destruction releases
all of them. The oversized-page and delayed-paint controls also pass. These
are actual Chromium 145 canvas dimensions/reachability, not RSS or GPU memory.

After re-expansion, all 32 full-page RGBA SHA-256 hashes match the baseline.
Twelve repeated 32-to-one-to-32 cycles on macOS had essentially equal mean
combined times after two warmup cycles (274.97 versus 274.98 ms). Releasing
pixels adds work when shrinking (median 6.3 versus 9.1 ms); this small local
comparison is not a universal latency guarantee. The browser regression uses
real PDF.js workers and requires both count/byte limits and final cleanup.

A diagnostic copy of the viewer model widened both document requests and
scale changes from two to five. All 10,974 reachable states satisfy the same
ownership invariants and weak-fair settling property. This remains a bounded
load/paint-admission model, separate from the canvas lifetime tests.

Consumer-policy book comparisons also preserve PDF/auxiliary/diagnostic output
and retained limits at one checkpoint/64 MiB and 32 checkpoints/256 MiB. These
local runs had concurrent qualification workloads and are correctness/bounds
evidence only; they are not additional timing claims.
The 2026 Firefox 146 comparison extends the book workload to 20 edits: all 21
states preserve output and peak at the same 116,311,052 retained bytes and 26
checkpoints in both arms, within the 32-checkpoint/256 MiB host allowance.

Sources without `%` now bypass comment-stripping regexes through the canonical
helper and private accessible/TikZ scanners. A nine-trial microbenchmark of
50 calls per trial on 1.2 MiB comment-free prose changed about 3.2–3.37 ms to
0.019–0.020 ms per call; commented input stayed around 1.97 ms. This measures
the helper, not a whole-compile speedup.

Lean 4.30.0 proves the page search and exact zero-page reset over the modeled
blocks, with standard axioms only. Actual WASM tests bridge those properties to
the generated binary, scalar fallback, growth and immutable sharing. The sibling
TLA+ model explores 162 distinct states with up to two transitions and one pending
export, and requires legacy counterexamples to fail. It models ownership and
publication epochs, not binary synchronization, PDF semantics or unbounded
execution. The [formal guide](../formal-verification.md) states the full scope.

## Reproduction

The [qualification workflow](../../.github/workflows/checkpoint-memory-qualification.yml)
owns exact annual composition, output checks and separate timing/RSS commands.
Its `book_browser` input selects Chromium or WebKit, and `book_heap: false`
selects the plain host policy. A whole-arm timeout also bounds an unresponsive
browser process whose in-page timer cannot fire. RSS remains explicitly a
separate Chromium observation. A local book arm uses:

```sh
node scripts/bench-book-edits.mjs --assets public \
  --texlive-url https://texlive.corca.ai/snapshots/2026-d26706764b740276/2026/ \
  --chapters 24 --sections 24 --checkpoints 16 --checkpoint-mib 192 \
  --repetitions 5 --bib --out report/book-candidate
node scripts/compare-book-edits.mjs report/book-baseline/report.json \
  report/book-candidate/report.json
node --expose-gc scripts/bench-project-input-retention.mjs --check
```

Use separate asset roots, alternate arm order, and preserve SDK/worker hashes
from each report. Add `--browser webkit` for WebKit or `--heap false` for the
plain path. Run memory sampling separately. A consumer must still qualify its
own admission policy, templates, exact profiles and publication boundary.


A subsequent terminal-lifetime check against `104395e` rendered another PDF
*after* destruction. The retired viewer retained the new bytes and reattached
three controls, even though its page renderer was already terminal. Destruction
now closes request admission as well, ignores later source/callback setters, and
releases SyncTeX, fallback sources and host callbacks. The real PDF.js regression
and a retained-viewer WeakRef probe cover both re-adoption and reference release.
The TLA+ model now exposes its terminal-request assumption as a switch and
requires the legacy switch to violate `DestroyedStaysEmpty`.

A final host-lifetime check against `26d2544` created and destroyed three viewers
while keeping their host mounted. All three remained reachable after repeated
Chromium garbage collections, with and without first rendering a PDF. The empty
page container still held its delegated listener, which captured the viewer.
Destruction now detaches that owned node. Both regressions collect all three
viewers, and all 22 actual editor/viewer ownership cases pass. This is object
reachability evidence, not a claimed process-memory saving.

### Final Linux proportional/private memory comparison

The `26d2544` SDK was held fixed on both arms in a separate memory series with
Chromium 145, Playwright 1.58.2, Node 24.13.0 and Ubuntu 24.04. The container image
was `mcr.microsoft.com/playwright@sha256:6446946a1d9fd62d9ae501312a2d76a43ee688542b21622056a372959b65d63d`,
with four CPUs, a 4 GiB memory limit and 1 GiB shared memory. Each annual line ran
the same 24-by-24 book, bibliography/index, 16 checkpoints, 192 MiB allowance and
five edits in baseline/candidate/candidate/baseline order. Both annual output
comparisons pass across all four runs.

Mean sampled peak proportional set size fell from 1,026.4 to 676.2 MiB (2025)
and 1,044.1 to 707.2 MiB (2026), decreases of 34.1% and 32.3%. Mean sampled peak
private memory fell from 982.7 to 628.4 MiB and 987.5 to 651.2 MiB, decreases
of 36.1% and 34.1%. The sampler sums the browser process tree's `smaps_rollup`
PSS and private clean/dirty/huge pages at intervals of at least 250 ms. PSS
apportions shared pages. Sequential reads are not atomic and polling can miss
short peaks; sampling also adds overhead, so this series supplies no new latency
claim. It measures the synthetic browser corpus, not a whole-device or CorTeX
application budget. The subsequent viewer-only host teardown does not change
these headless compiler bytes or native engine inputs.

The final proof review added universally quantified scanner arithmetic bounds:
each active 64-byte step and its four 16-byte loads fit the aligned extent;
the next address keeps its stride and cannot wrap under the controller's
below-2-GiB guard; distance decreases; and the page mask clears exactly twelve
low bits. The proof runner now admits only the three documented kernel axioms.
A temporary native-solver proof demonstrated that warning/`sorryAx` checks alone
admitted an extra axiom; the new check rejected it. The shipped proofs use
ordinary kernel-checked arithmetic and bit-vector lemmas, with all 1,452 bridge
cases still passing. This changes no SDK archive member or engine byte.

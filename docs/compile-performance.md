# Compile performance

This guide describes adopted behavior and remaining limits. Exact commands,
build revisions and measurements belong to the [experiment history](history/README.md).
All engine changes follow the [optimization policy](engine-optimization-policy.md);
[the upgrade inventory](engine-upgrade-customizations.md) maps maintained changes
to their source files and requalification requirements.

The [October startup record](history/startup-2026-10.md) separates first-load I/O
gains from unchanged warm-edit CPU and records transfer/memory costs.

The [December SDK measurements](history/sdk-inputs-2026-12.md) cover shared
checkpoint input strings, bounded response buffers and repeated book edits.

## Adopted behavior

| Area | Current implementation | Boundary / cost |
| --- | --- | --- |
| Checkpoint source validation | Exact immutable text evidence avoids repeated hashing and line-start scans. | Forks share immutable input maps and keep separate eviction state. Engine capacity is unchanged. |
| Response assembly | Fill one buffer for an exact unencoded length up to 16 MiB (1 MiB for speculative fetches). | A wrong hint can require another allocation. The reader reports decoded byte counts. |
| pdfTeX zero-page search | A read-only SIMD scanner skips empty 4 KiB pages during checkpoint capture and reset. | Scalar fallback, capacities and checkpoint budgets remain. RSS effects depend on the operating system. |
| Preamble, format checkpoint and rerun state | Exact text evidence replaces 32-bit hash admission. | Prevents stale output and false no-progress stops; retains immutable source strings and compares format inputs by path and exact text. Durable preamble keys remain SHA-256-bound. |
| pdfTeX checkpoint scanning | Eight-word OR/XOR predicates batch zero and equality checks. | Each full 4 KiB page has 128 batches. New controllers use ordered page cursors and bound fragmented restore scans. See [heap checkpoint allocation](engine.md#heap-checkpoint-allocation). |
| Auxiliary initial snapshots | BibTeX, BibTeX8 and makeindex copy only the prefix through the last occupied 64-byte block. | A read-only SIMD scan proves the omitted suffix is zero; unsupported SIMD keeps full-copy behavior. Working capacity and reset semantics are unchanged. |
| pdfTeX startup | Worker boot overlaps format, map and Bloom downloads; resolver helpers are bundled with the controller. | Installation still waits for worker readiness and preserves caller/durable warmup precedence. |
| First pdfTeX dependency fetches | Capable workers accept bounded, parallel HTTP-response preparation inferred from literal source declarations. | No filesystem path or resolver alias exists before real demand. At most 128 requests, eight concurrent fetches, 8 MiB retained responses and a 1.5 s deadline; a response stream is cancelled once its decoded bytes exceed 1 MiB. In-flight chunks add transient memory; unused downloads are possible. Repeated compiles skip preparation. |
| Initial PDF observation | An optional observer receives an independent first-successful-pass PDF while bibliography/references settle. | Provisional display only; final result, SyncTeX and dependency publication remain authoritative. No observer means no extra PDF copy. |
| Unicode initial memory | XeTeX and LuaHBTeX start at 128 MiB with growth enabled. | This is initial WASM memory, not browser RSS or a maximum document budget. |
| Unicode/converter heap growth | XeTeX, LuaHBTeX and dvipdfmx use 5% growth headroom capped at 16 MiB; dvipdfmx starts at 64 MiB. | Stack sizes, growable maximums and TeX capacities are unchanged. Grown memory does not shrink on reset. |
| Initial heap snapshots | pdfTeX trims the zero suffix; XeTeX, LuaHBTeX and dvipdfmx pack occupied page prefixes and clear omitted gaps. | Preserves the original reset extent; distinct from resumable checkpoints. |
| Unicode warmup lifetime | SDK-owned prepared/durable sets survive only until all initialized workers receive them; caller-provided sets remain reusable. | Frees duplicate originals while preserving worker caches and reinitialization inputs. |
| Unicode cache export | XeTeX/dvipdfmx on both annual lines and 2026 LuaHBTeX transfer the independent MEMFS read result without a second byte copy. | Reduces transient copy allocation; 2025 Lua retains its published controller after repeated initialization increases. Does not shrink WASM or evict cached files. |
| Warmup | All three engine families accept supplied warmup data; hosts can merge profile-matched learned dependency sets. | Preparation costs time/network/memory; filesystem preloading must preserve lookup behavior. |
| Conversion evidence | dvipdfmx reports bounded successful file opens, including native-cache hits. | Adds observations; XeLaTeX dependency completeness remains false. |
| dvipdfmx font maps | Auxiliary lookup index and cached list tails preserve original ownership and iteration. | Includes the separately qualified missing-SFD lifetime fix; no cross-document font-object cache. |
| pdfTeX / XeTeX format loading | Bounded byte-verified decoded-format read cache with original O2 flags and published fmt bytes. | One source, at most 8 MiB compressed / 32 MiB decoded / 65,536 chunks; lifecycle and fallback checks required. |
| LuaHBTeX build | O3 + LTO on the pinned toolchain. | Larger compressed assets; no decoded-format cache. |
| pdfTeX incremental path | Preamble formats, optional durable preamble cache and browser heap checkpoints. | Each has a distinct identity/lifetime; see [engine caches](engine.md#preamble-snapshots). |
| [Chapter placement](history/chapter-planning-2026-12.md) | Prioritize the current chapter, body start, spaced fallbacks and a return to the previous later chapter. | Fewer captures during repeated edits. A first jump can replay additional chapters. |
| Book edit previews | Capable browser pdfTeX workers share bounded chapter states and can fork a disposable foreground preview session. | Adds one live heap and a bounded copy, optionally retaining an earlier fallback within that copy; hosts own admission/lifetime. Canonical compilation remains authoritative. |
| Bibliography reruns | A generated `.bbl` is kept while the BibTeX/Biber request is unchanged; a changed request adds a TeX pass only when its `.bbl` changes. | The first compile still takes two passes; moved labels and changed lists still rerun; an edit during a compile drops generated files; each pass reads the chapters' aux files. See [bibliography](bibliography.md). |
| Plain pdfTeX working capacity | The authored controller starts without extra main-memory allowances and promotes once on main-memory exhaustion. | Working-directory rollback preserves inputs/outputs; snapshots add transient copies. INITEX and checkpoint paths retain the original capacity. Immutable release/adoption qualification is separate from the [screening record](history/compact-capacity-2026-10.md). |

The September 2026 controlled corpus measured repeat/body improvements around
19% for ordinary PDF format reuse, 13–15% for checkpoint PDF, 13% for XeTeX,
and 10–11% for Lua LTO. These are separate comparisons, not additive speedups or
production percentiles. The measured fresh-browser aggregate peak RSS increase
was approximately 17–50 MiB; Lua's gzip-9 JS/WASM size increased 327–383 KB.
See the [final experiment qualification](history/compile-performance-2026-09.md#costs-and-release-qualification)
for per-year inputs, memory methodology and exact results.

The released pdfTeX controller also omits the initialization snapshot's zero
suffix. The [October memory experiment](history/heap-memory-2026-10.md) measured
64 MiB → approximately 0.95 MiB retained by that copy, with similar initialization
and slightly lower repeat/edit times in a small browser probe. WASM capacity is
unchanged. Separate release runs sampled aggregate browser peak RSS of
941 → 869 MiB for pdfLaTeX; these are corpus observations, not memory budgets.

The released Unicode controllers use a shared sparse initialization snapshot,
omitting internal zero gaps as well. XeTeX also releases the fetched ICU JS
buffer once its C copy is registered and captured. The same October record
measured combined XeTeX/converter snapshot storage of 95.60 → 28.58 MiB, plus
27.24 MiB of released ICU bytes; LuaHBTeX storage was 37.46 → 1.81 MiB.
Separate browser runs sampled aggregate peak RSS of 1,236 → 1,144 MiB for
XeLaTeX and 787 → 751 MiB for LuaLaTeX. These are small-corpus observations,
not private-memory budgets. The record owns annual feature comparisons,
timing variability and qualification limits. These
changes preserve memory-growth/reset rules and the published format bytes.

The [Unicode heap-growth qualification](history/heap-growth-2026-10.md)
reduces combined XeTeX/converter capacity in the small document from 752.25 to
508.81 MiB on both annual lines. Separate isolated-runner probes sample aggregate
Unicode browser peak RSS approximately 179–195 MiB lower. Lua retains less
capacity after preamble fonts, but its standalone physical peak reduction is
not established and one image first-compile capacity increases. Opposite-order
repeats found no reproducible compile slowdown in the measured corpus; this
does not establish identical initialization latency or a browser memory budget.

The [cache memory record](history/cache-memory-2026-10.md) separates retained warmup
originals from transient dump allocations and records the rejected earlier delta-save,
auxiliary-snapshot and checkpoint-sharing implementations. The current bounded
4 KiB checkpoint sharing uses exact immutable blocks across live states; it does
not revive those earlier approaches.

The [December snapshot qualification](history/checkpoint-memory-2026-12.md)
records the annual checkpoint scanning and auxiliary snapshot comparison,
including initialization, edit timings, physical-memory observations and transfer
costs.
The subsequent [SIMD page-search record](history/checkpoint-simd-2026-12.md)
records lower Linux Chromium book-edit time and sampled RSS, plus a retained
WebKit warm-edit cost with checkpoints enabled. These results do not change a
host's checkpoint admission policy or establish universal browser savings.

## SDK checkpoint selection in 0.1.6

The macOS arm64 comparison used Node 24.22.1 and Chromium 145.0.7632.6.
Run `node --expose-gc scripts/bench-checkpoint-source-retention.mjs` with
the built heap-checkpoints module of either SDK. At capture 100 with 16 short
prefixes of different 1 MiB versions, external allocations dropped from
20,288,319 to 4,559,679 bytes in both pairs. Node heap grew about 24 KiB.
This is a retained-string workload. The engine heap budget is unchanged.

For the browser probes, place the prior SDK's lib directory at `report/baseline`
and run `node scripts/bench-checkpoint-selection.mjs`. On a 1 MiB chapter with
16 candidate checkpoints, median Chromium selection took 2.77–2.78 ms before
and 0.16–0.17 ms after. Locating a final-unit edit took 1.20–1.22 ms before
and 0.08 ms after. WebKit and Firefox returned the same selections and offsets.
Firefox selection moved from 0.1 to 0.1–0.2 ms at the available clock resolution.

The annual browser comparison used the committed 0.1.5 and candidate 0.1.6
libraries in baseline/candidate/candidate/baseline order with the same warmed
mirror cache. Run `scripts/bench-book-edits.mjs` with the corresponding
`--sdk-entry`, the annual assets and mirror from the [SIMD record](history/checkpoint-simd-2026-12.md),
`--chapters 24 --sections 24 --checkpoints 16 --checkpoint-mib 192 --repetitions 5`.
All 48 samples agreed per year and edit on normalized PDF, auxiliary outputs,
errors, pass count and retained bytes, with no upstream misses.

| Year | Initial wall time in ms | Mean warm edit per run in ms |
| --- | --- | --- |
| 2025 | 5505 / 5144 / 5081 / 5069 | 1578 / 1468 / 1459 / 1456 |
| 2026 | 5286 / 5548 / 5174 / 5135 | 1493 / 1502 / 1473 / 1479 |

Host load varied. These timings establish no whole-book speedup.

## Continuous page-prefix preview

The [October qualification record](history/page-preview-2026-10.md) records
the annual releases, preserved outputs, Chromium/WebKit checks and measured
costs of this path.

The explicit `previewPages()` API adds a disposable first-pass preview without
changing ordinary full compilation. Existing secondary TeX sources can use it
only when a retained checkpoint proves the changed file was unread. Preamble
reads participate in that proof; new files and unsupported workers fall back. It stops after complete page shipment,
retains PDF/font finalization, restores working files and leaves canonical
metadata with the last full result. Hosts reconcile after input settles.
[The engine contract](engine.md#disposable-page-prefix-previews) records the
state and memory boundary. This is a separate preview feature, not permission
to export incomplete documents or change published formats.

LuaLaTeX and XeLaTeX use the same API without a controller change, as separate
jobs that start from the format. Format load, font setup and the preamble still
run on every preview, so the saving is the body after the limit (and, for XeTeX,
converting only the prefix). Edits to existing chapter files preview too. Without
checkpoints a prefix still typesets every page before the limit. With `placement`,
an edit confined to one `\include`d chapter typesets only that chapter. On a
303-page book with 12-page chapters that took about 0.6 s (LuaLaTeX) and 0.26 s
(XeLaTeX) wherever the chapter was, instead of up to the full-pass time. The cost
grows with the chapter's length, and documents whose chapters share other state
keep prefixes. The
[November record](history/unicode-preview-2026-11.md) has the measurements; on a
warm 34-section `fontspec` article, LuaLaTeX took 709 ms for a full pass and
518 ms for `previewPages(3)`.

At its initial qualification, the pdfTeX controller grew from 82,668 to 84,993 bytes
(gzip-9: 22,402 to 22,866 bytes). Both annual controller ceilings were 86,000 bytes for the
new command, filesystem rollback and capability handshake. The subsequent
shared-checkpoint/fork controller was 93,273 bytes (gzip-9: 24,980 bytes); its two
annual controller ceilings were 94,000 bytes. Those historical limits have been
superseded by the current annual performance-budget files. Native code uses the existing upstream
pins and reuses the exact published formats. Annual release and application
qualification remain separate from the SDK unit tests.

The foreground fallback protocol retains a nearby state and an optional earlier
state in the same worker, within the unchanged 192 MiB copy ceiling. Shared
backing buffers count once; an oversized fallback is omitted. The authored
controller plus bundled helpers was 102,571 bytes (gzip-9: 27,681 bytes) at that
qualification, with then-current 103,000-byte ceilings. Native WASM and format inputs
remain unchanged by this protocol change; release receipts and annual
qualification still bind the assembled artifacts. The [fallback qualification](history/preview-fallback-2026-10.md)
records the delayed-edit reproduction, retained cold-start limit and annual proof.
The [recorder qualification](history/resume-recorder-2026-11.md) records why a
resumed compile now reports every input and how older workers are treated.

## Checkpoints inside included sources

File-capable pdfTeX controllers can prepare a checkpoint near the edit hint within
an existing secondary `.tex` file. The host's existing `incrementalPreparation`
path and offset drive placement; no source rewrite or include syntax change is
required. A canonical pass prepares the region, so the first edit in an
unprepared chapter can still use its chapter boundary.

The checkpoint freezes all other consumed project sources and verifies the exact
prefix of the target file. Filesystem reads track their highest consumed byte;
a preceding read through the suffix, including an alias or preamble-format input,
refuses reuse. Editing the prefix, root, or another consumed file invalidates the
state. The same bounded snapshot budget and disposable-preview lifetime apply.
At its initial qualification the controller was 95,121 bytes (gzip-9: 25,498),
with 97,000-byte ceilings. Native WASM and format bytes are unchanged.
Older controllers advertise no file-checkpoint capability and retain main-file
placement. Full PDF, auxiliary files, diagnostics and SyncTeX keep their existing
contracts.

## Checkpoints in compact source

Capable pdfTeX workers place a hinted standalone `\include`, `\input` or
`\subfile` checkpoint immediately before that command's source line. A compact
chapter list therefore resumes at the edited chapter rather than at the blank
paragraph before the entire list. Earlier included source bodies count toward
the minimum useful head, so a short main file can still qualify. Older workers
keep paragraph placement. Input proof, invalidation and memory budgets remain
authoritative; a chapter-loading line is not a portable chapter cache.

Shared-checkpoint pdfTeX workers also retain the first body line when the host
allows body-start states (`minHeadBytes: 0`) and at least two checkpoints. The
requested edit region takes priority, then this earlier fallback, then nearby
chapter boundaries, all inside the existing count and byte allowance. This keeps
backward edits to the abstract or opening paragraph from reloading the preamble
when only a later paragraph had been prepared. Reference-settling reruns arm the
fallback again; main-prefix and consumed-input proofs still govern every reuse.
Commented document markers do not move the body boundary into the preamble.

On capable pdfTeX workers, sources without an earlier blank paragraph separator
use the previous source line for checkpoint placement. Existing paragraph
placement and prefix/dependency invalidation remain unchanged. Older workers
retain the previous policy through an explicit capability handshake.

The Asyncify buffer is reserved before the initial allocator snapshot and its
free wrapper resolves the generated lazy export first. Both rules are necessary
for repeated full resets followed by checkpoint reuse. The regression corpus
covers unfinished macro arguments, repeated previews, full output and prefix
invalidation. [Engine memory ownership](engine.md#heap-checkpoint-allocation)
explains the lifetime boundary.

A checkpoint hit alone does not establish a short rerun. Measure its distance
from the edit and actual engine time. Preparation still costs a compile and a
snapshot; a later checkpoint can retain more memory. One long source line cannot
benefit from finer placement, and moving to an unprepared region still requires
preparation. Hosts own idle scheduling and their checkpoint memory budget.

## TikZ discovery checkpoints

Externalized documents can reuse a browser heap checkpoint for the figure-list
and MD5 discovery pass when its prefix has not read a figure PDF, baseline or
other untracked project resource. The last successful TeX-source prefix and its
recorded text inputs must still match. Generated auxiliary files retain the
existing reference reconciliation contract; project-owned auxiliary and format
inputs and dot-prefixed project sources refuse this path. Workers that explicitly
report complete checkpoint inputs include preamble-format recorder reads and keep
the live recorder for finalization. An existing secondary `.tex` edit retains only
checkpoints taken before that file was read; additions and other resources retire
them. Older workers without this evidence retain conservative invalidation.
A full main pass always follows a discovery resume,
even for text-only edits, preserving complete dependency and canonical output
state. Page-prefix previews and head/tail splicing remain excluded for TikZ.

Figure caches and idle worker policies belong to one selected engine. A switch
disposes the old sibling pool. Worker retention itself is a host policy: short
retention avoids repeating initialization and preamble work during picture edits,
while immediate release minimizes idle engine memory.

## Excluded or deferred changes

| Candidate | Decision |
| --- | --- |
| Unicode filesystem injection intended to accelerate startup | Withdrawn after changing file-existence/alias behavior. HTTP/SW preparation is a separate host concern. |
| pdfTeX LTO | Rejected after a project-switch / embedded-PDF memory-access failure. Keep the [complete regression sequence](../test/fixtures/project-switch-images/README.md). |
| Ordinary O3 alone, XeTeX LTO, Lua format cache | Insufficient whole-compile benefit in #140. |
| SDK transfer / MEMFS ownership | Actual SDK-to-worker experiment missed the 5% pipeline threshold; existing paths retained. |
| pdfTeX AVL single-probe insertion | Rejected; see the [experiment decision](pdftex-fontmap-experiment.md). |
| Extra compressed assets | Deferred after insufficient additional savings; see [HTTP compression](http-compression.md). |
| Whole font-object sharing; XeTeX checkpoint resume | Not adopted. State completeness and benefit remain unproven. |
| Skipping intermediate XeTeX PDF conversion | Not adopted because error/diagnostic semantics must be preserved across reruns. |

An issue being open does not establish that its original proposal is active or
unimplemented: consult the latest decision and the build inputs before retrying.

<a id="font-map-index-qualification"></a>
The historical font-map qualification anchor is retained for release-audit links.
Its original measurements and holds are in the
archived [font-map record](history/compile-performance-2026-09.md#font-map-index-qualification).

## Release and adoption

The previous #140 releases are [2025-6d8b01c3a4570ad1](https://github.com/corca-ai/wasmtex/releases/tag/engine-2025-6d8b01c3a4570ad1)
and [2026-52bd7d6287f2a826](https://github.com/corca-ai/wasmtex/releases/tag/engine-2026-52bd7d6287f2a826).
The previous heap-memory releases are
[2025-6d7baaeed54984d4](https://github.com/corca-ai/wasmtex/releases/tag/engine-2025-6d7baaeed54984d4)
and [2026-b614b6f4378863d1](https://github.com/corca-ai/wasmtex/releases/tag/engine-2026-b614b6f4378863d1).
The previous heap-growth releases are
[2025-e53a1aea7b7ebc88](https://github.com/corca-ai/wasmtex/releases/tag/engine-2025-e53a1aea7b7ebc88)
and [2026-6d5129f5cbe00164](https://github.com/corca-ai/wasmtex/releases/tag/engine-2026-6d5129f5cbe00164).
The earlier cache-memory releases are
[2025-18f28ec91eb80496](https://github.com/corca-ai/wasmtex/releases/tag/engine-2025-18f28ec91eb80496)
and [2026-dce598a0b9a42e79](https://github.com/corca-ai/wasmtex/releases/tag/engine-2026-dce598a0b9a42e79).
The preceding checkpoint/state releases are
[2025-085679f90ef15c15](https://github.com/corca-ai/wasmtex/releases/tag/engine-2025-085679f90ef15c15)
and [2026-a67ed2c033d192f0](https://github.com/corca-ai/wasmtex/releases/tag/engine-2026-a67ed2c033d192f0).
They retain the original format-generation provenance and immutable mirrors.
The [December qualification](history/checkpoint-memory-2026-12.md#final-corrected-candidate-2026-12-02)
records exact artifact identities, the then-current 107,000-byte controller ceiling and measured costs.
The previous SIMD successors are `2025-8c6e06bfa485b81a` and
`2026-6890bd20ebd9bc85`; the [SIMD qualification](history/checkpoint-simd-2026-12.md)
records their preserved formats/mirrors, 110,000-byte controller ceiling,
source identities and measured tradeoffs.
The current engines `2025-5aa5166fd9d8c0f6` and `2026-d9b9285443d10319`
skip pdfTeX's unwritten heap ranges in snapshot and reset scans. See the
[annual qualification](history/unwritten-heap-2026-12.md). Their predecessors
added [direct preview transfer](history/checkpoint-transfer-2026-12.md).
`scripts/engine-release-components.json` owns the selected workflow runs;
artifact manifests and receipts own the released file identities. Do not infer
the current release from a historical benchmark's asset directory.

CorTeX adopted the earlier cache-memory engines through
[PR #1046](https://github.com/corca-ai/cortex/pull/1046), after both annual
52-template corpora passed twice and application/CI/deployment checks passed.
This is consumer qualification, not a WasmTex build dependency. The historical
nested-XeTeX failure was fixed separately in the SDK; use the current
[nested-output contract](nested-output.md) rather than accepting the old failure.

For a new experiment, use the [CPU diagnostics and testing guide](engine-testing.md#engine-cpu-diagnostics),
measure preparation and end-to-end latency separately, and complete
[corresponding-source qualification](corresponding-source.md) before promotion.

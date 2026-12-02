# Checkpoint source proofs — December 2026

This record qualifies the SDK change developed from
`fbe8f485362f725c0254a9c2f0c77caa477bd432` for 0.1.2. The current verification
contract is [formal verification](../formal-verification.md). Engine bytes,
formats, mirrors and public APIs are unchanged. No engine rebuild is adopted.

## Findings and decision

A 24-chapter, 24-section book with 16 retained checkpoints spent about 8 ms in
heap restoration versus 1.9–2.3 s in a warm edit compile. Optimizing only heap
zeroing was deferred: it was not the dominant measured cost. This experiment
also does not adopt new persistent block indexes or reference counting.

The SDK repeatedly hashed every observed source for each checkpoint and
selection. Its 32-bit polynomial hash maps `Aa` and `BB` to the same value.
The old SDK accepted an edited chapter's consumed prefix and displayed the old
`Aa` in a real pdfTeX preview. The new browser test fails against the baseline
committed bundle and passes against the candidate with `BB`. A separate unit
reproduction showed reset/edit during a pending resume resurrecting discarded
proofs when the old response arrived.

The adopted implementation stores immutable exact text evidence, uses native
prefix/equality checks, omits redundant line rescans, and rejects an obsolete
resume generation. Exact matching preserves existing valid selections while
intentionally rejecting the previously accepted hash collisions. Worker and
recorder coverage assumptions are not widened.

## Evidence

Local measurements used macOS arm64, Node 24.22.1, and the pinned Playwright
Chromium from the SDK lock. Raw reports are generated under ignored `report/`;
commands below reproduce them. These numbers qualify this workload, not product
percentiles or arbitrary document sizes.

`node --expose-gc scripts/bench-checkpoint-validation.mjs <built-module>` ran
baseline/candidate/candidate/baseline in separate processes. It uses 1.26 million
UTF-16 units across 24 chapters and 16 checkpoints, discards five warmups and
reports 30 samples. Baseline modules were copied from the unchanged committed
`lib/` before rebuilding the candidate.

| SDK operation | Baseline runs | Candidate runs |
| --- | --- | --- |
| Register full result and source proofs, median | 26.47 / 26.45 ms | 0.033 / 0.034 ms |
| Select checkpoint, median | 5.49 / 5.37 ms | 0.021 / 0.020 ms |
| Node heap after GC, after 100 input replacements | 6.06 / 6.06 MB | 5.27 / 5.27 MB |

Both implementations' measured heap remained approximately flat across 100
replacements. The roughly 0.8 MB difference is Node heap for this fixture, not
WASM capacity, peak browser memory or a general string-storage bound. Exact
proofs retain source references; a host's worker snapshot budget does not include
those strings. The optimization removes repeated JS hashing and transient
prefix slicing rather than shrinking engine heaps.

An additional retention probe deliberately keeps 16 different paragraph
boundaries from successive 1 MiB versions of one main file, editing only its
suffix. Run `node --expose-gc scripts/bench-checkpoint-source-retention.mjs
<built-module>` against each bundle. On the same macOS/Node toolchain, V8's
sliced strings retained 15 MiB more external string storage than the legacy
fingerprints. That difference reached a plateau at 16 checkpoints and stayed
flat through 100 captures; reset returned both processes to the same external
allocation level. Allocator RSS did not immediately fall after reset. These
external bytes are absent from `heapUsed` in the table above. Exact source
evidence trades this possible retention cost for collision-free admission;
neither the SDK microbenchmark nor the separate auxiliary snapshot savings
establishes that every document's total memory use decreases.

Whole-book screening used:

```sh
node scripts/bench-book-edits.mjs --assets report/baseline \
  --texlive-url https://texlive.corca.ai/snapshots/2026-d26706764b740276/2026/ \
  --chapters 24 --sections 24 --checkpoints 16 --checkpoint-mib 192 \
  --repetitions 5 --out report/book
```

The explicit assets are release `2026-e70bd014ab144891`; the worker SHA-256 is
`2bc9b5ef6f6c3b0e10314ff913c5c27a331622244e59ba24f907b3aaa88b94eb`.
All six initial/edit/revert PDFs matched after only the existing date/document-ID
normalization, and `.aux`, `.toc`, `.ind` outputs matched exactly. Both sides kept
the same checkpoint byte totals. The warm wall times were close; this screening
does not establish a 10% whole-compilation speedup. The initial download-heavy
run is not compared with a cache-warm initial run.

Lean checked prefix admission and captured-boundary equivalence, observed-input
equality and generation invalidation. The executable reference matched the
built SDK on 1,452 UTF-16 cases. TLC exhausted 238 distinct states of the bounded
corrected model; legacy hash and missing-generation configurations each produced
the expected invariant counterexample. These are scoped proofs and model checks,
not a proof of the entire TeX engine or JavaScript runtime.

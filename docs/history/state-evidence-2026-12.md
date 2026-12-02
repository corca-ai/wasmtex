# Exact cached and rerun state — December 2026

[Engine runtime](../engine.md) owns the current cache and rerun behavior;
[formal verification](../formal-verification.md) states the proof boundary.
This record extends the [checkpoint source correction](checkpoint-proof-2026-12.md)
to three other decisions that had treated a 32-bit hash as exact evidence.

## Reproduction and correction

The negative browser run used the 0.1.2 committed SDK and the intermediate 2026
controller candidate from `9a83c05c24156e4a32bfd739773f667860a7f3af`, with the
unchanged `2026-d26706764b740276` mirror and original format. All three real-engine
cases in `e2e/state-source-evidence.spec.ts` failed:

- Changing a preamble macro from `Aa` to `BB` reused the old format and printed
  `Aa`. The worker now retains and compares the exact preamble text.
- After preparing a page-break format checkpoint, changing its head from `Aa`
  to `BB` compiled correctly once, but the next tail edit restored the old `Aa`
  head. The checkpoint key now serializes the exact head and observed input
  tuples with unambiguous field boundaries; included and non-TeX input collisions
  have separate unit regressions.
- A label sequence intended to progress through `Aa`, `BB`, then `CC` stopped
  at `BB`. `signatureOf` now preserves the supplied state, so a finite hash
  collision cannot masquerade as no progress. The limit and auxiliary-change
  decisions retain their existing order.

SDK/worker source `bddfe8be1f2d271b2f7c1d3190b11660c4d32ede` fixes these cases.
The built 0.1.3 SDK passed all three browser cases on both 2025 and 2026 using
the corresponding candidate controllers. The test also checks body-only preamble
reuse and a durable cache restore in a newly initialized worker. A separate run
of the old 0.1.2 SDK with the new worker confirms that a legacy import lacking
source evidence misses safely and rebuilds. Final receipt-bound annual
qualification and artifact identities are recorded in the
[snapshot qualification](checkpoint-memory-2026-12.md).

Durable preamble storage still binds the engine, mirror, source and project
dependencies with SHA-256. The new import includes that current source text;
the worker's old hash remains compatibility metadata, not an admission key for
later edits. These changes do not prove SHA-256 injectivity, the completeness of
dependency discovery, or the meaning of an arbitrary serialized TeX format.

## Model and cost

`RerunConvergence.tla` follows the decision branches with three source states and
a bound of three reruns. TLC exhausts 28 distinct reachable states, checks that
no-progress stops require identical supplied states, and checks termination
under weak fairness of calls. The legacy configuration produces an `Aa`/`BB`
counterexample. This proves neither engine termination nor completeness of the
state evidence supplied by TeX. The existing checkpoint model still exhausts
238 distinct states and rejects both legacy admission and stale-completion
configurations. Lean's prefix/memory proofs remain scoped as documented.

Exact format checkpoint keys retain serialized source/input text for each
retained format checkpoint. Preamble reuse retains one source, and rerun
detection retains one prior state. These are correctness costs outside the WASM
checkpoint byte ceiling. In-session preamble hits no longer hash the source,
and rerun state no longer needs a hash pass, but this record makes no standalone
latency or memory improvement claim for those changes.

The final pdfTeX controller is 106,817 bytes, versus the preceding published
105,120 bytes: 472 extra gzip-9 bytes, including both the word comparison
optimization and the preamble correction. The annual 107,000-byte budget is
retained. The native WASM, generated core JavaScript, original base formats and
immutable package mirrors remain unchanged.

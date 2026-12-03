# Formal verification

The checkpoint SDK uses exact immutable source strings as evidence. It checks a
consumed prefix with `startsWith` and previously read inputs with string equality;
a fingerprint is not proof of equality. An edit or reset advances a generation,
and a pending resume from an older generation cannot register new proofs.
This changes neither engine artifacts nor the worker's checkpoint memory budget.
Source references and prefix strings live with their checkpoints, outside that
worker byte budget; clones share immutable strings but own their proof maps.

## Verified boundary

[`Checkpoint.lean`](../verification/checkpoints/Checkpoint.lean) models text as
UTF-16 code units, matching JavaScript offsets, including unpaired surrogates.
It proves that replacing a suffix after a captured line start preserves that
start, and that exact prefix admission is equivalent to rescanning the line
and comparing its prefix. It also states observed-input equality and generation
invalidation properties. Lean 4.30.0 checks the proofs without `sorry`, extra
axioms or native decision procedures. The printed dependencies are Lean's
standard `propext` and `Quot.sound`.

The proof does not assume a 32-bit hash is injective and does not prove the old
hash-based implementation correct. Hash collisions are an intentional bug fix;
all exact-equality decisions are preserved. There is no verified TypeScript
compiler or TeX semantics in this proof. JavaScript string operations, immutable
strings, valid engine records and the existing recorder completeness contract
remain implementation assumptions. The natural-number generation model assumes
a session never exhausts JavaScript's exact integer range.

The Lean reference emits 1,452 short-text cases for the actual built SDK. Unit
tests additionally cover generated edits, collisions, input removal, cloned
proofs and delayed completion. The browser regression demonstrates the old SDK
retaining `Aa` in a preview after an edit to the colliding string `BB`.

## Comment scanning

[`TexComments.lean`](../verification/checkpoints/TexComments.lean) defines comment
and backslash-parity states over UTF-16 code units. It proves that a single forward
scan with an output accumulator emits the same sequence as the declarative
keep/drop reference for every input. The proof gate checks 7,381 generated cases
against the built TypeScript implementation, including CR/LF, Unicode line
separators and surrogate code units. The state-machine theorem does not verify
the JavaScript engine or the implementation's cursor/chunk operations.

The implementation preserves the no-percent fast path and scans comment runs
without a backtracking regular expression. Package declarations read balanced
arguments directly; after malformed input, one shared group-end index prevents
repeated suffix scans. BCF tag attribute scans stop at either angle bracket.
These parser bounds are established by their scan structure and measured input
growth, not by the comment-state theorem.

## Bibliography escaping

[`BblEscape.lean`](../verification/checkpoints/BblEscape.lean) compares a reference
that retains a complete backslash run with a forward emitter that preserves source
units and inserts a backslash only at an unescaped special. Their outputs agree for
every UTF-16 input in both field and identifier contexts. The identifier context
preserves literal ampersands. A separate theorem bounds backward parity probes
by the input length, counting each preceding backslash and one terminating
boundary/non-backslash check per special. Distinct special positions cannot
inspect the same preceding run.

The gate compares 9,362 generated cases against the built SDK's public BBL
generator, covering special characters, backslash parity, Unicode line separators
and surrogate units. The model covers the escaping stage after brace sanitization;
it does not verify that sanitization, the JavaScript regular-expression engine,
string allocation, or biblatex semantics. The work bound counts parity probes,
not every primitive JavaScript operation or wall-clock time.

## Lifecycle model

[`PreambleCache.tla`](../verification/checkpoints/PreambleCache.tla) checks one
cache instance with a save/load, asynchronous dependency preparation and a later
clear. Serial admission prevents an earlier write or recency update from restoring
cleared data; a generation fence rejects preparation that finishes after clear.
Both legacy configurations must violate `ClearIsFinal`. Fairness assumes storage
operations finish. The [cache ordering tests](../src/engine/preamble-cache-lifecycle.test.ts)
and [engine hashing regression](../src/engine/wasmtex-engine.test.ts) exercise these
boundaries with real cache code. The model does not prove IndexedDB transactions,
cross-instance coordination or durability after browser/process termination.

[`WorkerStartup.tla`](../verification/checkpoints/WorkerStartup.tla) separates
worker readiness, asset preparation and final startup completion across two
initializations. It checks that retired or failed workers leave no active asset
read and that an invalidated initialization cannot report success. Legacy
configurations must expose dynamic signal ownership, failure after readiness and
unguarded completion. Fair progress assumes reads complete or honor cancellation;
this bounded model does not prove browser networking or worker termination.
The [startup tests](../src/engine/worker-startup-lifecycle.test.ts) drive the real
SDK protocol boundary with controlled worker and download events. Annual native
[restart tests](../src/engine/unicode-startup.smoke.test.ts) separately qualify
format installation in replacement XeTeX and LuaTeX workers.

[`CheckpointLifecycle.tla`](../verification/checkpoints/CheckpointLifecycle.tla)
models capture, selection, edit, reset, eviction and delayed resume completion.
Two source values collide under the legacy fingerprint, two checkpoint IDs and
up to two invalidations bound the model. TLC checks that held evidence matches
its observed source, no stale completion is accepted, and pending requests
settle under weak fairness of completion. Fairness assumes the engine eventually
responds; this is not a timeout or crash-recovery proof. The model abstracts one
observed source dependency, not the full filesystem or worker allocation graph.

Both legacy configurations must fail their safety invariants. They reproduce
hash-collision admission and stale completion after invalidation, respectively.
The corrected configuration exhausts its reachable finite state graph. This is
bounded model checking, not an unbounded proof of the JavaScript lifecycle.

### Sibling compiler ownership

[`SiblingOwnership.tla`](../verification/checkpoints/SiblingOwnership.tla)
models figure workers, cached figures and the accessible-export worker as owned
by a working-directory epoch. A project/entry transition advances both input
and workspace epochs; a cache flush advances only the workspace epoch. Retiring
siblings clears their files and cached output. An export captures the input
epoch and checks it after asynchronous setup and result inspection.

TLC explores up to two transitions with one pending export; new export admission
requires the previous request to have settled. It checks that live
siblings and figure caches belong to the current workspace, stale setup cannot
start a sibling, and stale export completion cannot publish. Weak fairness of
setup/completion models eventual response, not engine termination. The two
legacy configurations must reproduce foreign-cache ownership and stale export
publication. This is a finite model of lifecycle decisions, not the filesystem
or PDF semantics. Browser regressions reproduce missing figures after project
replacement/cache flush, old-entry export and deleted export inputs; unit tests
exercise edits and disposal during delayed PDF inspection and lazy setup.

### PDF load and repaint ownership

[`ViewerOwnership.tla`](../verification/checkpoints/ViewerOwnership.tla) separates
new-document admission from same-document repaint. Two PDF requests, two scale
changes, two asynchronous load stages and optional destruction bound its graph.
The corrected configuration explores 108 distinct states and checks that the
latest completed PDF remains adopted, destruction keeps the viewer empty, and
pending loads settle under weak fairness of their completion. The legacy shared
gate must fail `LatestDocumentKept` after an intervening scale change.
A separate legacy configuration allows requests after destruction and must fail
`DestroyedStaysEmpty`. The browser implementation now enforces this terminal
request guard explicitly; the earlier model assumed it without testing a later
host call.

This model covers admission decisions, not PDF parsing, canvas painting, failed
I/O or unbounded generations. The [browser regression](../e2e/editor-output-ownership.spec.ts)
uses the real PDF.js worker and canvases at both `getDocument` and first-page
boundaries. Scale, fit, zoom and reset must preserve the new document's bytes,
painted color and latest width; newer-PDF and destroy controls still cancel it.
A render requested after destruction must not revive its PDF or toolbar. A
separate GC probe retains the viewer while verifying that its retired SyncTeX
data and host callbacks become unreachable, including late registrations.
Another probe drops the viewer after destruction while its host stays mounted;
removing the owned page container releases the delegated listener that would
otherwise retain it. Garbage collection is browser evidence, outside the model.

[`ViewerLoadLifecycle.tla`](../verification/checkpoints/ViewerLoadLifecycle.tla)
adds loading-task ownership and failures before adoption. Its two-request model
checks 66 reachable states, including destruction and a separate continuation
between first-page loading and adoption. Failed requests must release their own
tasks while the previously displayed document remains available. The legacy
failure configuration must reproduce an orphaned task; an unguarded-adoption
configuration checks that removing the caller's final generation check is caught.
Weak fairness assumes pending stages eventually complete or fail, and cleanup is
assumed to succeed. This is not a proof of PDF.js parsing or worker termination.
The [failure regression](../e2e/viewer-failed-load.spec.ts) uses real PDF.js workers
with invalid PDF bytes and a valid catalog containing an invalid first-page
reference, checks repeated cleanup, and renders a valid PDF again afterward.

## Other source-state decisions

Preamble reuse now compares exact preamble text. Format checkpoints serialize
the exact head, included inputs and non-TeX assets as sorted JSON tuples, so
field delimiters and finite hash collisions cannot merge distinct evidence.
The rerun controller retains the exact supplied state instead of its hash.
These changes retain text outside the engine checkpoint byte budget; JSON
serialization, string equality and dependency discovery remain trusted code.
Persistent preamble keys and dependency digests still rely on SHA-256; this is
not a proof of cryptographic injectivity or serialized format validity.

[`RerunConvergence.tla`](../verification/checkpoints/RerunConvergence.tla) follows
the branches of `RerunController.decide`: convergence, the rerun limit, repeated
state, and a changed auxiliary file. Three trace values (two with a legacy
collision), two auxiliary states, incomplete evidence and a limit of three
reruns bound the model. TLC checks that a no-progress stop requires equal
supplied states and that a run terminates under weak fairness of decision calls.
Both legacy hashing and omitted auxiliary evidence must produce counterexamples.
The compiler includes the bounded auxiliary graph and requested outline state;
an incomplete graph cannot establish no progress. Clean passes avoid this
additional graph walk. Native bibliography/reference tests reproduce the old
premature stop and require the first compile to settle. This does not prove
that observed files describe every package's state, nor that the engine itself
terminates or reaches mathematically settled references.

### Rerun implementation conformance

The convergence model and [`RerunContract.tla`](../verification/checkpoints/RerunContract.tla)
share the transition operators in [`RerunPolicy.tla`](../verification/checkpoints/RerunPolicy.tla).
The contract model adds explicit reset and reuse after convergence, no-progress
and the limit. TLC checks safety for limits 0, 1, 3 and the default 5, then its
pinned JSON serializer exports the transition table. The
[`contract gate`](../scripts/check-rerun-contract.mjs) compares a fresh export
with the committed [test oracle](../verification/rerun-contract.json); it fails
on drift. Model source hashes also prevent ordinary unit tests from silently
using an oracle generated from an older model. Regenerate with `--write` only
when intentionally changing the contract, and review the model and generated
diff together.

The [conformance runner](../scripts/lib/rerun-conformance.mjs) reaches all 67
controller states across these limits and checks their 1,943 transitions through
public `decide`/`reset` calls. Each transition also receives generated follow-up
sequences that distinguish observable model states. This detects an update that
returns the right immediate answer but retains the wrong count or evidence.
The normal unit suite needs neither Java nor Lean; the proof CI job regenerates
the oracle and replays it against both source and the committed SDK bundle.
The three maintained unit contracts cover log recognition, state transitions and
exact evidence. Native bibliography and annual browser checks remain separate.

The [mutation gate](../scripts/check-rerun-mutations.mjs) requires rejection of
15 semantic faults, including omitted reset/clean state updates, incomplete
evidence reuse, ignored auxiliary changes, a wrong default limit and the old
colliding fingerprint. Every mutant must load successfully and fail conformance;
syntax failures do not count. Failures print a short replayable input sequence.
These mutations test the verification machinery; they never modify repository
or published runtime files.

This is a finite conformance suite, not an unbounded equivalence proof: arbitrary
hidden implementation state, other limits, string values outside the model and
the completeness of compiler-supplied evidence remain outside its scope. The
one-episode convergence model still checks termination under its stated fairness
assumption. Arbitrary repeated resets cannot satisfy that termination property,
so the reusable-session model checks safety separately. Counts of named tests
measure maintenance surface, not how many generated executions occur or how
fast the complete test suite runs.

The annual [`state-source-evidence`](../e2e/state-source-evidence.spec.ts) browser
test uses the built SDK and real engines. It checks preamble edits, persistent
restore, format checkpoint reuse after a head edit, and an `Aa` → `BB` → `CC`
label sequence which the old hash comparison stopped at `BB`. These behavioral
checks connect the scoped model to the implementation.
The [state-evidence record](history/state-evidence-2026-12.md) preserves the
negative reproductions, compatibility check and retained-text costs.

## Exact checkpoint memory comparisons

[`WordBatch.lean`](../verification/checkpoints/WordBatch.lean) proves the two
eight-word predicates in the pdfTeX checkpoint controller: OR is zero exactly
when every word is zero, and OR of pairwise XOR is zero exactly when every pair
is equal. The statements quantify over every 32-bit pattern, including patterns
that would represent floating-point NaNs or negative zero. JavaScript bitwise
operators on `Int32Array` values implement these same bit-vector operations.

This is a proof of the predicates, not of the scanner loop, memory ownership,
or the whole engine. Worker tests cover a changed bit at every block position,
and compare actual sparse capture and immutable block sharing against a scalar
byte oracle through edits, reversion and memory growth. Annual output and browser
qualification remain required before publishing a changed controller.

### SIMD page search and reset

[`CheckpointScan.lean`](../verification/checkpoints/CheckpointScan.lean) reuses
the four-load bit-vector predicate to prove that searching a flat sequence of
64-byte blocks and rounding to a 4 KiB page selects the same first page as the
scalar page search. The theorem includes the length sentinel and every aligned
suffix. Filtering retains the same occupied pages in the same order. A separate
reset theorem proves that leaving already-zero pages untouched produces exactly
the same bytes as clearing every page, while preserving a preceding prefix.
The arithmetic lemmas also bound each four-lane read within its aligned extent,
preserve the 64-byte stride, rule out address wrapping under the below-2-GiB
guard, decrease the remaining distance, and identify the low-twelve-bit page
mask. These connect the loop's arithmetic conditions to its page search model.

The read-only [`checkpoint-scan.wat`](../wasm-build/checkpoint-scan.wat) module
implements the block search. `npm run check:checkpoint-scan` regenerates its
121-byte embedded binary with pinned WABT. The controller caches the instance by
`WebAssembly.Memory` identity, so growth cannot leave a stale buffer view. Only
aligned extents below 2 GiB use it; unsupported SIMD retains the scalar path.
Partial first pages in a reset use the original byte fill. Neither the memory
capacity nor checkpoint admission/eviction rules change.

These are scoped algorithm proofs, not a verified WAT interpreter or engine.
Their standard Lean dependencies include `Classical.choice`, `propext` and
`Quot.sound`; no extra axioms, `sorry` or native decision procedure is used.
The runner checks the printed dependency lists against those three kernel
axioms; a native solver introducing its own axiom is rejected even without a
Lean warning.
Actual WASM tests compare every selected byte and immutable sharing with a
scalar oracle, and exercise boundary bits, empty memory, separate instances,
growth, unsupported SIMD and exact reset suffixes. Annual browser/Node output
qualification remains the bridge to the engine. Avoiding writes to zero pages
can reduce resident memory on demand-paged systems; it does not shrink the WASM
extent or guarantee a browser RSS reduction on every operating system.

## Auxiliary initial snapshots

[`HeapPrefix.lean`](../verification/checkpoints/HeapPrefix.lean) models the
auxiliary engine's initial memory as 64-byte blocks. It proves the four-load
128-bit OR predicate, termination by structural recursion, the captured/omitted
partition, and exact reconstruction by appending zero blocks. The restore theorem
also preserves the controllers' rule that later-grown memory is cleared.

The small read-only [`heap-prefix.wat`](../wasm-build/heap-prefix.wat) scanner
implements that backwards walk. Its SIMD bitwise operations follow the
[WebAssembly specification](https://webassembly.github.io/spec/core/exec/instructions.html).
The JS wrapper accepts only aligned extents below 2 GiB, captures an independent
copy of the retained prefix, and falls back to the original full copy if SIMD
compilation/instantiation fails. It changes no working capacity or native ABI.
`npm run check:heap-prefix` rebuilds the embedded 125-byte module with pinned
WABT and requires exact binary equality. Its source and generated controller
belong to the engine's corresponding-source archive.

The theorem models blocks and their loop decisions; it is not a formal
WebAssembly interpreter or compiler-correctness proof. Standard vector-load
semantics, non-shared memory and synchronous capture remain assumptions. Actual
WASM tests exercise every bit of every lane in boundary/interior blocks, all-zero
memory, independent capture, grown-memory reset and unsupported-SIMD fallback.
Native browser qualification compares bibliography/index output and diagnostics
across first, repeated, changed, rejected and recovered jobs. These checks connect
the model to the shipped implementation without claiming verified TeX semantics.

## Reproduce

Install Lean from the exact `verification/checkpoints/lean-toolchain`, Node 24,
and Java 21 or newer. Download TLC 1.8.0's `tla2tools.jar` from the
[official release](https://github.com/tlaplus/tlaplus/releases/tag/v1.8.0) and
verify SHA-256 `71c10e61d3ffe3b55549a9915142f5e2da106449d83119ee5418524ac719aae7`.
From this repository, after building the committed SDK:

```sh
npm run build:lib
npm run check:heap-prefix
npm run check:checkpoint-scan
node scripts/check-checkpoint-proof.mjs
TLA2TOOLS_JAR=/path/to/tla2tools.jar node scripts/check-checkpoint-models.mjs
TLA2TOOLS_JAR=/path/to/tla2tools.jar node scripts/check-rerun-contract.mjs
node scripts/check-rerun-mutations.mjs
npx vitest run src/engine/heap-checkpoints.test.ts
TEXLIVE_VERSION=2026 npx playwright test checkpoint-source-proof --workers=1
node --expose-gc scripts/bench-checkpoint-validation.mjs
```

`LEAN` and `JAVA` may name installed executables. The proof runner checks Lean's
version and keeps intermediate files outside the checkout. CI runs both proof
commands; annual browser qualification runs the source-collision regression.
The benchmark accepts a built `heap-checkpoints.js` module path for A/B runs. It
measures SDK validation and Node heap after GC, not TeX execution or browser RSS.
See [engine testing](engine-testing.md) for whole-compilation measurements and
[the December record](history/checkpoint-proof-2026-12.md) for adoption evidence.

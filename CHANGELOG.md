# Changelog

All notable changes to WasmTex are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

WasmTex is pre-1.0 and distributed as versioned GitHub release archives or via
`github:corca-ai/wasmtex#main` (there is no npm release yet). While the API is stabilizing, minor versions may include breaking changes;
breaking changes are called out under **Changed** with a ⚠️ marker.

## [Unreleased]

### Changed

- Leave pdfTeX's unwritten array capacity untouched during snapshot, checkpoint
  and reset scans, so it no longer becomes resident memory on macOS and Windows.
  The `2025-5aa5166fd9d8c0f6` and `2026-d9b9285443d10319` engines include it.
  Engines without the export keep full scans.

## [0.1.9] - 2026-12-28

### Changed

- Share immutable checkpoint evidence across preview forks and reuse project
  text until the next edit. Avoid repeated scans during capture and reuse.
- Add direct preview delivery for capable pdfTeX workers and overlap export
  with sibling initialization. Older workers retain the host relay.
- Reduce temporary allocations in the pdfTeX controller and bound fragmented
  restore scans. These worker changes require a new engine release. Existing
  engines, formats and published entry points remain compatible.

## [0.1.8] - 2026-12-18

### Changed

- Prepare fewer heap checkpoints during focused book edits. Preserve the
  current chapter and body start, sample up to three other boundaries and
  prepare a return to the previous chapter when editing earlier text.
  Switching chapters can replay a longer prefix when a boundary is absent.

### Fixed

- Locate literal chapter commands before using a text match for cursor
  preparation, including paths written with an explicit `.tex` extension.

## [0.1.7] - 2026-12-18

### Changed

- Share immutable input strings across format checkpoints. Scan dense chapter
  boundaries in source order and compare long unchanged suffixes in blocks.
- Assemble downloads directly in one buffer when a bounded length hint matches
  the decoded bytes. Fall back to the actual size for mismatched lengths.

### Fixed

- Invalidate checkpoints on nested input changes and missing files. Ignore
  checkpoint work that completes after a reset or a newer baseline.
- Reconcile edits inside section, label and index arguments and refresh local
  list and index files before publishing the final PDF. These edits can take
  longer when they invalidate previously reusable checkpoints.

## [0.1.6] - 2026-12-17

### Changed

- Compare unchanged text in blocks when locating edits. Select chapter checkpoints
  in one pass and limit the source storage retained by short prefixes of large files.
  Public APIs, engines, format bytes and package mirrors remain unchanged.

## [0.1.5] - 2026-12-03

### Fixed

- Ignore commented document markers, escaped magic-comment percent signs and
  body commands after whitespace-separated document markers during engine selection.
- Keep duplicate file-change subscriptions independently owned and safely disposable.
- Release failed PDF loading tasks while preserving the previous preview and recovery.
- Key backend caches by the request's JSON representation and honor cancellation
  during asynchronous cache writes.
- Settle terminated worker startups, ignore retired-worker events, wait for shared
  auxiliary initialization, and prevent disposed editors from starting new workers.
- Preserve brace-protected quotes in bibliography values and entries after
  comments or preambles containing unmatched parentheses.
- Stop oversized speculative dependency streams at the per-file limit instead
  of buffering the entire rejected response.
- Cancel startup downloads when any owning worker fails, keep cancellation bound
  to its initialization, and reject completed warmup after termination.
- Reinstall retained XeLaTeX/LuaLaTeX formats after worker restart, and share
  concurrent Unicode initialization through auxiliary-worker readiness.
- Route bibliography stages from current auxiliary output, including class- and
  package-loaded biblatex; ignore stale BCF files after selecting BibTeX.
- Emit valid biblatex-lite BBL headers, reference sections, data-list identities,
  name groups and author-year label fields that both annual engines can consume.
- Recognize spaced package declarations, `RequirePackage` and preceding package
  options, without confusing longer package names with `biblatex`.
- Index project package/class sources and upper-case bibliography extensions;
  keep macro parameterized includes out of literal missing-file diagnostics and
  preserve section context after active-tilde definitions.

- Serialize preamble-cache loads, saves and clears; invalidate pending dependency
  hashing so earlier work cannot restore cleared formats or metadata.
- Close IndexedDB connections on version changes and reopen after closure, allowing
  database deletion and subsequent cache use without a stale connection.
- Report durable writes and deletes only after transaction commit, and reject
  transactions that roll back after their individual request succeeds.
- Include the auxiliary-file graph in rerun progress evidence so unchanged
  command traces cannot stop bibliography/reference settlement prematurely.
  Incomplete evidence retains the bounded rerun limit.

- Decode XML-escaped BCF citation keys and preserve literal ampersands in BBL
  entry identifiers while escaping displayed field text.
- Avoid repeated suffix scans for malformed package declarations, backend-option
  whitespace, unfinished BCF tags and bibliography backslash runs; retain
  balanced passed package options.

### Added

- Export literal package-option and Biber auxiliary-protocol readers for hosts.

### Changed

- Scan comments in one forward pass and test UTF-16 input.
- Check failed PDF load ownership and recovery with real PDF.js regressions.

## [0.1.4] - 2026-12-03

### Fixed

- Retire stale figure/export workers across workspace transitions, synchronize
  explicit binary writes and preserve asynchronous export input ownership.
- Release obsolete compiler/editor constructor buffers and preserve binary
  assets in editor project exports.
- Preserve PDF load, repaint and delayed text-index ownership; release viewer
  callbacks, navigation data, DOM and late canvas work after destruction.

### Changed

- Use a read-only SIMD page search with an exact scalar fallback for pdfTeX
  checkpoint scans, preserving native WASM, formats and capacity limits.
- Bound recycled PDF.js canvases to two canvases and 16 MiB of pixel storage.
- Check output and retention with native and browser regressions.

## [0.1.3] - 2026-12-02

### Fixed

- Use exact source evidence for preamble and format checkpoint reuse, preventing
  colliding edits from retaining old macros or typeset head pages.
- Compare exact rerun state so colliding labels cannot stop reference resolution
  prematurely. Preserve the existing rerun limit and auxiliary-change rules.
- Warm the demo's selected TeX Live year before engine initialization.

### Changed

- Batch pdfTeX checkpoint memory comparisons with exact eight-word predicates.
- Retain only the occupied initial memory prefix for BibTeX, BibTeX8 and
  makeindex, with exact zero-fill restoration and a full-copy SIMD fallback.
- Exercise colliding edits with both annual native engines.
  TeX capacities, format files and package mirrors remain unchanged.

## [0.1.2] - 2026-12-02

### Fixed

- Compare checkpoint source prefixes and observed inputs exactly, preventing
  colliding 32-bit hashes from preserving stale typeset text in a preview.
- Reject in-flight checkpoint resume results after source invalidation or reset,
  so delayed responses cannot resurrect discarded source proofs.

### Changed

- Avoid repeated source hashing and line scans during checkpoint validation.
  Existing engine, format and mirror artifacts remain unchanged.
- Check prefix handling against a UTF-16 implementation corpus.

## [0.1.1] - 2026-12-01

### Added

- Separate opt-in `@wasmtex/eps-converter` package with pinned Stet runtime,
  Type 42/bounds/error patches, fonts, notices and a worker-local loader.
  Hosts retain scheduling and resource policy; the core SDK remains unchanged.

- Headless `onAssetDownload` diagnostics for format/map transfers, including byte
  progress without Content-Length, retry counts and classified failures.
- Explicit S3 provider, bucket, region and profile selection in mirror publishing;
  R2 remains the default and shell publishers share destination validation.
- LuaLaTeX heap checkpoints (`luatexHeapCheckpoints`): canonical compiles and page
  previews resume from the paragraph before an edit on a LuaHBTeX build whose
  Asyncify instrumentation covers only the line-read path. A refused or oversized
  checkpoint is reported, never kept.

### Fixed

- Decode repeated SyncTeX vertical coordinates (`=`), retain rule records and
  apply header offsets independently of magnification (#250).

- Match TeX Live internal font limits in pdfTeX/XeTeX and string limits in
  BibTeX/BibTeX8, avoiding failed font loads and truncated bibliography entries (#249).

- Ignore command-definition targets when indexing citations and references, avoiding
  false undefined-citation warnings for style aliases such as `\renewcommand\cite{\citep}`.

- Publish 2025 `773e39b19e04472d` and 2026 `4dbc8d3bf3a6f4ca` engines with
  bounded same-origin file recovery in main and auxiliary Workers. Existing
  annual formats and mirrors are reused with their original build receipts.

- Keep asset download request IDs distinct across overlapping engine sessions so
  completion of an old request cannot clear a newer request's network wait.

- Keep progressing format/map downloads alive, retry temporary failures within
  bounded budgets, and cancel active transfers when their engine is terminated.
  Missing formats remain optional; permission, exhausted network and invalid
  format failures no longer silently trigger format generation.
- Keep preloaded fonts in the LuaLaTeX format. The same cache-name fault left `nullfont`
  there, so `\int` and `\sum` without `amsmath` and every `picture` line and circle
  lost their glyphs. This release changes the format's bytes, unlike an optimization.
- Load virtual fonts under LuaLaTeX. The worker cached a VF without its suffix, and
  LuaTeX looks up a path it was given before opening it, in a format that searches
  by suffix alone. Times, Helvetica, Palatino, `mathptmx`, `newtx` and the like stayed
  real fonts with no outline and failed as a missing bitmap.
- Take LuaLaTeX heap checkpoints in Chromium. Its stack traces report sscanf's
  reader beside the line read once it inlines that indirect call, and the stack
  guard refused every checkpoint, so previews kept starting from the format. The
  checkpoint build now lists that reader too.
- Answer ok when the pdfTeX worker is asked to create a directory that already
  exists. Hosts sync every parent directory again, so a book with chapter
  folders logged "Not able to mkdir" for every keystroke.
- Record every input of a pdfTeX compile resumed from a heap checkpoint. The
  worker reopened the renamed recorder under its first name, so the job's `.fls`
  kept only what was flushed before the checkpoint, and a host trusting the
  complete manifest skipped later edits to files first read after that point and
  kept showing the old PDF. Workers report the fix as `resumeRecorder`; on older
  workers a resumed compile's manifest is incomplete.
- Keep chapter previews for a chapter that starts past the page limit. Such a
  chapter was refused until the next full compile, so scrolling to it afterwards
  fell back to prefix previews.
- Report settled references for documents whose only diagnostics are overfull
  boxes or missing glyphs. Any such warning used to withhold the evidence, so hosts
  ran a redundant settle pass on most documents with a bibliography.
- Compare the table of contents and other lists from the first compile of a
  document with a bibliography. A fresh compiler skipped the comparison, so a
  contents page moved by the first bibliography stayed stale until the next edit.
- Give BibTeX the citations of `\include`d chapters, which LaTeX writes to each
  chapter's own aux file; a book citing only inside chapters ran no bibliography.
- Empty a generated bibliography once the last citation is removed instead of
  leaving the engine's stale `.bbl` in place.
- Keep LuaLaTeX previews for documents with an existing error in the main file:
  the preview job's errors now carry the main file's name.
- Offer Unicode-engine previews only from a worker that finished a full pass, so a
  worker recreated after an interrupted compile no longer previews without references.

- Honor biblatex's `Please rerun LaTeX` warning after Biber output is loaded,
  so the compile settles references before marking them complete.

- Forward class-generated BibTeX databases (REVTeX notes and ACS controls) from
  the TeX engine to client and remote bibliography stages.

- Preserve ownership of the Asyncify buffer across full heap resets so rebuilding
  a checkpoint cannot overwrite its suspended execution state.

### Performance

- `previewColdPages(limit)` shows the first pages of a cold document before its first
  full compile, so long documents need not wait for a whole pass.

- With `previewPages(limit, { placement: true })`, preview an edit confined to one
  `\include`d chapter by typesetting that chapter alone on LuaLaTeX/XeLaTeX;
  `PagePreviewResult.firstPage` places it in the full PDF. Hosts that omit the option
  keep prefixes.

- Keep a generated `.bbl` while the BibTeX/Biber request is unchanged, so a prose edit
  in a cited document takes one TeX pass instead of two. Changed lists (`.toc`, `.lof`, …)
  still take the pass the forced rerun used to provide.
- Add XeLaTeX page-prefix previews (a separate job stopped after the requested page,
  converting only those pages), and preview LuaLaTeX/XeLaTeX edits to existing
  chapter files. `supportsPagePreviewSessions()` tells hosts that only pdfTeX forks.

- Keep a bounded earlier checkpoint in foreground preview sessions so edits before a prepared paragraph can continue while canonical compilation runs.


- Overlap pdfTeX startup downloads and bundle resolver helpers into its controller.
  Speculate on bounded first-compile response candidates without changing TeX lookup state.
- Offer a provisional first-pass PDF while canonical reference/bibliography/index settling
  continues, without extra engine passes or warm-edit work for hosts that omit the observer.

- Resume eligible TikZ discovery passes from browser heap checkpoints, retaining
  a full canonical main pass and rejecting prefixes that already read figure resources.
- Retire sibling figure pools on engine transitions, preserving engine and idle-policy ownership.

- Keep heap checkpoints near edits in sources without blank paragraph separators,
  using the preceding source line while preserving prefix/input validation.

- Add disposable pdfTeX page-prefix previews, including reuse of valid heap
  checkpoints. Preview auxiliary outputs are rolled back and full compilation
  remains the authority for diagnostics, references and export.

- Reduce the plain pdfTeX controller's initial main-memory allowance, with automatic
  promotion to the original capacity after a rolled-back failed attempt. Formats
  and checkpoint paths retain their original capacity; worker artifacts require
  a new qualified engine release before integrator adoption.

- Release SDK-owned Unicode warmup originals after worker initialization and remove
  redundant byte copies when exporting Unicode TeX Live caches. Worker caches,
  caller-owned warmup inputs and published format/mirror behavior are preserved.

### Added

- Host-provided local Biber stage executors, with operation cancellation forwarded
  through caching and HTTP adapters; the unregistered biblatex-lite default remains.

- Opt-in `compilePreview()` returns immutable, renderer-neutral PDF parts for final
  page-break incremental results, with deferred canonical materialization and stable
  head identity. `getRetentionStats()` observes retained JavaScript checkpoint buffers.

- Browser bundlers can resolve the optional PDF splicer lazily instead of shipping
  an unresolvable bare import that silently defeats page-break incremental compilation.

- Independent `heapCheckpoints: false` admission for headless compilers: retain
  page-break incremental compilation with the plain engine on memory-constrained runtimes.

- Configurable TikZ figure-engine idle lifetime; zero releases engines after each
  batch while keeping rendered figures. Failed batches also release their workers.

- Host-bounded heap checkpoint retention and automatic TikZ first-pass inline
  recovery, preserving the behavior already adopted by SDK consumers.
- Host-neutral accessible-PDF preflight and diagnostics, including configurable
  next-line suppression directives and shared figure/heading lint semantics.
- Reviewed PDF metadata repair plans that copy literal title/author values into
  missing hyperref metadata without overwriting source-owned keys.

- Reviewed diagnostic repair proposals for missing required argument slots and
  profile-bound package dependencies, with source/compile revision checks and
  root preamble edits for errors in included files.

- Exact-token reference repair queries and reviewed expected-source edits for
  undefined references and explicitly selected duplicate-label occurrences.

- Neutral, reviewable command/environment wrapping with explicit argument slots,
  source-preserving edits, project shadowing and conservative syntax/context refusal.
  Queries reuse indexed group boundaries on deeply nested source.

### Changed

- Unicode engines reduce WASM growth headroom, and dvipdfmx starts at 64 MiB
  instead of 256 MiB. Stack sizes, maximum capacities, formats and TeX Live
  mirrors are preserved. Source-built annual output, growth/recovery and
  alternating latency probes qualify the new engine releases.

- The source pdfTeX controller retains only the initialized heap prefix, reducing
  its restoration-copy storage while preserving grown-page clearing. Engine
  asset promotion remains subject to qualification; see the October memory record.
- Source Unicode controllers share a sparse initialization snapshot that omits
  internal zero gaps. XeTeX releases fetched ICU bytes after registering and
  capturing their WASM copy. Published formats and reset boundaries are preserved;
  engine release qualification remains separate.

- With a loaded compile root, reference diagnostics follow its outgoing include/load
  graph and duplicate markers expose bounded related declaration locations.

- Expose source-backed argument, invocation and environment selection ranges through
  the neutral language service, Monaco and JSON-RPC, reusing confirmed argument grammar.

- Provide parser-backed linked editing ranges for matched literal environment names
  through the neutral language service, Monaco and JSON-RPC.

- Reference completion searches directly associated source titles/captions, file
  locations and supported aux fields while inserting only the label key. Neutral
  filter text reaches Monaco and JSON-RPC; duplicate destinations, incomplete aux
  and unexpanded values cannot appear as a resolved reference.

- Separate SDK integration/API guides from contributor build and profiling procedures;
  correct engine asset setup, LuaLaTeX font support, SyncTeX usage and Yjs model binding.

### Fixed

- Reject retained PDF/SyncTeX artifacts and success after TeX explicitly reports
  a fatal no-output pass, preserving ordinary warning output and warm recovery
  with existing published engine controllers (#168).

- Completing an unfinished argument keeps its literal suffix but cannot replace
  the next command or source line. This keeps an open reference usable in Monaco
  when the document continues after the cursor.

- Reference inlays distinguish aux numbers from pages and omit unsupported, ambiguous
  or unexpanded values. Hosts can collect bounded included aux outputs through
  `readAuxFiles` and pass them to `updateAuxFiles`; cancelled headless metadata reads
  cannot publish obsolete reference data.

- Signature help shares completion context analysis for nested, optional, masked and
  starred invocations. Confirmed project macros and active package metadata now reach
  both the neutral service and Monaco; removed or ambiguous declarations cannot leak
  a stale signature. Neutral results expose precise argument indices and descriptors.

- Document highlights omit ambiguous duplicate labels, bibliography keys and redefined
  project commands, and do not use command declarations from unrelated roots.

- A synchronous Worker message-send failure no longer leaves a response waiter
  that consumes a subsequent request's reply. Other queued requests retain FIFO
  order, and the original transport error still reaches the caller.

- The authored pdfTeX controller now retains a locally generated base format and
  preserves project files when format preloading is skipped or fails, including
  INITEX failure. This controller fix requires a newly built engine asset release;
  existing immutable downloads are unchanged.

<!--
Add entries here as you land changes. Group them under these headings:
  Added / Changed / Deprecated / Removed / Fixed / Security
Keep them user-facing and concise. Example:
  ### Changed

- The accessible-export module and the TikZ figure-worker pool load on first use
  (dynamic imports) instead of with the headless compiler.
- The heap checkpoint controller loads with the engine on `init()` (dynamic import) instead
  of with the headless compiler, so host shells that never enable incremental compiles do
  not ship it.

### Fixed

- Forward search (`forwardLookupAll`) returns one region per typeset line. Matches are
  lifted to their line box (crossing formula-sized vboxes such as a fraction), so a formula
  no longer paints as dozens of nested fragments and an inline `\textit{…}` no longer leaves
  a splinter beside its line; boxes that abut on one baseline are joined; page and column
  containers are never returned (a line that owns only output-routine nodes yields nothing
  instead of a page-sized box); regions keep their real height instead of a 10 pt floor.
- The engine now fetches `bloom-filter.v2.bin` from the mirror and falls back to
  `bloom-filter.bin`. v2 is built at a 1e-4 false-positive rate (about 19 bits per key,
  ~380 KB) instead of 1e-2, so a cold compile no longer pays a mirror round trip for the
  handful of absent names that collided with the old filter. `scripts/gen-bloom-filter.mjs`
  can build it from a snapshot's published `texlive-provenance.json`.
- The pdfTeX worker's CDN fallback now fetches only the bucket names the bloom filter cannot
  rule out, in kpathsea order. Virtual and metric fonts are stored without their extension,
  so every `.vf`/`.tfm` lookup used to cost one guaranteed 404 before the hit, and a missing
  configuration file could cost up to seven (the name, the stripped name, and each retry
  extension) whenever one of those keys collided with the bloom filter. Measured on a
  `times`+`natbib`+`microtype` article against the production mirror: 11 misses (4.0 s of
  serial round trips) → 2 (0.3 s).
- `setMainFile() with the unchanged main file no longer drops the heap and page-break
  checkpoints. Hosts that re-assert the main file before every compile never resumed from
  a checkpoint before this.

### Added

- `onLoadProgress` constructor option: the format download percentage and every TeX Live
  file fetched on demand, so a host can show a progress bar and the current file during a
  cold start instead of a blank wait. `warmup({ onProgress })` already covers the prefetch.
- Heap checkpoints (`incremental: true` in browsers): a second pdfTeX build instrumented with
  Asyncify (`wasmtex-pdftex-checkpoint.*`) lets a compile be suspended before any line of
  the main file and resumed later with an edited tail, so edits anywhere after a checkpoint
  cost only the rest of the document (24-page article: 151 ms full, 30 ms resumed) and the
  checkpoint is reusable. Replaces the page-break-only checkpoints on that engine; Node hosts
  and the plain build keep the previous behavior.
- Accessible export (`WasmTexCompiler.exportAccessiblePdf()`): a tagged, PDF/UA-2 declared
  PDF produced by the LaTeX tagging kernel (`\DocumentMetadata{tagging=on}`, TeX Live 2026
  profile) on a sibling compiler, with the document language detected, a verified
  document-class support matrix, and a read-back report (`inspectPdfTagging`) of structure
  tree, language, figure alt coverage, headings and tables. Linter rules `a11y-graphics-alt`,
  `a11y-float-caption`, `a11y-heading-skip`, `a11y-pdf-metadata` (info by default).
- TikZ figure externalization (`tikzExternalization` on `WasmTexCompiler`): a document that
  calls `\tikzexternalize` now has its pictures rendered by a pool of sibling compilers
  (no shell escape) and reused across edits via the `external` library's own MD5 check;
  `mode: 'auto'` extends this to documents that load TikZ without calling it, with a
  never-worse-than-inline contract (documented library limits are detected and left inline;
  a failed figure job falls back to an inline compile). `\ref` inside pictures resolves and
  picture errors are surfaced in `errors` at their source lines; a main file can pin its
  mode with `% !WASMTEX tikz-externalization = off|document|auto`. A text-only recompile of a
  15-picture document drops from ~1.1 s to ~140 ms. Telemetry: `telemetry.tikzExternalization`.
  - Server-side xindy backend for index generation.
-->

### Changed

- Persistent TeX Live assets, negative lookups, and Bloom filters are isolated by
  year, mirror URL, and optional revision. Legacy year-only entries become misses.
  Instance cache clearing and the soft file-byte budget apply to one mirror;
  `clearTexliveCache({ version })` still clears all cached data for that year.
  Direct `PersistentCache` users can set `texliveUrl` and `mirrorRevision`.

- ⚠️ Headless overlapping compiles now reject with an `in progress` error.
  Edits, root changes, project replacement, and disposal abort obsolete compile
  and preparation promises with `AbortError`. Project replacement waits for
  cancellation; output/cache operations require an idle main engine. Aborted
  workers and checkpoints are retired before the next compile.

### Added

- `telemetry.texliveDependencies`: the exact TeX Live dependency set of a compile,
  unioned across rerun passes, and `warmup({ dependencies })` to prefetch that set in
  parallel next session. Measured against the live mirror, replaying the set takes a cold
  IEEEtran first compile from 12–23 s to ~2.3 s and acmart from 57 s+ to ~6 s. The set
  is fetched on top of the built-in manifest, never instead of it, and is cumulative over
  the compiler session so a preamble-snapshot compile does not shrink it (#80).
- Resolver evidence retains up to 1024 entries per pass (was 256), so the dependency
  set of a large document stays complete.
- Document Syntax Snapshot v8 exposes bounded, non-overlapping source-order blocks so
  downstream semantic engines can reason about adjacency without rescanning TeX.

### Fixed

- Node host installation rejects a second active adapter without changing globals.
  Disposal permits reinstall and cannot revive a disposed worker factory or remove
  a newer replacement. Dispose compilers before releasing their host handle.

- Published declarations use ESM-compatible relative import paths so TypeScript
  NodeNext consumers can resolve the complete API. An isolated package installation
  gate now checks public imports/types, UI bundling, and missing-file/export failures.

- LSP cancellation tracks only active requests, returns a cancellation error on
  settlement, and no longer suppresses a later request that reuses an ID. Invalid
  request parameters report `InvalidParams`; malformed document notifications no
  longer overwrite stored content.

- The pdfTeX worker stored host-preloaded TeX Live files (warmup and persistent
  cache) under their bare request name, so a TFM and a same-named virtual font
  (`ptmr7t`, every psnfss/Times document) overwrote each other and a rehydrated
  session failed with `Bad metric (TFM) file`. Preloads now use the same
  extension-normalized cache path as on-demand fetches (#80).

## [0.1.0] - 2026-07

Initial development snapshot. WasmTex is an embeddable, browser-based LaTeX editor with
real-time PDF preview.

### Added

- Full editor SDK (`wasmtex`): Monaco editor, in-browser pdfLaTeX (WASM) engine, and PDF.js
  preview, with a live compile loop.
- Headless compiler (`wasmtex/headless`) for callers that own their own editor/preview.
- Node host (`wasmtex/node`): the same from-source engine running under Node via
  `installNodeWorkerHost`.
- Multi-engine support with auto-detection: XeLaTeX and LuaLaTeX (`fontspec`,
  `unicode-math`, CJK, `\directlua`) in addition to pdfLaTeX.
- Bibliography support: BibTeX / biblatex+Biber detection with a pluggable backend
  interface; `makeindex` / `xindy` indexing.
- LaTeX language service (`wasmtex/lsp`) with a Monaco adapter and a transport-agnostic
  JSON-RPC server.
- SyncTeX (`wasmtex/synctex`): PDF ↔ source mapping for forward/inverse search.
- Warmup / preload path to eliminate first-compile cold start.
- Streaming TeX Live packages from a public CDN with SHA-256-verified engine assets — no
  self-hosting required.
- Licensing & compliance tooling: per-version license manifests, SBOM generation,
  corresponding-source archives, and release-notice gates.

[Unreleased]: https://github.com/corca-ai/wasmtex/compare/v0.1.9...HEAD
[0.1.9]: https://github.com/corca-ai/wasmtex/releases/tag/v0.1.9
[0.1.8]: https://github.com/corca-ai/wasmtex/releases/tag/v0.1.8
[0.1.7]: https://github.com/corca-ai/wasmtex/releases/tag/v0.1.7
[0.1.6]: https://github.com/corca-ai/wasmtex/releases/tag/v0.1.6
[0.1.5]: https://github.com/corca-ai/wasmtex/releases/tag/v0.1.5
[0.1.4]: https://github.com/corca-ai/wasmtex/releases/tag/v0.1.4
[0.1.3]: https://github.com/corca-ai/wasmtex/releases/tag/v0.1.3
[0.1.2]: https://github.com/corca-ai/wasmtex/releases/tag/v0.1.2
[0.1.1]: https://github.com/corca-ai/wasmtex/releases/tag/v0.1.1
[0.1.0]: https://github.com/corca-ai/wasmtex/releases/tag/v0.1.0

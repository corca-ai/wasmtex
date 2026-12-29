# WASM Engine & TeX Live

For contributors working on worker behavior and package resolution. Library users
should start with [asset setup](assets.md) and [headless integration](headless.md).
Source compilation is in [engine builds](engine-build.md); verification is in [engine testing](engine-testing.md).

Navigate to [routing](#detection--routing), [asset resolution](#asset-resolution-wasm--workers),
[preamble state](#preamble-snapshots), [persistent cache](#persistent-cache), or [compile robustness](#compile-robustness).

Production package bytes are served from immutable Cloudflare R2 prefixes at
`texlive.corca.ai`; [TeX Live mirror operations](texlive-mirror-operations.md)
documents publication and recovery.

For performance changes, the [engine optimization policy](engine-optimization-policy.md)
requires existing format bytes, output, and package snapshots to remain compatible,
including transparent adoption by existing CorTeX projects.

The [upgrade customization inventory](engine-upgrade-customizations.md) maps
maintained patches and build flags to their assumptions and tests. The
[performance guide](compile-performance.md) summarizes adopted optimizations;
[nested output](nested-output.md) documents the SDK's XDV/PDF handoff contract.

## Engine Setup

Worker readiness and complete engine initialization are separate. Startup also
waits for format and warmup preparation and, for XeLaTeX, the PDF converter.
Termination or failure of an owning worker cancels its startup downloads and
rejects initialization. A replacement worker cannot inherit the retired
initialization's continuations. Concurrent Unicode initialization callers share
the same work, including converter readiness.

Unicode engines retain fetched format bytes across worker restarts, but reinstall
them into each new worker's filesystem. A terminated worker's injected-format
flag and full-pass preview evidence are discarded. The annual
[restart regression](../src/engine/unicode-startup.smoke.test.ts) compiles through
the same engine instance before and after termination; it uses released formats.

### Consuming the library: sync a verified set (recommended)

Follow [engine asset setup](assets.md) to obtain and serve a manifest-verified set.
The SDK install contains the JavaScript library, declarations and notices; engine
controllers, WASM and formats are distributed separately.

### Contributing: stage a local build

Use the [engine build guide](engine-build.md) and stage outputs under
`public/wasmtex/<version>/`. Use [engine qualification tests](engine-testing.md)
before treating local build outputs as release candidates.

### Third-party boundary

WasmTex does not ship an externally-built engine controller or a borrowed
opaque upstream prebuilt engine bundle. The boundary is explicit:

- `wasm-build/*-worker.js`, `*-library.js`, and the C entry/interposition files are
  maintained here. Emscripten generates a separate `wasmtex-<engine>.js` core and
  `.wasm` binary from the pinned TeX Live source.
- TeX Live supplies pdfTeX, BibTeX/BibTeX8, makeindex, XeTeX, dvipdfmx, LuaHBTeX,
  kpathsea, and the libraries bundled with those engines. Emscripten 3.1.46 is the
  pinned compiler and supplies selected ports such as FreeType and ICU.
- XeTeX fetches `icudt68l.dat`, built from Unicode ICU 68.2 by
  `scripts/build-icu-data.sh`, from the versioned TeX Live mirror. TeX packages,
  fonts, and Lua runtime files also come from that mirror on demand.
- `src/synctex/synctex-parser.ts` is a TypeScript port of the reference SyncTeX
  algorithms; its upstream notice is retained in `LICENSES/SyncTeX.txt` and shipped
  with the package through `THIRD_PARTY_NOTICES.md`.
- Monaco Editor and PDF.js are host-provided peer dependencies. `pdf-lib` is an
  optional peer used only for incremental PDF splicing. None of these three is
  copied into `lib/`.

This separation keeps the authored protocol reviewable, makes generated artifacts
reproducible, and leaves each external component replaceable behind its existing
boundary.

## TeX capacity settings

The pdfTeX and XeTeX controllers set `font_max = 9000`, matching TeX Live
instead of the Web2C fallback of 500. LuaHBTeX manages its font table dynamically
and does not use this Web2C limit. BibTeX and BibTeX8 set `glob_str_size = 200000`
and `ent_str_size = 500` so long author lists and bibliography labels are not
truncated by the compiled-in defaults. These controller settings apply when
loading existing formats as well as on repeated runs; adopting them requires
the corresponding engine assets, independently of the SDK package.

The capacity settings ship in engine releases
[2025-c4f4b4aab22c9cd3](https://github.com/corca-ai/wasmtex/releases/tag/engine-2025-c4f4b4aab22c9cd3)
and [2026-e70bd014ab144891](https://github.com/corca-ai/wasmtex/releases/tag/engine-2026-e70bd014ab144891).
They retain the existing annual formats and mirrors. Previously rejected font
loads and truncated bibliography entries recover; unaffected output is qualified
separately from those intentional corrections.

## Shared immutable file storage

pdfTeX and XeTeX format installation and dvipdfmx font aliases borrow one owned byte buffer for
multiple MEMFS paths. `wasm-build/shared-file.js` copies a file's storage before
an in-place write, preserving the retained format and other aliases. Existing
open streams consult the node's current ownership after format replacement;
WASM heap views are never borrowed. Paths, permissions, format selection and
cache lifetimes remain unchanged. The build scripts bundle this helper before
the pdfTeX and XeTeX controllers and the converter. LuaHBTeX retains ordinary
file writes: its additional format borrowing did not establish a retained-memory
benefit with stable repeat-compilation latency during Safari qualification.

The annual controller byte ceilings live in the
[2025](../scripts/engine-performance-budgets-2025.json) and
[2026](../scripts/engine-performance-budgets-2026.json) performance budgets.
The shared immutable-file helper originally reduced distinct format backing
storage from 14,874,665 to 7,512,017 bytes in the four installed 2026 pdfTeX
format files under Safari. The [qualification record](history/compact-capacity-2026-10.md)
owns that measurement and the historical controller sizes; later controller
changes have separate byte budgets and qualification evidence.

## Multi-engine support (XeLaTeX / LuaLaTeX)

Many documents — anything using `fontspec`, `unicode-math`, system/OpenType fonts,
or CJK (`xeCJK`, `xetexko`, `luatexja`) — require **XeLaTeX** or **LuaLaTeX**, not
pdfTeX. WasmTex selects the engine automatically.

### Detection & routing

`src/engine/engine-select.ts` decides the engine from the **main file**:

1. A `% !TEX program = xelatex` / `%!TEX TS-program = lualatex` magic comment (wins).
2. Preamble heuristics: `\directlua` or a lua-only package → LuaLaTeX; `xeCJK`/
   `xetexko` → XeLaTeX; `fontspec`/`unicode-math`/`polyglossia`/`\setmainfont` →
   XeLaTeX. Comments are stripped so a commented-out `\usepackage{fontspec}` does
   not trigger a switch.
3. Otherwise pdfLaTeX.

Override with the `engine` option (`'auto'` | `'pdflatex'` | `'xelatex'` | `'lualatex'`):

```ts
new WasmTex('#editor', '#preview', { engine: 'auto' })      // default
new WasmTexCompiler({ engine: 'xelatex' })                   // force
```

`src/engine/compile-engine.ts` maps the detected engine to a concrete
`CompileEngine`: pdfLaTeX uses `wasmtex-pdftex`; **XeLaTeX** uses
`src/engine/xetex-engine.ts` (`WasmTexXetexEngine`), a two-worker pipeline —
XeTeX emits XDV, which dvipdfmx turns into a PDF:

```
wasmtex-xetex   (compilelatex) :  main.tex -> main.xdv
wasmtex-dvipdfm (compilepdf)   :  main.xdv -> main.pdf   (embeds fonts)
```

It preloads a prebuilt `wasmtex-xetex.fmt` and re-injects it before each run
(falling back to building it once via `compileformat` if the asset is absent) —
see *Prebuilt format* below. **LuaLaTeX** uses
`src/engine/luatex-engine.ts` (`WasmTexLuatexEngine`): LuaTeX writes PDF
directly, so it is a single `wasmtex-luatex` worker — no XDV, no dvipdfmx stage.
Both share `src/engine/tex-fmt-engine.ts` (the format-management + file-management
base). The LuaLaTeX WASM is built from source (see [engine builds](engine-build.md)) and verified end-to-end
(builds the `lualatex` format and compiles a real document, with CDN font fetch, to
a PDF); when the artifact is absent, routing to it degrades gracefully.

**Prebuilt format (cold-start fast path).** Initialization fetches the selected
format in parallel with worker boot. A valid prebuilt format avoids generating
one on the first compile. Only a missing prebuilt format permits format generation;
network, permission and corrupt-format failures reject initialization. Format/map
transfers use a byte-progress idle deadline and bounded same-URL retries. Healthy
transfers have no fixed total-duration cap in the SDK reader. The host must use
`onAssetDownload` to distinguish these waits from its own engine watchdog.
Synchronous on-demand worker requests retain their separate transport boundary;
optimization qualification must verify that the original format was actually used.

Build workflows can generate formats for a new annual source. Transparent engine
updates instead assemble the original format bytes with their generation receipts,
and test those bytes under the new binary. Compatibility depends on verified
layout and behavior, not simply an equal year or a different WASM hash.
Unicode assets use `.fmt.gz`; the loader decompresses them with
`DecompressionStream` and accepts responses already decoded by HTTP encoding.
See [source assembly](corresponding-source.md) for the promotion procedure.

**Project input recording.** pdfTeX, XeTeX, and LuaHBTeX run their LaTeX pass with
`-recorder` and return every `.fls` `INPUT`, without filtering by extension. The
headless orchestrator intersects those paths with its project VFS and combines the
result with bibliography/index requests to produce
`telemetry.dependencyManifest`. pdfTeX also records the preamble-format build and
unions those inputs when a snapshot is reused; otherwise a snapshot could hide
project files loaded by the preamble. Writing one of those recorded project files
invalidates the cached snapshot, while body-only/unrelated writes keep the fast path.
XeTeX's separate dvipdfmx stage still lacks
an equivalent authoritative input signal, so XeLaTeX manifests remain explicitly
incomplete even when its TeX-stage recorder succeeded.

**Bloom filter + built-in warmup.** The other cold-start cost is the worker
fetching its runtime (luaotfload/lualibs `.lua`, fonts) synchronously, one file
at a time, plus wasted lookups for files that don't exist. Two mechanisms
(mirroring pdfTeX) reduce it: the worker loads the CDN **bloom filter**
(`loadbloom`) and skips the sync XHR for any file it says is absent; and the
engine **prefetches** the known first-compile file set in parallel (overlapping
worker boot) and injects it via `preloadtexlive`, so supplied files are found locally. Unseen files still require on-demand lookup. The file set is `src/engine/luatex-manifest.ts`,
generated by `scripts/gen-luatex-manifest.mjs` from an instrumented compile
(regenerate when the runtime changes). The sends are fire-and-forget, so a
worker without these commands simply ignores them and fetches on demand.

**Persistent cache (return visits).** With `persistentCache: true` the Unicode
engines also use the durable IndexedDB cache (see [Persistent cache](#persistent-cache)):
the worker exposes `dumpcache`, and after a successful compile the engine persists
every fetched file (keyed by TeX Live year and mirror identity). On the next visit the engine rehydrates
that set and injects it instead of prefetching from the CDN, so already-cached files can be reused. Offline operation still requires local
engine assets, project files and every needed package/font. `clearCache()` / `clearTexliveCache()` drop it.

**Resolver evidence.** Every authored TeX worker reports the final result of each
TeX Live lookup through the same data-only worker protocol. The host validates,
deduplicates, and retains at most 1,024 resolver entries per pass, then exposes them as
`telemetry.resolver` under the exact engine/year/mirror profile. Cache, bloom-filter,
HTTP absence, and transport failure remain distinct. A transport failure is deliberately
not written to the negative cache; only evidence from an immutable-mirror response or a
known negative preload can suppress a later request. Browser and Node use the same worker
controllers and collector, so the evidence contract is identical in both hosts.

**Repeated compilation.** The prebuilt format is injected into the work dir once (it
persists in MEMFS across recompiles), and the remaining cost is genuine preamble
re-execution (notably luaotfload's reload for fontspec docs) plus typesetting.
LuaLaTeX does not use pdfTeX-style **preamble snapshots**: luaotfload's Lua
state is hostile to `\dump`-based precompilation, so precompiling the preamble
would need a careful worker port with graceful fallback.

When a Unicode engine's WASM artifact is **absent**, routing a document to it fails
to init and returns an **actionable** result — `this document requires XeLaTeX (…)` —
instead of a cryptic pdfTeX error (the harness classifies these as
`needs-xelatex-lualatex`). When the artifact is **present**, the same routing
compiles the document for real, no code change.

### Font-by-name (`xetexfontlist.txt`)

`scripts/gen-xetexfontlist.mjs` builds the font database XeTeX's font manager reads
to resolve fonts **by name** (`\setmainfont{Latin Modern Roman}`,
`\setCJKmainfont{Harano Aji Gothic}`), scanning the mirrored OTF/TTF/Type1 fonts
with `fc-scan` and emitting the record format `XeTeXFontMgr_FC.cpp` parses. Deployed
to `…/2025/pdftex/26/xetexfontlist.txt`. The worker is patched to route each font
fetch to the right format dir by extension (XeTeX's `createFont` always resolves with
`kpse_truetype_format`, but our OTF live under 47, Type1 under 32).

> **Two subtleties (both handled):**
> 1. **The record format has FIVE trailing numeric fields, not four.** The current
>    `XeTeXFontMgr_FC.cpp` path reads `opSizeInfo.subFamilyID` **twice** (an upstream
>    copy-paste bug). With only four, the C++ `>>` parser desyncs after the *first*
>    record and silently loads nothing. The generator emits the 5th field to match.
> 2. **Extension→format-dir routing** (above) is required so the matched OTF
>    actually loads.
>
> **Verified:** `\setmainfont{Latin Modern Roman}` and a Korean
> `\setCJKmainfont{Harano Aji Gothic}` document each compile to a PDF by name
> against the live CDN.

## Fonts made from Metafont source

About 1,300 TeX Live fonts, such as `bbm` and `dancers`, exist only as Metafont source.
TeX Live turns them into bitmaps by forking `mktexpk`, which a worker cannot do, so
`wasmtex-metafont.js` runs WebAssembly Metafont and GFtoPK inside the engine's
synchronous lookup instead. It is imported only when a document asks for such a font.

- `--wrap=kpse_find_glyph` reaches the controller for a PK file in pdfTeX, LuaTeX and
  dvipdfmx. The TFM fallback in each controller covers a metric file with no TFM in the
  mirror, such as `cmr13`, and runs only for a lookup that must succeed, as in kpathsea.
- The bridge (`wasm-build/metafont-bridge.js`) follows `mktexpk`, `mktextfm` and `mktexmf`:
  mode `ljfour`, base 600 dpi, magnification `N+R/600`, the same generated sources, and the
  same three tolerated errors. A fixed date keeps fonts that use random numbers repeatable.
- A font built only from the mirror is kept for the worker's life. A font built from
  project source is rebuilt on each lookup outside kpathsea's paths, so an edit reaches
  the next compile. A failure is never kept.
- XeTeX makes a TFM in its own filesystem and only the XDV reaches dvipdfmx, so dvipdfmx
  makes the same font again. Both are deterministic.
- `\pdfpkresolution` other than 600 still runs mode `ljfour`, at the matching magnification.

## Runtime completion observation

The pdfTeX build exports an authored, read-only post-pass hook. After the normal TeX
process has finished, it scans the in-memory control-sequence hash and documented LaTeX
registry names for public commands, environments, counters, colors, and key families.
It also reuses the existing recorder input list. The worker returns this data separately;
it does not alter TeX state, outputs, logs, or rerun decisions, and completion never calls
the hook directly.

Both engine and TypeScript boundaries are bounded. Names containing protocol control
characters or exceeding the name limit are ignored; commands and each registry category
have record ceilings; dropped counts make affected snapshot fields incomplete; and the
retained serialized snapshot is capped at 2 MiB. Older pdfTeX assets that lack completeness
metadata are accepted only as unproven coverage. XeTeX/LuaTeX currently expose the same
snapshot schema but mark command and registry observations unsupported. Rebuild and deploy
the pdfTeX controller/module/WASM set together before relying on this capability.

## TeX Live & R2

Packages are fetched via synchronous XHR inside the WASM worker. Controllers built
with `asset-download.js` distinguish a genuine 404 from permission, transport and
HTML-response failures. Transient network/408/429/5xx failures retry the same file
at most three times. Main, converter and auxiliary Workers reserve retries from
the compiler's shared allowance of eight; they return unused retries with their
terminal reply. Initialization and the first compile share that allowance; a new
public compile call renews it after prior operations settle. Automatic passes do
not renew it. Legacy controllers retain their previous behavior.

Synchronous XHR cannot reliably report intermediate bytes. It retains a bounded
150-second request timeout and emits start/retry/end events, reporting response
bytes only after completion. It makes bounded immediate retries without a busy
wait. Async format/map reads use a 30-second byte-idle timeout and 2/8/20-second
retry delays; received bytes keep a slow unknown-length response alive. Transport
failure does not trigger local format generation. Hosts must retain a bounded
watchdog for paths without byte-progress evidence.

- **Mirror**: Immutable snapshots are served from Cloudflare R2 through `texlive.corca.ai`; no configuration is needed for basic usage.
- **Structure**: Files are organized by mirror revision, TeX Live version, and format IDs (for example, `snapshots/<revision>/2025/pdftex/26/` for `.sty` files).
- **Bloom Filter**: A ~380 KB bloom filter (`bloom-filter.v2.bin`, 1e-4 false positives; older snapshots fall back to the ~190 KB `bloom-filter.bin` at 1e-2) is fetched at startup and loaded into the worker. It allows the worker to skip sync XHR for files that definitely do not exist on the mirror. Regenerate with `node scripts/gen-bloom-filter.mjs`.
- **Caching**: A Service Worker (`public/sw.js`) caches these files locally to enable offline compilation and speed up subsequent runs.

### URL Resolution Order
The `texliveUrl` is determined as follows:
1. `options.texliveUrl` passed to the constructor.
2. `VITE_TEXLIVE_URL` environment variable.
3. The immutable R2 snapshot pinned for that TeX Live year.

The default R2 mirror works out of the box. An explicit URL should likewise name
an immutable snapshot rather than mutable discovery metadata.

## Asset Resolution (WASM & Workers)

Engine drivers load controller/module/WASM and format files under
`<assetBaseUrl>/wasmtex/<year>/`. The browser component resolves an explicit base,
then its build-time base, then its own script location; headless defaults to `/`.
The [asset setup guide](assets.md#configure-the-host) owns host-facing configuration.

pdfTeX's checkpoint binary shares the ordinary controller, selected with
`?engine=checkpoint`; see [checkpoint builds](engine-build.md#checkpoint-engine-build-wasmtex-pdftex-checkpoint).
Missing optional Unicode assets produce an engine-unavailable result; required
release artifacts must still be present during CI assembly.

### Host adapters (browser vs. Node)

*Which kind* of worker runs the WASM is a host concern, not an engine concern. The
engine drivers create their worker through `createEngineWorker` (`src/engine/worker-host.ts`)
instead of `new Worker(...)` directly; the default factory returns a browser Web
Worker, so the browser path needs no setup. A non-browser host installs its own
factory once via `setWorkerFactory(...)` before constructing any engine.

The Node adapter ships in `wasmtex/node` (`src/engine/node-host.ts`):
`installNodeWorkerHost` installs a `worker_threads`-backed factory and an asset
`fetch` shim that serves `assetBaseUrl` files from a local `publicDir` while the TeX
Live CDN passes through. The browser glue is reused verbatim — the bootstrap shims
`self`/`postMessage`/`onmessage` and a synchronous `XMLHttpRequest` (sync HTTP via
`curl --compressed`, so gzip-encoded CDN assets like the ICU data file decode
correctly) — so **pdfLaTeX, XeLaTeX, LuaLaTeX, and BibTeX all run under Node**, not
just pdfTeX:

The [Node integration recipe](headless.md#server-side-compilation-node) shows
installation and disposal order. The factory and fetch shim are global to the
host; terminate compiler workers before restoring the previous installation.


Cross-host parity is verified in CI: `src/engine/cross-host-parity.smoke.test.ts`
asserts the Node output matches the browser-generated golden for pdfLaTeX, LuaLaTeX,
XeLaTeX, and BibTeX. The [execution model](execution-model.md) documents the full
client/server-split rationale.

### Self-hosting the engine assets (manifest + sync)

The [asset setup guide](assets.md) owns download commands, destination layout and
host configuration. Release assembly and exact source identities are maintained
in [corresponding-source releases](corresponding-source.md).

## Unicode engine initialization snapshots

The XeTeX and LuaTeX source build flags start linear memory at 128 MiB rather
than 768 MiB, retaining `ALLOW_MEMORY_GROWTH=1` and the same stack size. This
changes engine bytes, not the TeX Live snapshot or format contract. Qualification
must cover allocation beyond the initial heap and subsequent document reuse;
see the rebuilt-engine differential mode in the [development guide](develop.md).
An experiment changing only the WASM memory declaration is useful for isolating
this variable, but does not replace a source rebuild or qualify release assets.

The released XeTeX, LuaTeX and dvipdfmx controllers reset C state between
compiles by restoring sparse initialization snapshots. A shared
`wasm-build/heap-snapshot.js`, bundled before each Unicode controller, scans
64 KiB pages and packs their occupied prefixes into one byte array plus an
offset table. Restore writes each retained range and clears its surrounding
gaps, preserving the original extent and every byte. Memory grown after a
snapshot remains outside its reset boundary, as before.
XeTeX's ICU re-snapshot uses the same representation and releases fetched JS
data after successful registration and capture; failures retain it for retry.
The dvipdfmx build starts at 64 MiB, with growth enabled. XeTeX, LuaHBTeX and
dvipdfmx reserve 5% geometric growth headroom, capped at 16 MiB. Stack sizes,
maximum capacities and TeX limits remain unchanged. These settings bound resize
headroom, not document size or browser resident memory. Large raster conversion
can grow the converter well beyond its initial allocation; grown capacity does
not shrink on document reset. The
[heap-growth qualification](history/heap-growth-2026-10.md) records output,
growth/error recovery and latency checks. No additional runtime asset or
package-cache eviction is needed.

The released pdfTeX controller omits its initial zero suffix, scanning 8-byte
blocks and retaining the original bytes through the last nonzero block.
It preserves pdfTeX's distinct reset rule: both the omitted suffix and every
page grown after initialization are cleared before another TeX pass. Its
`heapSnapshotBytes` timing field reports the retained copy, not WASM capacity.
The [October memory qualification](history/heap-memory-2026-10.md) records
annual output comparisons, rebuilt assets, browser memory and timing limits.

This representation preserves published `.fmt` bytes. It is separate from
both preamble formats and resumable execution checkpoints. Source rebuilds
can change linked WASM bytes; qualify their output under the
[optimization policy](engine-optimization-policy.md) before consumer adoption.

## Preamble snapshots

To cut keystroke→PDF latency, the engine precompiles the document **preamble**
(everything before `\begin{document}`) into a custom `.fmt` and reuses it so body
edits only typeset the body instead of re-running every package load and font
setup. This is the `mylatexformat`/precompiled-preamble technique, applied
automatically inside the WASM worker.

**How it works (per compile):**
1. The worker splits the main file at `\begin{document}` and retains the exact preamble.
2. **Text unchanged** → the cached preamble `.fmt` is reused (a *snapshot hit*);
   only the body is typeset. The compile result reports `preambleSnapshot: true`.
3. **Text changed** (or first compile) → the preamble `.fmt` is rebuilt once, then
   reused on subsequent body edits. The rebuild is reported as `preambleRebuilt: true`.

SyncTeX line numbers are preserved by padding the body with blank comment lines so
the precompiled body keeps the same line offsets as the full source.

### Graceful fallback

Some preambles are hostile to precompilation (e.g. packages that misbehave under
`-ini`/`\dump`). The engine degrades gracefully:

- If building the preamble `.fmt` fails, the worker logs the failure and runs a
  normal full compile for that document.
- If a snapshot compile produces critical errors (missing kernel macros such as
  `normalsize is not defined`, or unexpected `Undefined control sequence`), the
  worker discards the cached `.fmt` and retries with the base format — so output
  correctness always wins over the speed optimization.

### Durable preamble snapshots

Set `persistentPreambleCache: true` to retain successful pdfLaTeX preamble formats
across compiler and worker sessions. The browser cache is a 32 MiB bounded LRU in
IndexedDB. It is independent of `persistentCache`, which stores fetched TeX Live
files rather than the document-specific format.

A snapshot key binds the engine build receipt, TeX Live year and URL, immutable
mirror revision, and exact preamble bytes. An explicit `formatAssetBaseUrl` also
binds the normalized effective format URL; the default source preserves existing
keys. Hosts must use immutable format sources and qualify their compatibility
with the selected engine. The override changes only base-format downloads,
including their gzip variant: workers, converters, bibliography, and build
receipts still use `assetBaseUrl`. Headless figure and export siblings inherit it. Recorder-observed project files used by
the preamble are stored with SHA-256 digests and rechecked before restore. A changed
style/class file, malformed entry, incompatible schema, missing build receipt, or
unavailable IndexedDB therefore fails closed to a normal preamble rebuild.
The SDK supplies the current preamble text with a verified cache import, so the
worker can use exact equality for later edits. Older SDKs that omit this evidence
get a cache miss and rebuild; the legacy 32-bit worker hash remains wire metadata
and cannot admit an in-session cache hit.

```ts
new WasmTexCompiler({
  completionProfile: { id: 'production-2025', mirrorRevision: 'immutable-r42' },
  persistentPreambleCache: true,
})
```

The worker returns a copied format only when it rebuilt the preamble; persistence
runs off the compile response path. `clearCache()` clears both TeX Live assets and
durable preamble snapshots. Within one preamble-cache instance, loads that update
recency or remove corrupt entries share the save/clear queue. Clear invalidates
pending dependency-hash preparation and waits for already-admitted operations, so
those operations cannot restore cleared snapshots or their index. This does not
provide a transaction across independent cache instances or browser tabs.

The pdfTeX WASM build starts with a 64 MiB growable heap. The worker copies this
heap for initialization restore, so keeping the initial allocation bounded avoids
multiplying an unused 512 MiB reservation while still allowing large documents to
grow on demand. `PDFTEX_INITIAL_MEMORY` can override the default for build-corpus
experiments.

### Opting out

Set `disablePreambleSnapshot: true` to turn the feature off entirely and always run
a full compile. Useful when debugging a precompile-hostile document or comparing
timings.

```ts
// Browser editor
new WasmTex('#editor', '#preview', { disablePreambleSnapshot: true })

// Headless compiler
new WasmTexCompiler({ disablePreambleSnapshot: true })
```

This is a construction-time option — snapshots stay on by default and there is no
public runtime toggle on the editor/compiler.

> Note: the snapshot logic lives in the authored controller
> (`wasm-build/pdftex-worker.js`). When rebuilding the engine, it ships as
> `wasmtex-pdftex.worker.js`, separate from the generated module and `.wasm` binary.

## Persistent cache

By default the engine caches TeX Live assets only in memory (plus the optional
service worker for HTTP responses), so a cold start re-fetches packages every
session. Setting `persistentCache: true` turns on a **durable IndexedDB cache**
of previously fetched assets. Offline use additionally requires engine assets,
project inputs and every needed package; unseen resources still need a network.

**How it works:**
- On init, the engine rehydrates the durable cache (bound to TeX Live year and mirror identity)
  and injects every stored file into the worker — so files seen in a previous
  session are already present and never re-fetched.
- After a compile that fetched new files, the engine exports the worker's TeX
  Live cache (`dumpcache`) and persists it (non-blocking, best-effort).
- Each year/mirror namespace has a soft file-byte budget (default 150 MB) with
  least-recently-used eviction. Eviction does not remove another mirror's data;
  several mirror namespaces can therefore occupy more than one budget. Bloom
  and negative metadata are outside the file budget, and a just-saved payload
  larger than the budget is retained, as before.

```ts
new WasmTex('#editor', '#preview', { persistentCache: true })
// or headless: new WasmTexCompiler({ persistentCache: true })
```

Warmup and persistent caching can be combined. Measure duplicate preparation
and unused downloads before enabling both for every visit. The durable asset
cache keys include the year, normalized absolute mirror URL, and optional resolver
profile `mirrorRevision`. Different URLs or revisions never share files, Bloom
filters, or negative lookups. The endpoint must identify immutable contents.
This is distinct from the engine build/profile identity of durable preamble
snapshots, whose keys are unchanged. Caller-supplied warmup bytes still need to
match the selected profile. See [warmup](warmup.md).

**Migration and clearing.** Old year-only entries and records missing the current
identity are cache misses; the first return visit repopulates from the selected
mirror. Old entries remain unused until a year-wide clear. `clearCache()` on an
enabled editor/compiler drops its mirror namespace; the pdfTeX path also clears
its separate durable preamble cache. `PersistentCache.clear()` waits for that
instance's preceding saves and invalidates worker dumps started before clearing. The standalone `clearTexliveCache({ version })`
removes every mirror namespace and legacy entry for that year. Stop concurrent
writers before a year-wide clear; other instances/tabs can otherwise repopulate
it. These operations do not flush already running workers' in-memory files:

```ts
await editor.clearCache()
// or, without an instance:
import { clearTexliveCache } from 'wasmtex'
await clearTexliveCache({ version: '2025' })
```

**Graceful fallback.** Where IndexedDB is unavailable (SSR, locked-down
contexts), the option silently no-ops — the engine still works, just without
durable caching.

## Compile robustness

The SDK rejects a controller's success status and attached output when the TeX
log explicitly reports a fatal error with no PDF/DVI output. Published controllers
can retain a previous run's file after an early stop, including exit status 1.
Such a result exposes neither PDF nor SyncTeX, retains its diagnostic log, and
cannot establish fresh compile metadata. Ordinary status-1 warning output remains
available. This admission rule works with existing engine and format bytes.
After any unsuccessful headless compile, the project index clears compile-derived
aux, engine-command and trace values while preserving source symbols. Raw
`readOutput()` still reads the engine filesystem and is not a freshness guarantee.

### Rerun cycle detection

LaTeX often asks to be run again to settle cross-references and citations
(`Rerun to get cross-references right`, `Label(s) may have changed`, …). The
`RerunController` (`src/engine/rerun-controller.ts`) drives these auto-reruns and
**guarantees termination**:

- It caps the number of reruns (default 5).
- It detects non-convergence: each pass contributes the exact supplied
  cross-reference state (the semantic trace / `.aux`). If that state stops
  changing while the log still asks for a rerun, the document is oscillating or
  stuck, so it stops with a sensible status (`cross-references may be stale` or
  `cross-references did not converge`) instead of thrashing forever.

The controller backs both the browser editor (`WasmTex`) and the headless
compiler, and resets between user edits.

### SIMD

The native TeX engines ship scalar-only. The auxiliary snapshot controller uses
a separate optional 125-byte SIMD scanner with a full-copy fallback. pdfTeX
uses a separate 121-byte SIMD page scanner for checkpoint capture and memory
reset, with the original scalar capture/fill fallback. Both modules only read
the imported engine memory.
TeX's algorithm is inherently sequential, so a
`-msimd128` build would accelerate only a few vectorizable inner loops — a small
realistic upside for a typical compile — while adding a second artifact that
must be gated on browser capability. The runtime capability detector
(`wasmSimdSupported()` in `src/engine/wasm-features.ts`) exists so that if a
measured experiment ever justifies a SIMD artifact, it can be served only where
supported, with the scalar build as fallback.

## Service Worker
The browser `WasmTex` component attempts to register `sw.js` unless disabled.
The headless compiler does not register a service worker. The integrating host
must serve the script from an allowed origin/scope; registration is best-effort.
- If `assetBaseUrl` is automatically resolved, it will look for `sw.js` at that same base path.
- Ensure your hosting environment allows service workers (served over HTTPS or localhost).
- To disable: set `serviceWorker: false` in options.

## Related Documents
- [docs/texlive-upgrade.md](texlive-upgrade.md): Detailed internals and TeX Live upgrade guide.
- [docs/architecture.md](architecture.md): System architecture overview.

## PDF conversion input evidence

XeLaTeX additionally reports `pdfConversionInputs`: bounded successful file-read
opens observed inside dvipdfmx. This includes native/MEMFS hits that bypass the
HTTP resolver. TeX's `inputFiles` recorder and its completeness retain their
existing meaning. The headless SDK unions conversion observations across reruns
and filters project paths into the dependency manifest, excluding generated and
system inputs. Mirror files actually opened also contribute their cache-backed
resource identity to dependency prefetch. Unused cache entries do not count.

The observer does not change file selection or read bytes. It limits records to
4,096 paths of at most 4,096 characters, excluding temporary internal files.
Already-open streams and unsupported I/O paths remain unproven; conversion
coverage stays incomplete even when no limit is reached. A host must retain its
conservative invalidation fallback. Older workers omit the additional evidence.

## Moved reference sections

These anchors preserve existing bookmarks. Follow the links to the focused guides.

<a id="building-the-unicode-engine-from-source"></a>
<a id="shipping-it-ci-build--deploy"></a>
<a id="building-lualatex-luahbtex-from-source"></a>
See [Building the Unicode engine from source](engine-build.md#building-the-unicode-engine-from-source) in its dedicated guide.

<a id="checkpoint-engine-build-wasmtex-pdftex-checkpoint"></a>
See [Checkpoint engine build](engine-build.md#checkpoint-engine-build-wasmtex-pdftex-checkpoint) in its dedicated guide.

## Heap checkpoint allocation

The SDK validates consumed prefixes and observed text inputs by exact string
equality, not content fingerprints. Edits and resets invalidate pending resume
results. Chapter selection keeps the first longest admissible prefix. A prefix
of at most 64 Ki UTF-16 units in a document of at least 256 Ki units is materialized
from two pieces when it spans at least two units. This bounds the explicit copy
and lets V8 release obsolete suffixes. Other engine implementations can choose
their own string storage. Locating the first changed unit skips equal 4,096-unit
blocks, then searches the first differing block or trailing partial block.

A preview fork shares immutable input maps and prefix strings. Its checkpoint
membership and last-use counters are independent. Within one capture batch the
SDK can reuse recorder evidence only for the same target and the same ordered
list of reads. Filters receive a separate copy. The sorted text view of a
project is discarded on the next filesystem change.

The checkpoint controller reserves its Asyncify buffer before capturing the
initial heap. Every full reset therefore retains the allocator's ownership of
that buffer, and later TeX allocations cannot overwrite a pending unwind.
Checkpoints stay bound to the same worker and engine release. This allocation
is separate from the SDK's retained-checkpoint count and byte budgets.

Capable workers share immutable nonzero 4 KiB blocks and unchanged working-file
buffers across retained chapter states. The worker enforces the host's count and
actual backing-byte budget, returning the surviving IDs and allocated bytes;
shared buffers count once. Live Wasm extent, snapshot temporaries and JS metadata
remain outside this bound. Prefix validity uses observed native filesystem reads
rather than a recorder that may still have buffered writes. The SDK owns source
validation and drops proofs for worker-evicted IDs.

The source controller walks existing images in increasing page order, giving
the most recent image priority. It compares exact bytes before reusing a page.
If the sum of per-image and file lengths fits, the retained set fits even
without sharing. Otherwise the controller counts distinct allocations from
newest to oldest and drops the first over-budget checkpoint and all older ones.
The final response always reports the exact total.

During restore, SIMD searches skip pages that are about to be overwritten.
On the 256th gap, the scanner clears the remaining suffix in one pass to bound
the number of calls for fragmented images. The scalar path clears the entire
heap first. These controller changes require a newly built worker. Existing
immutable releases keep their original implementation.

For workers supporting both shared and line checkpoints, a zero head floor
and multiple slots allow a smaller plan when more than four standalone chapter
commands exist. A cursor in a known chapter or a single changed chapter with
an unchanged main file identifies the focus. The SDK requests the focused
chapter, body start and up to three other lines at intervals of one quarter
of the chapter count rounded up. When an earlier edit invalidates the last
distinct later chapter, the plan also targets that line for a return trip.
The SDK remembers only two offsets for this purpose. A file-local cursor can request a
paragraph checkpoint. Existing valid lines, worker capabilities and budgets
determine which captures actually occur. A later jump may need to replay
more chapters. The same prefix and input checks apply to every restore.

The SIMD page scanner skips zero gaps and suffixes without changing captured
bytes, ordering or the exact comparison used to share a retained block. Reset
leaves already-zero pages untouched; dirty pages are cleared before restoring
the snapshot. This avoids unnecessary writes to untouched memory capacity on
demand-paged systems. It preserves the original prefix/whole-heap reset bounds,
including clearing later-grown pdfTeX memory, and does not shrink the WASM heap.

pdfTeX allocates its main memory and font arrays at full capacity and writes a
small part of them. Reading an untouched page still makes macOS and Windows
commit it, so a scan of the whole heap costs the memory it only checks.
`wasmtexIdleRanges` reports the unwritten ranges and the allocator's break, and
the snapshot, capture and reset scans skip them. The ranges describe the
current heap and are read before it is overwritten. Array capacities, formats
and captured bytes do not change. Without the export every scan stays complete.

## Disposable page-prefix previews

The explicit headless `previewPages()` operation is separate from canonical
compilation. Its worker capability is advertised only when the native
`setPreviewPageLimit` export exists. `preview-hook.py` patches generated pdfTeX
control flow and fails closed on upstream drift; it changes no format layout or
package input. At the next main-control boundary after the requested page count
ships, the engine returns to PDF finalization without unwinding unfinished TeX
token stacks. The next request restores the engine heap as usual.

The worker snapshots its working directory before the attempt and restores it
in `finally`, including previous auxiliary files and arbitrary project resources.
Package caches remain warm. These transient copies add cost for large projects;
the operation does not promise a fixed latency or a memory bound. A valid heap
checkpoint can skip the unchanged prefix. An existing secondary TeX edit may
use only a retained checkpoint with complete proof that the file was unread;
otherwise the SDK requests full compilation. The SDK never publishes partial
metadata as a full compile and requires a successful baseline. The
[preview API contract](compiler-api.md#deferred-pdf-preview-parts) defines host reconciliation.

A `createPagePreviewSession()` host may clone a nearby checkpoint and an optional
earlier fallback into a separate
same-build worker. Both retained states count toward the same 192 MiB copy
ceiling, with shared backing buffers counted once. The fallback is omitted if
it would exceed the ceiling. Switching states never reimports lookup caches.
The fork copies the actual package cache, lookup maps and
Bloom state; it skips unrelated warmup and format preparation. Its worker URL,
endpoint, native data pointer and engine build identity must agree. It accepts
only disposable previews. Setup cancellation terminates the sibling and settles
its startup wait without killing the canonical parent. The caller owns returned
session disposal. [Compiler API](compiler-api.md#deferred-pdf-preview-parts)
defines proof checks, the 512 MiB heap / 192 MiB copy admission bounds and fallback.

When both workers advertise direct preview transfer and the host supports
`MessageChannel`, sibling startup overlaps the parent's export. A single
structured clone queues the state for the sibling. The sender stays open
until import settles or setup is abandoned, including when the parent replies
after cancellation. Earlier workers use the original host relay.

LuaLaTeX previews need no engine patch or new release. The SDK writes the
current main source as a separate `<job>-wasmtex-preview` job whose first line
begins with a `shipout/after` hook; the author's text follows on that same line,
so diagnostic line numbers stay unchanged. After the requested page count ships,
`tex.finish()` runs normal end-of-job cleanup and PDF finalization. The job
starts from copies of the job-named inputs (`.aux`, `.toc`, `.bbl`, …) that the
last full pass recorded, so references match that pass. A `find_write_file`
callback sends every `\openout` into `wasmtex-preview-out/`, so a stopped
prefix cannot truncate an `\include`d chapter's `.aux` or another project file
the next full pass reads. The stop reports an unclosed group; the SDK removes
only that line from the returned log. Errors in the author's main file keep its
name, so a document with an existing error still previews. Because each prefix
reads every source afresh, edits to existing secondary `.tex` files preview too;
new files and non-TeX resources fall back to `compile()`. No fork session is offered.

XeLaTeX previews follow the same separate-job pattern, also without an engine
release. XeTeX has no `tex.finish()`, and `\end` is not allowed in the output
routine, so after the requested page ships the hook ends the transcript's line
and reads from the terminal in batch mode. That fatal error closes the files and
writes the XDV postamble; batch mode keeps it out of the transcript the SDK
parses. dvipdfmx then converts only the prefix pages. XeTeX has no
`find_write_file`, so writes run as in a full pass: job-named files land under
the preview job's name, and the SDK restores the `\include`d chapters' aux files,
read once after each full pass, when the preview ends. (`\nofiles` was rejected:
it skips expanding aux writes, hiding their errors, and drops `\if@filesw`-guarded
write nodes, which can move breaks.)

With `placement`, a chapter edit skips the pages before the chapter. When the
only change since the full pass is one `\include`d chapter, the hook adds
`\includeonly{<chapter>}`, and the omitted chapters restore their counters from
their aux files, as LaTeX always does.
- **Discarding pages.** Shipouts are discarded until the unnamed `include/before`
  hook runs (named include hooks do not parse a name containing `/`). A blank
  `openright` page before the chapter heading carries no new left mark, so it is
  discarded too, rather than showing the previous chapter's running head.
- **Stopping.** The job stops at `include/after`, or once the pages up to
  `pageLimit` have shipped.
- **Placement.** The full pass's transcript gives the chapter's first physical
  page: the ` [n` page announcements before `(./<chapter>.tex` opens. XeTeX wraps
  the transcript at 79 characters and LuaTeX at 79 bytes, and the excerpt line of
  a box warning is skipped. The count is trusted only when it equals the
  transcript's `Output written … (N pages`.
- **Validation.** The preview's first page number must match the full pass's at
  that position (allowing one discarded blank page). The chapter's first contents
  entry (number, title, page, anchor) must match the full pass's aux file.

Otherwise the chapter is refused until the next full pass, and the preview falls
back to a prefix.

Both Unicode engines preview only from a worker that finished a successful full
pass, since an engine recreated after an interrupted compile has none of the
auxiliary files a preview reads. An edit to a project `.tex` file the full pass
read before the job's `.aux` (that is, in the preamble) needs a full compile, as a
changed main-file preamble does.

## Restoring published builds in CI

For the released 2025 and 2026 catalog, some original format artifacts have expired. The download action binds the exact catalog SHA-256 to each published manifest SHA-256. It verifies the manifest before reading paths, verifies all 41 members including build receipts and compares any checked-in license manifest before installation. A different catalog uses the explicit component runs. Refresh these pins only after matching a published release to its reviewed catalog and generation receipts.

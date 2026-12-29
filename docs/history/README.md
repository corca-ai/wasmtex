# Historical engineering records

These records preserve experiments and past qualification results. Their pins,
timings, failures and intermediate decisions apply to the recorded revision;
they do not describe the current API or release status. Current guides live one
level up, starting with the [documentation index](../README.md).

| Record | Scope | Current guide |
| --- | --- | --- |
| [Unwritten pdfTeX heap ranges](unwritten-heap-2026-12.md) | Scans that skip unwritten capacity, range checks, and macOS and Linux memory. | [Compile performance](../compile-performance.md) |
| [Preview transfer and bounded restore](checkpoint-transfer-2026-12.md) | Annual builds, original formats, browser output, timing and RSS. | [Compile performance](../compile-performance.md) |
| [Chapter checkpoint placement](chapter-planning-2026-12.md) | Focused capture, repeated edits, first-jump cost and return placement. | [Compile performance](../compile-performance.md) |
| [SDK input storage and repeated edits](sdk-inputs-2026-12.md) | Format input keys, dense chapters, download buffers and repeated book edits. | [Compile performance](../compile-performance.md) |
| [Sparse checkpoint search and sibling ownership](checkpoint-simd-2026-12.md) | SIMD page/reset proofs, annual output and Linux RSS, WebKit tradeoffs, stale sibling regressions and input retention. | [Compile performance](../compile-performance.md) |
| [Exact cached and rerun state](state-evidence-2026-12.md) | Three native hash-collision regressions, persistent import compatibility and bounded rerun termination. | [Engine runtime](../engine.md) |
| [Checkpoint scanning and auxiliary snapshots](checkpoint-memory-2026-12.md) | Exact predicates and restore proofs, annual native/browser output, initialization, book-edit and memory costs. | [Compile performance](../compile-performance.md) |
| [Checkpoint input validation](checkpoint-source-2026-12.md) | Collision and delayed response regressions, SDK costs and book output. | [Engine](../engine.md) |
| [TeX Live run files and Metafont fonts](tex-runtime-files-2026-11.md) | Why mid-cycle mirrors were published, the comparison with real `mktexpk`, list stages and build traps. | [Mirror operations](../texlive-mirror-operations.md) |
| [LuaLaTeX heap checkpoints](luatex-heap-checkpoints-2026-11.md) | Selective Asyncify for LuaHBTeX, stack guard, engine page limit, preview/compile timings, annual artifacts and source. | [Compiler API](../compiler-api.md#luatex-heap-checkpoints) |
| [LuaLaTeX virtual fonts and the rebuilt format](luatex-virtual-fonts-2026-11.md) | The cache-name fault behind failing virtual fonts and missing math symbols, and the one release that changed format bytes | [Engine guide](../engine.md) |
| [Recorder inputs after a resume](resume-recorder-2026-11.md) | Truncated recorder after a heap-checkpoint resume, stale host reuse, controller fix, annual artifacts and source. | [Headless compiler](../headless.md) |
| [Foreground preview fallback](preview-fallback-2026-10.md) | Earlier-edit delay, bounded two-state forks, rejected whole-chapter fallback, annual artifacts and source. | [Compile performance](../compile-performance.md) |
| [pdfTeX startup measurements](startup-2026-10.md) | Annual transport/init qualification, paper edit and bandwidth measurements, provisional first PDF, rejected TikZ pass suppression. | [Compile performance](../compile-performance.md) |
| [September 2026 compile experiments](compile-performance-2026-09.md) | Memory/warmup, font investigation, dvipdfmx index, build flags, fmt cache and transfer decisions. Later sections supersede earlier holds. | [Compile performance](../compile-performance.md) |
| [October 2026 heap memory experiment](heap-memory-2026-10.md) | Unpromoted pdfTeX/Unicode snapshot candidates, annual output comparisons, browser timings and Unicode RSS measurements. | [Compile performance](../compile-performance.md) |
| [Unicode heap growth experiment](heap-growth-2026-10.md) | Growth headroom and converter initial-memory screening; source qualification. | [Compile performance](../compile-performance.md) |
| [Cache memory experiments](cache-memory-2026-10.md) | Warmup lifetime, cache transfers and rejected delta/auxiliary/checkpoint candidates. | [Compile performance](../compile-performance.md) |
| [Compact pdfTeX capacity screening](compact-capacity-2026-10.md) | Plain-engine working allowance, capacity-preserving promotion and rejected first-restore shortcut. | [Compile performance](../compile-performance.md) |
| [Disposable page-prefix preview](page-preview-2026-10.md) | Annual native releases, prefix/full pixel parity, auxiliary isolation and measured preview costs. | [Compile performance](../compile-performance.md) |
| [LuaLaTeX/XeLaTeX previews](unicode-preview-2026-11.md) | XeLaTeX separate-job previews, chapter-file previews, article/book timings and pixel parity (2026 only). | [Compile performance](../compile-performance.md) |
| [pdfTeX AVL experiment](pdftex-fontmap-2026-09.md) | Rejected single-probe optimization and its limited qualification. | [Compile performance](../compile-performance.md) |
| [HTTP compression experiment](http-compression-2026-09.md) | Point-in-time response sizes and rejected extra wrappers. | [Compression diagnostics](../http-compression.md) |
| [Early warmup measurements](warmup-legacy.md) | Legacy timings without a complete pinned reproduction record. | [Warmup](../warmup.md) |
| [Nested output fix](nested-output-2026-09.md) | Failure investigation and original release qualification. | [Nested output](../nested-output.md) |

Name new records by topic and date. Retain the original qualification limits;
append a clearly dated correction rather than silently rewriting results.
Every record links to its current guide, and that guide summarizes the decision
without duplicating the log. Raw reports remain in fixture/release evidence
bundles. Commit-bound legal/source audits stay in the separate
audited [license evidence collection](../license-evidence/README.md).

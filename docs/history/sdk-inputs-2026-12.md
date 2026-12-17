# SDK input storage and repeated edits, December 2026

This record accompanies [compile performance](../compile-performance.md).
It compares the 0.1.6 SDK (2493b43) with 0.1.7 on macOS arm64.

## Storage and isolated costs

Run the following from the repository root with Node 24.22.1. Use fresh
processes in A B B A order five times. The table gives medians of ten
processes per build. Each timed operation discards three warmups and
reports the median of fifteen calls.

```sh
mkdir -p report/v016
git archive v0.1.6 lib | tar -xf - -C report/v016
node --expose-gc scripts/bench-checkpoint-inputs.mjs report/v016/lib
node --expose-gc scripts/bench-checkpoint-inputs.mjs lib
```

| Measurement | 0.1.6 | 0.1.7 |
| --- | ---: | ---: |
| Additional heap after eight format checkpoints, bytes | 39,415,536 | 37,696 |
| Format hit, ms | 2.748 | 0.0025 |
| Compare a 1 MiB unchanged suffix, ms | 1.808 | 0.051 |
| Locate 3,000 includes on one line, ms | 81.041 | 0.175 |
| Find breaks in the same line, ms | 81.277 | 0.083 |
| Strip comments, ms | 2.176 | 0.027 |
| Plan for 800 files, ms | 1.593 | 0.314 |
| ArrayBuffer bytes at the response sample | 25,165,824 | 12,648,448 |
| Assemble 12 MiB in memory, ms | 0.870 | 1.013 |

A stub engine supplies one-byte outputs. The heap delta after forced
collection excludes pre-existing input storage. Eight boundaries share a
1 MiB chapter and a 3,000,000-byte CSV. Exact string references avoid
serializing both files per key. Different document revisions may retain
different strings. Dependency discovery follows literal input and include
commands and conservatively tracks ambiguous paths. Macros can compute
filenames beyond the scope of this scan.

The synthetic unencoded response has an accurate length and 64 KiB chunks.
Collection runs at the last byte callback and the buffer sample follows
assembly. This measures a specific allocation overlap. The lower buffer
cost came with slower Node assembly. Neither fixture measures process RSS,
WASM capacity, network latency or complete document performance.

## Repeated book edits

Four rounds used the same A B B A order for each workload with both annual
asset sets. The first three overlapped other qualification work. The last
ran separately. Each configuration used a fresh browser per SDK run and
alternated the edit and its inverse. Times pool the individual samples.
The mixture of documents affects the pooled median.

| Category | Samples per SDK | 0.1.6 median, ms | 0.1.7 median, ms |
| --- | ---: | ---: | ---: |
| Initial compile | 240 | 2,564.25 | 2,550.50 |
| Ordinary edit | 3,328 | 544.00 | 545.00 |
| Index term | 320 | 831.20 | 737.90 |
| Section title | 320 | 805.70 | 725.00 |
| Label insertion or removal | 320 | 643.40 | 731.45 |
| All warm edits | 4,288 | 590.75 | 601.90 |

The separate round gave 519.0 and 519.4 ms for ordinary edits. Preparing
local index and list inputs before the full pass avoids redundant work.
Rebuilding checkpoints that may have consumed old references costs time
on repeated label edits. On the three reference-sensitive workloads, 960
candidate retention records differed in IDs or byte counts.

Across 9,056 compiles there were no differences in normalized PDFs, errors
or the job's aux, toc and ind outputs within a workload and annual profile.
PDF comparison ignores dates and IDs, expanding compressed objects with
qpdf where necessary and ignoring the timestamp in the XeTeX creator string.
Warm edits had zero upstream misses. This checks compatibility for these
fixtures. Separate checks compared forward references after edits and
reverts with fresh compiles.

### Reproduction parameters

Use `scripts/bench-book-edits.mjs` with `--checkpoints 16 --checkpoint-mib 192`,
distinct output directories and `--sdk-entry /report/v016/lib/headless.js`
or `/lib/headless.js`. Point `--assets` at the extracted annual engine
directory and `--texlive-url` at the matching snapshot.

| Engine release | Snapshot under https://texlive.corca.ai/snapshots/ |
| --- | --- |
| 2026-6890bd20ebd9bc85 | 2026-d26706764b740276/2026/ |
| 2025-8c6e06bfa485b81a | 2025-2e1df8aa17d29d66/2025/ |

The columns below are browser, engine, heap, layout, chapters, sections,
repetitions, edit chapter and optional variant. Chapter N uses
`--edit chapters/chN.tex`. The bib variant adds `--bib`.

```text
chromium pdflatex true include 24 24 20 6
chromium pdflatex true include 24 24 20 23
chromium pdflatex false include 12 6 20 8
firefox pdflatex true input 12 6 20 9
webkit pdflatex true include 12 6 20 11
chromium pdflatex true input 64 6 20 32
chromium pdflatex true include 16 8 20 1
chromium pdflatex true include 16 8 20 8 bib
chromium xelatex false include 12 8 12 7
chromium lualatex false input 12 8 12 4
firefox pdflatex true include 24 12 12 23
webkit pdflatex true input 24 12 12 6
chromium pdflatex true include 12 8 20 6 label
chromium pdflatex true include 12 8 20 6 section
chromium pdflatex true include 12 8 20 6 index
```

| Variant | From | To |
| --- | --- | --- |
| label | `Every function` | `Every function\label{experiment}` |
| section | `Section 0` | `Part Zero` |
| index | `index{composition}` | `index{theory}` |

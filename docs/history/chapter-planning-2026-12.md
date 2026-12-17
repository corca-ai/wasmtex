# Chapter checkpoint placement, December 2026

This SDK record accompanies [compile performance](../compile-performance.md).
It compares 0.1.7 (b0d6b48) with 0.1.8 on macOS arm64 and Node 24.22.1.
The same published worker, WASM, formats and TeX Live snapshot served both
builds for each year.

## Decision

Rebuilding every later checkpoint after each edit spends time copying state
that the next keystroke in the same chapter invalidates. On shared line-capable
workers with multiple slots and a zero head floor, focus the plan when more
than four standalone chapters are available. Request the current chapter,
body start and up to three roughly equally spaced chapter boundaries. Include
the previous distinct later chapter to support a return trip. A local paragraph
can still be requested. Earlier valid captures can survive independently of
the new requests. Retention stays subject to the same count and byte limits.

Placement uses cursor information or one changed literal input under an
unchanged main source. Prefix, recorder input and worker admission rules still
govern whether a checkpoint is usable. Chapters vary in size and a jump to
an uncaptured location can require more typesetting.

## Measurements

The table covers 14 heap-enabled workloads. Times are pooled medians in
milliseconds except for the p95 row. The other three workloads exercise
plain pdfLaTeX and Unicode engines. The 2,408 compiles matched on normalized
PDF, aux, toc, ind and errors, with zero warm upstream misses. Timing and
retained checkpoint identities can differ. Other qualification work ran
concurrently, so small differences should be treated cautiously.

| Metric | Samples per SDK | 0.1.7 | 0.1.8 |
| --- | ---: | ---: | ---: |
| Initial compile | 56 | 3647.8 | 2704.9 |
| Warm edit | 960 | 720.3 | 532.2 |
| Warm edit p95 | 960 | 2082.9 | 1782.4 |
| Sum of worker texRunMs per warm edit | 960 | 690.9 | 505.1 |
| Ordinary text including bibliography fixture | 656 | 559.0 | 467.0 |
| Index term | 80 | 742.7 | 635.9 |
| Label | 80 | 748.4 | 642.2 |
| Section title | 80 | 737.1 | 631.6 |
| Sequential chapter switches | 32 | 710.3 | 509.7 |
| Scattered chapter switches | 32 | 687.8 | 556.2 |
| Warm retained checkpoint MiB | 960 | 64.24 | 44.91 |
| Maximum observed warm retained MiB | 960 | 110.63 | 76.78 |
| Warm controls without heap checkpoints | 176 | 393.0 | 393.9 |

Retained bytes count worker-reported shared checkpoint storage, excluding
live WASM, temporary copies and other process memory. The aggregate wall
time across the 960 warm edits fell from 702.94 to 566.16 seconds. This
percentage differs from the change in median because workloads vary in cost.

A separate test alternated chapters 6 and 24 in 24-chapter books with 24
sections, 12 edits, both layouts and both years. A first attempt with only
regularly spaced fallbacks increased returns to chapter 24 from 141 to
416 ms. Remembering the previous distinct position brought the chapter 24
median to 132 ms versus 144 ms in the paired rerun. The first jump still
cost 426 ms versus 145 ms. The chapter 6 median fell from 1530 to 1157 ms.

## Reproduction

Use the [book lab](../engine-testing.md#book-edit-lab) with
`--checkpoints 32 --checkpoint-mib 256`. Use fresh directories and the
[annual pins and normalization procedure](sdk-inputs-2026-12.md#reproduction-parameters).
Extract the reference with `git archive v0.1.7 lib` into `report/v017`.
Alternate `--sdk-entry /report/v017/lib/headless.js` and
`--sdk-entry /lib/headless.js` in A B B A order. Each arm runs 2026 and 2025.
The fields below are browser, engine, heap, layout, chapters, sections,
repetitions, edit chapter and variant. The bib, label, section and index
variants use the same substitutions as the preceding record.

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
chromium pdflatex true include 24 12 8 6 switch
chromium pdflatex true input 24 12 8 6 step
```

Use `--edit chapters/chN.tex` for chapter N. The switch variant cycles
`--edit-paths` in order 6, 23, 2, 13, 9, 18, 4, 11. The step variant uses
chapters 6 through 13 in order. For the separate return workload use
`--edit-paths chapters/ch6.tex,chapters/ch24.tex`.

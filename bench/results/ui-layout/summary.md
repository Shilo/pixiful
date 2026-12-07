## Per-event results

Script = dispatch + microtasks (the harness sample). Frame = main-thread work in the measured frame(s) after the event (or per rAF-paced frame for HD drags). Writes = MutationObserver records in the shadow root (script + frame). Layouts and style recalcs = CDP counts over the timed trials / events (include frame and forced layouts). LoAF = long animation frames per 100 events.

| Scenario | Params | Variant | n | Script median ms [95% CI] | Script p95 [95% CI] | Frame median | Frame p95 | DOM writes/event | Layouts/event | Style recalcs/event | LoAF/100 | Longest LoAF ms | vs baseline |
|---|---|---|---:|---|---|---:|---:|---:|---:|---:|---:|---:|---|
| ui-color-change 1x |  | ui/color-change [base] | 800 | 0.875 [0.810, 1.04] | 4.34 [3.54, 4.71] | 2.65 | 10.7 | 10.0 | 3.00 | 5.02 | 0.00 | 0.00 |  |
| ui-color-change 1x |  | ui/color-change [layout] | 800 | 0.890 [0.845, 0.995] | 4.21 [3.48, 4.63] | 2.71 | 9.53 | 10.0 | 3.00 | 5.01 | 0.00 | 0.00 | 1.02 [0.470, 2.57] no significant difference (MDE ±236.4%) |
| ui-color-change 1x |  | ui/color-change [final] | 800 | 1.09 [0.950, 1.19] | 3.42 [3.24, 4.13] | 3.02 | 8.28 | 10.0 | 3.00 | 5.01 | 0.00 | 0.00 | 1.25 [0.720, 1.91] no significant difference (MDE ±100.5%) |
| ui-color-change 4x |  | ui/color-change [base] | 800 | 3.68 [3.62, 3.82] | 9.44 [8.84, 10.4] | 9.02 | 19.5 | 10.0 | 3.00 | 3.82 | 0.00 | 0.00 |  |
| ui-color-change 4x |  | ui/color-change [layout] | 800 | 3.40 [3.24, 3.43] | 10.0 [9.12, 12.7] | 8.40 | 19.7 | 10.0 | 3.00 | 3.89 | 0.00 | 0.00 | 0.925 [0.830, 0.996] no significant difference (MDE ±14.0%) |
| ui-color-change 4x |  | ui/color-change [final] | 800 | 3.61 [3.43, 3.78] | 10.2 [9.26, 13.8] | 9.28 | 21.8 | 10.0 | 3.00 | 3.94 | 0.00 | 0.00 | 0.982 [0.839, 1.14] no significant difference (MDE ±24.5%) |
| ui-first-input 1x |  | ui/first-input [base] | 50 | 28.0 [26.8, 29.9] | 51.2 [34.4, 56.3] | 4.30 | 8.20 | n/a | n/a | n/a | n/a | 50.5 |  |
| ui-first-input 1x |  | ui/first-input [layout] | 50 | 25.8 [24.6, 26.8] | 31.3 [30.0, 41.8] | 3.54 | 5.09 | n/a | n/a | n/a | n/a | 0.00 | 0.924 [0.830, 0.994] no significant difference (MDE ±13.8%) |
| ui-first-input 1x |  | ui/first-input [final] | 50 | 24.9 [24.6, 25.9] | 36.1 [30.7, 47.7] | 3.57 | 5.85 | n/a | n/a | n/a | n/a | 0.00 | 0.890 [0.831, 0.949] no significant difference (MDE ±10.0%) |
| ui-first-input 4x |  | ui/first-input [base] | 50 | 128 [124, 134] | 187 [151, 233] | 23.7 | 43.6 | n/a | n/a | n/a | n/a | 163 |  |
| ui-first-input 4x |  | ui/first-input [layout] | 50 | 119 [114, 124] | 147 [132, 150] | 21.2 | 28.6 | n/a | n/a | n/a | n/a | 149 | 0.929 [0.868, 0.973] no significant difference (MDE ±8.5%) |
| ui-first-input 4x |  | ui/first-input [final] | 50 | 118 [113, 124] | 146 [133, 162] | 21.9 | 28.9 | n/a | n/a | n/a | n/a | 135 | 0.916 [0.876, 0.964] no significant difference (MDE ±7.1%) |
| ui-tool-switch 1x |  | ui/tool-switch [base] | 800 | 1.50 [1.47, 1.52] | 2.98 [2.71, 3.49] | 3.11 | 6.07 | 60.1 | 4.70 | 8.45 | 0.00 | 0.00 |  |
| ui-tool-switch 1x |  | ui/tool-switch [layout] | 800 | 1.68 [1.67, 1.69] | 4.20 [3.21, 4.74] | 2.16 | 5.08 | 26.7 | 3.00 | 3.05 | 0.00 | 0.00 | 1.12 [1.05, 1.16] no significant difference (MDE ±7.1%) |
| ui-tool-switch 1x |  | ui/tool-switch [final] | 800 | 1.72 [1.70, 1.74] | 5.70 [5.40, 5.82] | 2.23 | 6.48 | 26.7 | 3.00 | 3.05 | 0.00 | 0.00 | 1.15 [1.08, 1.25] no significant difference (MDE ±11.1%) |
| ui-tool-switch 4x |  | ui/tool-switch [base] | 800 | 7.63 [7.43, 7.83] | 34.4 [31.5, 36.7] | 14.1 | 56.4 | 60.1 | 4.70 | 8.80 | 0.250 | 53.0 |  |
| ui-tool-switch 4x |  | ui/tool-switch [layout] | 800 | 8.24 [8.04, 8.45] | 41.3 [39.5, 43.7] | 9.83 | 35.3 | 26.7 | 3.00 | 3.20 | 0.625 | 105 | 1.08 [0.907, 1.48] no significant difference (MDE ±41.9%) |
| ui-tool-switch 4x |  | ui/tool-switch [final] | 800 | 8.72 [8.46, 9.04] | 40.1 [36.8, 41.8] | 9.87 | 32.5 | 26.7 | 3.00 | 3.18 | 0.125 | 60.4 | 1.14 [0.947, 1.33] no significant difference (MDE ±27.3%) |
| ui-zen-tool-switch 1x |  | ui/tool-switch?zen=1&lib=/bench/browser/builds/base/index.js | 800 | 4.38 [4.23, 4.51] | 10.5 [9.05, 11.5] | 6.50 | 15.0 | 71.3 | 8.40 | 14.4 | 0.00 | 0.00 |  |
| ui-zen-tool-switch 1x |  | ui/tool-switch?zen=1&lib=/bench/browser/builds/layout/index.js | 800 | 5.69 [5.22, 6.22] | 27.5 [16.5, 36.1] | 2.93 | 8.32 | 32.8 | 5.00 | 7.45 | 0.00 | 0.00 | 1.30 [0.981, 1.77] no significant difference (MDE ±52.3%) |
| ui-zen-tool-switch 1x |  | ui/tool-switch?zen=1&lib=/bench/browser/builds/final/index.js | 800 | 3.11 [2.77, 3.32] | 11.0 [10.1, 14.8] | 2.80 | 8.84 | 34.8 | 5.00 | 7.43 | 0.00 | 0.00 | 0.711 [0.514, 0.984] no significant difference (MDE ±59.0%) |
| ui-zen-tool-switch 4x |  | ui/tool-switch?zen=1&lib=/bench/browser/builds/base/index.js | 800 | 34.4 [32.7, 36.5] | 88.9 [85.5, 91.7] | 48.6 | 154 | 70.0 | 8.41 | 15.4 | 39.1 | 165 |  |
| ui-zen-tool-switch 4x |  | ui/tool-switch?zen=1&lib=/bench/browser/builds/layout/index.js | 800 | 34.0 [32.8, 35.6] | 82.1 [79.0, 84.9] | 13.0 | 35.5 | 32.7 | 5.00 | 7.50 | 21.9 | 140 | 0.987 [0.725, 1.38] no significant difference (MDE ±58.1%) |
| ui-zen-tool-switch 4x |  | ui/tool-switch?zen=1&lib=/bench/browser/builds/final/index.js | 800 | 22.6 [21.8, 23.4] | 49.7 [48.6, 52.4] | 10.9 | 34.6 | 34.8 | 5.00 | 7.58 | 0.750 | 180 | 0.658 [0.424, 0.758] faster (MDE ±51.5%) |

## Mount to first input

| Scenario | Variant | Total median ms | Ready ms | First input script ms | First frame work ms | Cold first mount total ms |
|---|---|---:|---:|---:|---:|---:|
| ui-first-input 1x | ui/first-input [base] | 28.0 | 15.8 | 7.24 | 4.30 | 63.7 |
| ui-first-input 1x | ui/first-input [layout] | 25.8 | 15.6 | 6.33 | 3.54 | 64.1 |
| ui-first-input 1x | ui/first-input [final] | 24.9 | 14.8 | 6.44 | 3.57 | 63.0 |
| ui-first-input 4x | ui/first-input [base] | 128 | 67.8 | 33.9 | 23.7 | 287 |
| ui-first-input 4x | ui/first-input [layout] | 119 | 67.3 | 29.9 | 21.2 | 301 |
| ui-first-input 4x | ui/first-input [final] | 118 | 65.3 | 30.1 | 21.9 | 283 |

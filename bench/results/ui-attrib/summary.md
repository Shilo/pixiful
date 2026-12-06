## Per-event results

Script = dispatch + microtasks (the harness sample). Frame = main-thread work in the measured frame(s) after the event (or per rAF-paced frame for HD drags). Writes = MutationObserver records in the shadow root (script + frame). Layouts and style recalcs = CDP counts over the timed trials / events (include frame and forced layouts). LoAF = long animation frames per 100 events.

| Scenario | Params | Variant | n | Script median ms [95% CI] | Script p95 [95% CI] | Frame median | Frame p95 | DOM writes/event | Layouts/event | Style recalcs/event | LoAF/100 | Longest LoAF ms | vs baseline |
|---|---|---|---:|---|---|---:|---:|---:|---:|---:|---:|---:|---|
| ui-color-change 1x |  | ui/color-change [integ] | 800 | 1.20 [1.17, 1.23] | 2.90 [2.47, 4.04] | 3.06 | 6.72 | 84.0 | 4.00 | 5.01 | 0.00 | 0.00 |  |
| ui-color-change 1x |  | ui/color-change [c-only] | 800 | 0.780 [0.765, 0.805] | 1.57 [1.51, 1.64] | 2.68 | 4.94 | 10.0 | 3.00 | 5.01 | 0.00 | 0.00 | 0.650 [0.596, 0.714] faster (MDE ±13.7%) |
| ui-color-change 1x |  | ui/color-change [ui-c] | 800 | 0.765 [0.750, 0.785] | 2.32 [1.91, 2.92] | 2.64 | 5.76 | 10.0 | 3.00 | 5.01 | 0.00 | 0.00 | 0.637 [0.588, 0.695] faster (MDE ±12.6%) |
| ui-first-input 1x |  | ui/first-input [integ] | 50 | 42.9 [37.7, 45.1] | 56.0 [49.1, 60.4] | 12.1 | 16.9 | n/a | n/a | n/a | n/a | 0.00 |  |
| ui-first-input 1x |  | ui/first-input [c-only] | 50 | 35.7 [33.7, 43.1] | 58.7 [49.2, 77.2] | 7.21 | 17.1 | n/a | n/a | n/a | n/a | 64.3 | 0.830 [0.771, 1.10] no significant difference (MDE ±29.3%) |
| ui-first-input 1x |  | ui/first-input [ui-c] | 50 | 26.7 [23.4, 30.4] | 44.4 [34.4, 51.4] | 5.37 | 13.1 | n/a | n/a | n/a | n/a | 0.00 | 0.622 [0.547, 0.728] faster (MDE ±22.7%) |
| ui-frame-step 1x |  | ui/frame-step [integ] | 640 | 0.855 [0.840, 0.865] | 1.27 [1.22, 1.32] | 3.39 | 5.78 | 37.0 | 2.00 | 2.00 | 0.00 | 0.00 |  |
| ui-frame-step 1x |  | ui/frame-step [c-only] | 640 | 0.490 [0.485, 0.495] | 0.725 [0.700, 0.750] | 3.04 | 4.76 | 6.00 | 1.02 | 1.02 | 0.313 | 1006 | 0.573 [0.544, 0.598] faster (MDE ±7.0%) |
| ui-frame-step 1x |  | ui/frame-step [ui-c] | 640 | 0.490 [0.485, 0.495] | 0.825 [0.760, 0.975] | 3.03 | 5.52 | 6.00 | 1.02 | 1.02 | 0.156 | 191 | 0.573 [0.558, 0.590] faster (MDE ±4.0%) |
| ui-layer-visibility 1x |  | ui/layer-visibility [integ] | 640 | 0.450 [0.445, 0.460] | 0.780 [0.710, 0.825] | 3.87 | 6.25 | 35.1 | 1.00 | 1.00 | 0.00 | 0.00 |  |
| ui-layer-visibility 1x |  | ui/layer-visibility [c-only] | 640 | 0.360 [0.355, 0.365] | 0.520 [0.500, 0.540] | 3.74 | 4.92 | 5.03 | 1.00 | 1.00 | 0.00 | 0.00 | 0.800 [0.734, 0.839] faster (MDE ±10.0%) |
| ui-layer-visibility 1x |  | ui/layer-visibility [ui-c] | 640 | 0.340 [0.335, 0.345] | 0.525 [0.505, 0.545] | 3.62 | 4.72 | 5.03 | 1.00 | 1.00 | 0.00 | 0.00 | 0.756 [0.710, 0.782] faster (MDE ±7.1%) |
| ui-tool-switch 1x |  | ui/tool-switch [integ] | 800 | 3.56 [3.49, 3.66] | 7.52 [7.28, 8.03] | 5.75 | 12.4 | 111 | 5.55 | 11.2 | 0.00 | 0.00 |  |
| ui-tool-switch 1x |  | ui/tool-switch [c-only] | 800 | 3.46 [3.40, 3.58] | 7.31 [6.94, 7.95] | 5.52 | 11.0 | 63.8 | 4.70 | 8.45 | 0.00 | 0.00 | 0.973 [0.865, 1.09] no significant difference (MDE ±17.8%) |
| ui-tool-switch 1x |  | ui/tool-switch [ui-c] | 800 | 1.79 [1.77, 1.84] | 3.77 [3.49, 4.34] | 3.69 | 7.78 | 60.1 | 4.70 | 8.45 | 0.00 | 0.00 | 0.502 [0.434, 0.568] faster (MDE ±21.2%) |

## Mount to first input

| Scenario | Variant | Total median ms | Ready ms | First input script ms | First frame work ms | Cold first mount total ms |
|---|---|---:|---:|---:|---:|---:|
| ui-first-input 1x | ui/first-input [integ] | 42.9 | 17.1 | 13.1 | 12.1 | 83.8 |
| ui-first-input 1x | ui/first-input [c-only] | 35.7 | 16.2 | 12.1 | 7.21 | 84.8 |
| ui-first-input 1x | ui/first-input [ui-c] | 26.7 | 13.6 | 8.49 | 5.37 | 72.7 |

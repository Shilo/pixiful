## Per-event results

Script = dispatch + microtasks (the harness sample). Frame = main-thread work in the measured frame(s) after the event (or per rAF-paced frame for HD drags). Writes = MutationObserver records in the shadow root (script + frame). Layouts and style recalcs = CDP counts over the timed trials / events (include frame and forced layouts). LoAF = long animation frames per 100 events.

| Scenario | Params | Variant | n | Script median ms [95% CI] | Script p95 [95% CI] | Frame median | Frame p95 | DOM writes/event | Layouts/event | Style recalcs/event | LoAF/100 | Longest LoAF ms | vs baseline |
|---|---|---|---:|---|---|---:|---:|---:|---:|---:|---:|---:|---|
| ui-color-change 1x |  | ui/color-change [integ] | 800 | 2.02 [1.95, 2.08] | 4.72 [4.67, 4.82] | 5.16 | 9.37 | 84.0 | 4.00 | 5.01 | 0.00 | 0.00 |  |
| ui-color-change 1x |  | ui/color-change [ca0823c] | 800 | 3.40 [3.20, 3.52] | 8.55 [7.23, 8.88] | 4.49 | 9.24 | 109 | 6.00 | 10.0 | 0.125 | 59.2 | 1.68 [1.43, 1.94] slower (MDE ±24.0%) |
| ui-color-change 1x |  | ui/color-change [ui-c] | 800 | 1.21 [1.15, 1.26] | 3.12 [3.04, 3.18] | 3.97 | 8.25 | 10.0 | 3.00 | 4.88 | 0.00 | 0.00 | 0.597 [0.515, 0.739] faster (MDE ±29.4%) |
| ui-color-change 4x |  | ui/color-change [integ] | 800 | 8.26 [7.88, 8.53] | 28.9 [27.6, 30.3] | 16.5 | 25.7 | 84.0 | 4.00 | 5.02 | 0.250 | 55.9 |  |
| ui-color-change 4x |  | ui/color-change [ca0823c] | 800 | 24.8 [23.3, 26.2] | 44.8 [42.7, 47.8] | 15.5 | 30.0 | 109 | 6.00 | 9.97 | 1.25 | 71.3 | 3.01 [1.56, 3.78] slower (MDE ±88.2%) |
| ui-color-change 4x |  | ui/color-change [ui-c] | 800 | 5.45 [5.24, 5.64] | 10.1 [9.38, 15.4] | 13.7 | 20.9 | 10.0 | 3.00 | 4.74 | 0.125 | 50.0 | 0.660 [0.615, 0.722] faster (MDE ±12.1%) |
| ui-first-input 1x |  | ui/first-input [integ] | 50 | 43.4 [39.9, 44.2] | 51.0 [48.0, 55.7] | 12.2 | 15.4 | n/a | n/a | n/a | n/a | 0.00 |  |
| ui-first-input 1x |  | ui/first-input [ca0823c] | 50 | 20.9 [19.8, 24.3] | 34.3 [29.8, 42.3] | 5.29 | 9.50 | n/a | n/a | n/a | n/a | 0.00 | 0.481 [0.454, 0.574] faster (MDE ±18.2%) |
| ui-first-input 1x |  | ui/first-input [ui-c] | 50 | 25.6 [20.9, 27.5] | 34.6 [31.0, 46.7] | 5.13 | 8.45 | n/a | n/a | n/a | n/a | 0.00 | 0.590 [0.483, 0.690] faster (MDE ±29.1%) |
| ui-first-input 4x |  | ui/first-input [integ] | 50 | 211 [205, 229] | 291 [253, 336] | 40.8 | 93.4 | n/a | n/a | n/a | n/a | 225 |  |
| ui-first-input 4x |  | ui/first-input [ca0823c] | 50 | 158 [146, 172] | 245 [218, 294] | 28.3 | 81.9 | n/a | n/a | n/a | n/a | 188 | 0.748 [0.667, 0.806] faster (MDE ±14.5%) |
| ui-first-input 4x |  | ui/first-input [ui-c] | 50 | 149 [141, 154] | 196 [184, 224] | 25.9 | 55.8 | n/a | n/a | n/a | n/a | 177 | 0.708 [0.646, 0.730] faster (MDE ±9.1%) |
| ui-frame-step 1x |  | ui/frame-step [integ] | 640 | 0.900 [0.885, 0.915] | 1.47 [1.34, 1.64] | 3.62 | 6.92 | 37.0 | 2.00 | 2.00 | 0.00 | 0.00 |  |
| ui-frame-step 1x |  | ui/frame-step [ca0823c] | 640 | 1.95 [1.93, 1.96] | 3.06 [2.81, 3.19] | 3.45 | 5.92 | 63.0 | 8.00 | 11.0 | 0.00 | 0.00 | 2.16 [2.06, 2.28] slower (MDE ±7.4%) |
| ui-frame-step 1x |  | ui/frame-step [ui-c] | 640 | 0.495 [0.490, 0.505] | 0.765 [0.725, 0.825] | 3.17 | 4.99 | 6.00 | 1.02 | 1.02 | 0.00 | 0.00 | 0.550 [0.530, 0.576] faster (MDE ±6.2%) |
| ui-frame-step 4x |  | ui/frame-step [integ] | 640 | 4.00 [3.83, 4.04] | 22.3 [11.9, 26.4] | 15.1 | 30.2 | 37.0 | 2.00 | 2.00 | 0.00 | 0.00 |  |
| ui-frame-step 4x |  | ui/frame-step [ca0823c] | 640 | 13.3 [12.7, 14.8] | 51.4 [45.8, 54.3] | 17.1 | 39.0 | 63.0 | 8.00 | 11.0 | 0.156 | 126 | 3.32 [2.91, 6.82] slower (MDE ±83.8%) |
| ui-frame-step 4x |  | ui/frame-step [ui-c] | 640 | 2.20 [2.18, 2.21] | 4.25 [4.00, 4.62] | 13.7 | 24.4 | 6.00 | 1.02 | 1.02 | 0.00 | 0.00 | 0.550 [0.502, 0.599] faster (MDE ±13.4%) |
| ui-hd-frame-step 1x hardware | res=1080 frames=4 layers=1 | ui/hd-frame-step [integ] | 80 | 0.710 [0.680, 0.775] | 1.12 [1.00, 1.36] | 8.91 | 11.1 | 35.0 | 2.00 | 2.00 | 0.00 | 0.00 |  |
| ui-hd-frame-step 1x hardware | res=1080 frames=4 layers=1 | ui/hd-frame-step [ca0823c] | 80 | 1.54 [1.50, 1.59] | 2.35 [1.98, 2.51] | 12.3 | 19.2 | 58.0 | 6.00 | 8.00 | 0.00 | 0.00 | 2.17 [1.79, 2.28] slower (MDE ±19.0%) |
| ui-hd-frame-step 1x hardware | res=1080 frames=4 layers=1 | ui/hd-frame-step [ui-c] | 80 | 0.365 [0.355, 0.375] | 0.500 [0.476, 0.510] | 8.49 | 10.3 | 6.00 | 1.25 | 1.25 | 0.00 | 0.00 | 0.514 [0.410, 0.558] faster (MDE ±24.6%) |
| ui-hd-frame-step 1x hardware | res=2160 frames=4 layers=1 | ui/hd-frame-step [integ] | 80 | 0.690 [0.670, 0.730] | 14.0 [13.7, 14.3] | 25.5 | 27.4 | 35.0 | 2.00 | 2.00 | 0.00 | 0.00 |  |
| ui-hd-frame-step 1x hardware | res=2160 frames=4 layers=1 | ui/hd-frame-step [ca0823c] | 80 | 1.48 [1.46, 1.55] | 47.0 [1.92, 66.9] | 44.4 | 65.7 | 58.0 | 6.00 | 8.00 | 48.8 | 79.0 | 2.14 [2.02, 2.33] slower (MDE ±10.8%) |
| ui-hd-frame-step 1x hardware | res=2160 frames=4 layers=1 | ui/hd-frame-step [ui-c] | 80 | 0.380 [0.350, 0.410] | 1.64 [0.618, 13.4] | 25.2 | 26.5 | 6.00 | 1.25 | 1.25 | 0.00 | 0.00 | 0.551 [0.496, 0.735] faster (MDE ±32.4%) |
| ui-hd-frame-step 4x hardware | res=1080 frames=4 layers=1 | ui/hd-frame-step [integ] | 80 | 24.7 [12.1, 43.4] | 59.2 [52.1, 65.1] | 31.4 | 63.5 | 35.0 | 2.00 | 2.00 | 16.3 | 63.6 |  |
| ui-hd-frame-step 4x hardware | res=1080 frames=4 layers=1 | ui/hd-frame-step [ui-c] | 80 | 2.13 [1.81, 2.80] | 52.9 [42.0, 126] | 29.4 | 62.5 | 6.00 | 1.25 | 1.25 | 10.0 | 158 | 0.0861 [0.0728, 0.170] faster (MDE ±83.5%) |
| ui-hd-frame-step 4x hardware | res=2160 frames=4 layers=1 | ui/hd-frame-step [integ] | 80 | 33.0 [18.6, 144] | 234 [208, 247] | 21.2 | 71.3 | 35.0 | 2.00 | 2.00 | 50.0 | 272 |  |
| ui-hd-frame-step 4x hardware | res=2160 frames=4 layers=1 | ui/hd-frame-step [ui-c] | 80 | 23.2 [3.51, 149] | 225 [217, 232] | 20.1 | 47.8 | 6.00 | 1.25 | 1.25 | 50.0 | 234 | 0.704 [0.208, 2.50] no significant difference (MDE ±490.7%) |
| ui-hd-layer-toggle 1x hardware | res=1080 layers=8 | ui/hd-layer-toggle [integ] | 80 | 0.435 [0.400, 0.465] | 90.1 [14.4, 123] | 9.25 | 36.4 | 35.3 | 1.00 | 1.00 | 35.0 | 152 |  |
| ui-hd-layer-toggle 1x hardware | res=1080 layers=8 | ui/hd-layer-toggle [ca0823c] | 80 | 2.23 [1.68, 2.61] | 162 [3.55, 219] | 155 | 280 | 68.0 | 3.00 | 5.00 | 81.3 | 573 | 5.13 [3.66, 5.93] slower (MDE ±41.1%) |
| ui-hd-layer-toggle 1x hardware | res=1080 layers=8 | ui/hd-layer-toggle [ui-c] | 80 | 0.310 [0.293, 0.350] | 80.3 [1.32, 112] | 8.58 | 35.1 | 5.13 | 1.00 | 1.00 | 32.5 | 151 | 0.713 [0.643, 0.868] faster (MDE ±23.9%) |
| ui-hd-layer-toggle 1x hardware | res=2160 layers=8 | ui/hd-layer-toggle [integ] | 80 | 0.582 [0.555, 0.640] | 438 [264, 666] | 18.4 | 43.9 | 35.3 | 1.00 | 1.00 | 43.8 | 728 |  |
| ui-hd-layer-toggle 1x hardware | res=2160 layers=8 | ui/hd-layer-toggle [ca0823c] | 80 | 2.84 [2.73, 3.13] | 710 [248, 875] | 666 | 1339 | 68.0 | 3.00 | 5.00 | 93.8 | 1385 | 4.87 [4.42, 5.35] slower (MDE ±14.6%) |
| ui-hd-layer-toggle 1x hardware | res=2160 layers=8 | ui/hd-layer-toggle [ui-c] | 80 | 0.470 [0.438, 0.578] | 422 [319, 689] | 20.2 | 43.2 | 5.13 | 1.00 | 1.00 | 43.8 | 743 | 0.807 [0.715, 0.913] faster (MDE ±19.1%) |
| ui-hd-layer-toggle 4x hardware | res=1080 layers=8 | ui/hd-layer-toggle [integ] | 80 | 24.3 [5.65, 96.2] | 767 [541, 884] | 28.4 | 110 | 35.3 | 1.00 | 1.00 | 57.5 | 917 |  |
| ui-hd-layer-toggle 4x hardware | res=1080 layers=8 | ui/hd-layer-toggle [ui-c] | 80 | 20.2 [2.31, 66.9] | 701 [568, 877] | 31.8 | 100 | 5.13 | 1.00 | 1.00 | 55.0 | 874 | 0.833 [0.523, 1.05] no significant difference (MDE ±64.1%) |
| ui-hd-layer-toggle 4x hardware | res=2160 layers=8 | ui/hd-layer-toggle [integ] | 80 | 67.1 [30.6, 729] | 3026 [2593, 3451] | 24.1 | 242 | 35.3 | 1.00 | 1.00 | 104 | 3606 |  |
| ui-hd-layer-toggle 4x hardware | res=2160 layers=8 | ui/hd-layer-toggle [ui-c] | 80 | 58.2 [17.3, 456] | 2665 [2093, 3238] | 25.9 | 247 | 5.13 | 1.00 | 1.00 | 98.8 | 3370 | 0.866 [0.542, 1.23] no significant difference (MDE ±79.2%) |
| ui-hd-pan 1x hardware | res=1080 layers=8 | ui/hd-pan [integ] | 1200 | 0.0750 [0.0750, 0.0750] | 0.0950 [0.0950, 0.105] | 0.430 | 1.09 | 1.51 | 0.00833 | 0.517 | 0.00 | 0.00 |  |
| ui-hd-pan 1x hardware | res=1080 layers=8 | ui/hd-pan [ca0823c] | 1200 | 0.0600 [0.0600, 0.0600] | 0.0900 [0.0850, 0.100] | 0.505 | 0.983 | 1.52 | 0.00833 | 0.517 | 0.00 | 0.00 | 0.800 [0.800, 0.867] faster (MDE ±5.9%) |
| ui-hd-pan 1x hardware | res=1080 layers=8 | ui/hd-pan [ui-c] | 1200 | 0.0750 [0.0750, 0.0750] | 0.140 [0.130, 0.155] | 0.620 | 1.31 | 1.50 | 0.00 | 0.500 | 0.00 | 0.00 | 1.00 [0.933, 1.07] no significant difference (MDE ±10.0%) |
| ui-hd-pan 1x hardware | res=2160 layers=8 | ui/hd-pan [integ] | 1200 | 0.0750 [0.0750, 0.0750] | 0.125 [0.115, 0.140] | 0.647 | 1.46 | 1.51 | 0.00833 | 0.517 | 0.00 | 0.00 |  |
| ui-hd-pan 1x hardware | res=2160 layers=8 | ui/hd-pan [ca0823c] | 1200 | 0.0650 [0.0650, 0.0650] | 0.0950 [0.0900, 0.100] | 0.532 | 1.37 | 1.52 | 0.00833 | 0.517 | 0.00 | 0.00 | 0.867 [0.800, 0.867] faster (MDE ±5.9%) |
| ui-hd-pan 1x hardware | res=2160 layers=8 | ui/hd-pan [ui-c] | 1200 | 0.0750 [0.0750, 0.0750] | 0.105 [0.100, 0.115] | 0.737 | 1.42 | 1.50 | 0.00 | 0.500 | 0.00 | 0.00 | 1.00 [0.938, 1.07] no significant difference (MDE ±9.7%) |
| ui-hd-pan 4x hardware | res=1080 layers=8 | ui/hd-pan [integ] | 1200 | 0.205 [0.205, 0.210] | 0.395 [0.390, 0.400] | 1.38 | 4.20 | 1.51 | 0.00833 | 0.517 | 0.00 | 0.00 |  |
| ui-hd-pan 4x hardware | res=1080 layers=8 | ui/hd-pan [ui-c] | 1200 | 0.205 [0.205, 0.205] | 0.395 [0.390, 0.400] | 1.51 | 4.08 | 1.50 | 0.00 | 0.500 | 0.00 | 0.00 | 1.00 [0.953, 1.05] no significant difference (MDE ±7.0%) |
| ui-hd-pan 4x hardware | res=2160 layers=8 | ui/hd-pan [integ] | 1200 | 0.250 [0.240, 0.370] | 0.635 [0.605, 0.727] | 2.28 | 8.38 | 1.51 | 0.00833 | 0.517 | 0.00 | 0.00 |  |
| ui-hd-pan 4x hardware | res=2160 layers=8 | ui/hd-pan [ui-c] | 1200 | 0.235 [0.235, 0.250] | 0.600 [0.585, 0.615] | 2.44 | 8.59 | 1.50 | 0.00 | 0.500 | 0.00 | 0.00 | 0.940 [0.597, 1.55] no significant difference (MDE ±97.8%) |
| ui-hd-stroke 1x hardware | res=1080 layers=1 | ui/hd-stroke [integ] | 1200 | 0.145 [0.145, 0.150] | 0.260 [0.250, 0.280] | 0.467 | 0.903 | 0.267 | 0.0208 | 0.165 | 0.00 | 0.00 |  |
| ui-hd-stroke 1x hardware | res=1080 layers=1 | ui/hd-stroke [ca0823c] | 1200 | 0.125 [0.125, 0.130] | 0.245 [0.235, 0.255] | 0.723 | 1.73 | 0.817 | 0.0625 | 0.244 | 0.00 | 0.00 | 0.862 [0.833, 0.929] no significant difference (MDE ±8.0%) |
| ui-hd-stroke 1x hardware | res=1080 layers=1 | ui/hd-stroke [ui-c] | 1200 | 0.145 [0.145, 0.150] | 0.270 [0.255, 0.295] | 0.470 | 0.923 | 0.00833 | 0.00417 | 0.154 | 0.00 | 0.00 | 1.00 [0.966, 1.04] no significant difference (MDE ±5.1%) |
| ui-hd-stroke 1x hardware | res=1080 layers=8 | ui/hd-stroke [integ] | 1200 | 0.145 [0.145, 0.150] | 0.255 [0.240, 0.270] | 0.495 | 0.991 | 0.258 | 0.0167 | 0.120 | 0.00 | 0.00 |  |
| ui-hd-stroke 1x hardware | res=1080 layers=8 | ui/hd-stroke [ca0823c] | 1200 | 0.125 [0.125, 0.130] | 0.250 [0.230, 0.265] | 0.843 | 2.03 | 0.808 | 0.0583 | 0.194 | 0.00 | 0.00 | 0.862 [0.833, 0.897] no significant difference (MDE ±5.4%) |
| ui-hd-stroke 1x hardware | res=1080 layers=8 | ui/hd-stroke [ui-c] | 1200 | 0.145 [0.145, 0.145] | 0.265 [0.245, 0.285] | 0.505 | 0.940 | 0.00833 | 0.00 | 0.108 | 0.00 | 0.00 | 1.00 [0.933, 1.04] no significant difference (MDE ±7.7%) |
| ui-hd-stroke 1x hardware | res=2160 layers=1 | ui/hd-stroke [integ] | 1200 | 0.160 [0.160, 0.165] | 0.290 [0.275, 0.305] | 0.520 | 1.15 | 0.267 | 0.0208 | 0.165 | 0.00 | 0.00 |  |
| ui-hd-stroke 1x hardware | res=2160 layers=1 | ui/hd-stroke [ca0823c] | 1200 | 0.135 [0.135, 0.135] | 0.245 [0.225, 0.255] | 0.983 | 2.56 | 0.817 | 0.0625 | 0.239 | 0.00 | 0.00 | 0.844 [0.794, 0.900] no significant difference (MDE ±9.4%) |
| ui-hd-stroke 1x hardware | res=2160 layers=1 | ui/hd-stroke [ui-c] | 1200 | 0.155 [0.155, 0.158] | 0.265 [0.250, 0.270] | 0.485 | 1.02 | 0.00833 | 0.00417 | 0.157 | 0.00 | 0.00 | 0.969 [0.938, 1.00] no significant difference (MDE ±4.7%) |
| ui-hd-stroke 1x hardware | res=2160 layers=8 | ui/hd-stroke [integ] | 1200 | 0.190 [0.185, 0.190] | 0.360 [0.350, 0.390] | 0.705 | 1.87 | 0.258 | 0.0167 | 0.140 | 0.00 | 0.00 |  |
| ui-hd-stroke 1x hardware | res=2160 layers=8 | ui/hd-stroke [ca0823c] | 1200 | 0.160 [0.160, 0.165] | 0.330 [0.315, 0.350] | 1.44 | 3.50 | 0.808 | 0.0583 | 0.224 | 0.00 | 0.00 | 0.842 [0.825, 0.889] no significant difference (MDE ±5.5%) |
| ui-hd-stroke 1x hardware | res=2160 layers=8 | ui/hd-stroke [ui-c] | 1200 | 0.185 [0.185, 0.190] | 0.345 [0.335, 0.360] | 0.700 | 1.53 | 0.00833 | 0.00 | 0.126 | 0.00 | 0.00 | 0.974 [0.951, 1.00] no significant difference (MDE ±3.6%) |
| ui-hd-stroke 4x hardware | res=1080 layers=1 | ui/hd-stroke [integ] | 1200 | 0.605 [0.600, 0.610] | 1.67 [1.44, 2.05] | 1.68 | 5.39 | 0.267 | 0.0208 | 0.159 | 0.167 | 96.1 |  |
| ui-hd-stroke 4x hardware | res=1080 layers=1 | ui/hd-stroke [ui-c] | 1200 | 0.625 [0.623, 0.630] | 1.43 [1.24, 1.53] | 2.04 | 4.32 | 0.00833 | 0.00417 | 0.142 | 0.00 | 0.00 | 1.03 [1.02, 1.24] no significant difference (MDE ±15.1%) |
| ui-hd-stroke 4x hardware | res=1080 layers=8 | ui/hd-stroke [integ] | 1200 | 0.640 [0.635, 0.670] | 3.60 [3.00, 4.28] | 2.13 | 9.89 | 0.258 | 0.0167 | 0.119 | 1.00 | 62.1 |  |
| ui-hd-stroke 4x hardware | res=1080 layers=8 | ui/hd-stroke [ui-c] | 1200 | 0.635 [0.625, 0.650] | 3.38 [2.62, 3.89] | 2.14 | 10.1 | 0.00833 | 0.00 | 0.103 | 0.333 | 64.2 | 0.992 [0.671, 1.19] no significant difference (MDE ±51.0%) |
| ui-hd-stroke 4x hardware | res=2160 layers=1 | ui/hd-stroke [integ] | 1200 | 0.745 [0.680, 0.795] | 4.04 [3.64, 4.45] | 2.09 | 10.4 | 0.267 | 0.0208 | 0.165 | 1.08 | 94.1 |  |
| ui-hd-stroke 4x hardware | res=2160 layers=1 | ui/hd-stroke [ui-c] | 1200 | 0.707 [0.650, 0.800] | 3.91 [3.33, 4.23] | 2.14 | 10.3 | 0.00833 | 0.00417 | 0.164 | 0.750 | 95.3 | 0.950 [0.794, 1.24] no significant difference (MDE ±37.7%) |
| ui-hd-stroke 4x hardware | res=2160 layers=8 | ui/hd-stroke [integ] | 1200 | 0.760 [0.645, 0.780] | 1.26 [1.22, 1.42] | 2.26 | 4.87 | 0.258 | 0.0167 | 0.123 | 0.667 | 76.5 |  |
| ui-hd-stroke 4x hardware | res=2160 layers=8 | ui/hd-stroke [ui-c] | 1200 | 0.765 [0.640, 0.785] | 1.42 [1.24, 1.51] | 2.21 | 5.27 | 0.00833 | 0.00 | 0.117 | 0.500 | 233 | 1.01 [0.769, 1.26] no significant difference (MDE ±42.5%) |
| ui-hd-zoom 1x hardware | res=1080 layers=8 | ui/hd-zoom [integ] | 80 | 0.168 [0.150, 0.218] | 0.340 [0.321, 1.87] | 2.13 | 6.64 | 9.25 | 1.00 | 2.00 | 0.00 | 0.00 |  |
| ui-hd-zoom 1x hardware | res=1080 layers=8 | ui/hd-zoom [ca0823c] | 80 | 0.185 [0.155, 0.217] | 0.533 [0.315, 2.55] | 2.39 | 6.60 | 9.25 | 1.00 | 2.00 | 0.00 | 0.00 | 1.10 [0.484, 1.41] no significant difference (MDE ±114.4%) |
| ui-hd-zoom 1x hardware | res=1080 layers=8 | ui/hd-zoom [ui-c] | 80 | 0.208 [0.175, 0.240] | 0.603 [0.335, 2.31] | 2.31 | 7.68 | 8.25 | 1.00 | 2.00 | 0.00 | 0.00 | 1.24 [0.946, 1.53] no significant difference (MDE ±41.0%) |
| ui-hd-zoom 1x hardware | res=2160 layers=8 | ui/hd-zoom [integ] | 80 | 0.150 [0.135, 0.170] | 17.9 [0.437, 21.3] | 2.50 | 26.0 | 9.25 | 1.00 | 2.00 | 0.00 | 0.00 |  |
| ui-hd-zoom 1x hardware | res=2160 layers=8 | ui/hd-zoom [ca0823c] | 80 | 0.100 [0.0950, 0.105] | 0.193 [0.150, 2.13] | 1.89 | 2.61 | 9.25 | 1.00 | 2.00 | 0.00 | 0.00 | 0.667 [0.500, 0.839] no significant difference (MDE ±44.8%) |
| ui-hd-zoom 1x hardware | res=2160 layers=8 | ui/hd-zoom [ui-c] | 80 | 0.137 [0.122, 0.160] | 17.7 [1.08, 18.7] | 2.12 | 22.5 | 8.25 | 1.00 | 2.00 | 1.25 | 5378 | 0.917 [0.731, 1.27] no significant difference (MDE ±48.2%) |
| ui-hd-zoom 4x hardware | res=1080 layers=8 | ui/hd-zoom [integ] | 80 | 0.820 [0.785, 1.07] | 6.11 [1.89, 9.85] | 8.94 | 22.9 | 9.25 | 1.00 | 2.00 | 1.25 | 57.9 |  |
| ui-hd-zoom 4x hardware | res=1080 layers=8 | ui/hd-zoom [ui-c] | 80 | 1.00 [0.808, 1.19] | 9.39 [1.83, 13.9] | 9.54 | 18.1 | 8.25 | 1.00 | 2.00 | 0.00 | 0.00 | 1.23 [0.935, 1.29] no significant difference (MDE ±25.5%) |
| ui-hd-zoom 4x hardware | res=2160 layers=8 | ui/hd-zoom [integ] | 80 | 0.628 [0.595, 0.795] | 100 [1.60, 160] | 9.06 | 20.3 | 9.25 | 1.00 | 2.00 | 18.8 | 192 |  |
| ui-hd-zoom 4x hardware | res=2160 layers=8 | ui/hd-zoom [ui-c] | 80 | 0.612 [0.598, 0.785] | 97.5 [1.23, 139] | 8.45 | 19.6 | 8.25 | 1.00 | 2.00 | 17.5 | 173 | 0.976 [0.746, 1.26] no significant difference (MDE ±45.4%) |
| ui-host-status 1x |  | ui/host-status [integ] | 800 | 0.813 [0.775, 0.860] | 2.64 [1.86, 2.72] | 1.77 | 3.56 | 12.0 | 1.00 | 4.00 | 0.00 | 0.00 |  |
| ui-host-status 1x |  | ui/host-status [ca0823c] | 800 | 0.735 [0.720, 0.750] | 1.31 [1.22, 1.37] | 1.54 | 2.96 | 12.0 | 1.00 | 4.00 | 0.00 | 0.00 | 0.905 [0.749, 1.03] no significant difference (MDE ±25.4%) |
| ui-host-status 1x |  | ui/host-status [ui-c] | 800 | 0.672 [0.660, 0.690] | 1.19 [1.12, 1.26] | 1.50 | 3.16 | 6.00 | 1.00 | 4.00 | 0.00 | 0.00 | 0.828 [0.680, 0.959] faster (MDE ±27.8%) |
| ui-host-status 4x |  | ui/host-status [integ] | 800 | 3.75 [3.64, 3.83] | 7.45 [6.90, 8.96] | 6.85 | 13.3 | 12.0 | 1.00 | 4.00 | 0.125 | 54.3 |  |
| ui-host-status 4x |  | ui/host-status [ca0823c] | 800 | 3.46 [3.44, 3.61] | 6.27 [5.85, 6.88] | 6.28 | 11.5 | 12.0 | 1.00 | 4.00 | 0.00 | 0.00 | 0.925 [0.886, 1.00] no significant difference (MDE ±9.2%) |
| ui-host-status 4x |  | ui/host-status [ui-c] | 800 | 3.23 [3.21, 3.26] | 5.66 [5.27, 6.29] | 6.41 | 12.2 | 6.00 | 1.00 | 4.00 | 0.00 | 0.00 | 0.862 [0.811, 0.930] faster (MDE ±10.2%) |
| ui-layer-select 1x |  | ui/layer-select [integ] | 640 | 0.375 [0.365, 0.390] | 1.12 [1.09, 1.15] | 3.29 | 8.53 | 35.0 | 1.00 | 1.00 | 0.00 | 0.00 |  |
| ui-layer-select 1x |  | ui/layer-select [ca0823c] | 640 | 2.03 [1.95, 2.11] | 5.20 [4.68, 6.06] | 3.28 | 7.14 | 60.0 | 3.00 | 5.00 | 0.00 | 0.00 | 5.41 [4.38, 6.69] slower (MDE ±35.4%) |
| ui-layer-select 1x |  | ui/layer-select [ui-c] | 640 | 0.270 [0.260, 0.280] | 0.770 [0.740, 0.795] | 2.81 | 6.81 | 4.00 | 0.00 | 1.00 | 0.00 | 0.00 | 0.720 [0.613, 0.836] faster (MDE ±24.7%) |
| ui-layer-select 4x |  | ui/layer-select [integ] | 640 | 1.63 [1.62, 1.64] | 5.42 [3.57, 9.43] | 13.7 | 32.4 | 35.0 | 1.00 | 1.00 | 0.938 | 109 |  |
| ui-layer-select 4x |  | ui/layer-select [ca0823c] | 640 | 9.90 [9.77, 10.1] | 32.8 [30.8, 40.8] | 14.1 | 30.1 | 60.0 | 3.00 | 5.00 | 1.25 | 106 | 6.09 [5.33, 6.69] slower (MDE ±17.6%) |
| ui-layer-select 4x |  | ui/layer-select [ui-c] | 640 | 1.22 [1.21, 1.23] | 3.03 [2.27, 4.58] | 11.2 | 25.9 | 4.00 | 0.00 | 1.00 | 0.469 | 163 | 0.751 [0.675, 0.770] faster (MDE ±9.8%) |
| ui-layer-visibility 1x |  | ui/layer-visibility [integ] | 640 | 0.697 [0.678, 0.720] | 1.14 [1.06, 1.23] | 5.71 | 8.21 | 35.1 | 1.00 | 1.00 | 0.00 | 0.00 |  |
| ui-layer-visibility 1x |  | ui/layer-visibility [ca0823c] | 640 | 2.70 [2.56, 2.77] | 4.20 [4.07, 4.44] | 4.57 | 6.79 | 92.0 | 3.00 | 5.00 | 0.00 | 0.00 | 3.87 [3.24, 4.33] slower (MDE ±23.0%) |
| ui-layer-visibility 1x |  | ui/layer-visibility [ui-c] | 640 | 0.520 [0.500, 0.545] | 0.915 [0.845, 0.970] | 5.08 | 7.13 | 5.03 | 1.00 | 1.00 | 0.00 | 0.00 | 0.746 [0.638, 0.835] faster (MDE ±21.1%) |
| ui-layer-visibility 4x |  | ui/layer-visibility [integ] | 640 | 3.06 [3.02, 3.21] | 26.7 [18.2, 32.0] | 22.8 | 44.4 | 35.1 | 1.00 | 1.00 | 0.938 | 73.9 |  |
| ui-layer-visibility 4x |  | ui/layer-visibility [ca0823c] | 640 | 31.5 [30.3, 32.7] | 61.1 [56.3, 64.3] | 24.7 | 49.8 | 92.0 | 3.00 | 5.00 | 0.781 | 87.5 | 10.3 [8.70, 11.5] slower (MDE ±22.2%) |
| ui-layer-visibility 4x |  | ui/layer-visibility [ui-c] | 640 | 2.19 [2.04, 2.21] | 5.78 [4.68, 22.6] | 19.2 | 41.5 | 5.03 | 1.00 | 1.00 | 0.156 | 63.0 | 0.715 [0.601, 0.791] faster (MDE ±21.7%) |
| ui-pencil-stroke 1x |  | ui/pencil-stroke [integ] | 3600 | 0.165 [0.160, 0.165] | 0.340 [0.325, 0.360] | 2.91 | 5.17 | 0.00 | 0.0917 | 0.386 | 0.00 | 0.00 |  |
| ui-pencil-stroke 1x |  | ui/pencil-stroke [ca0823c] | 3600 | 0.150 [0.150, 0.150] | 0.315 [0.305, 0.325] | 3.01 | 5.26 | 1.00 | 0.0911 | 0.366 | 0.00 | 0.00 | 0.909 [0.882, 0.941] faster (MDE ±4.7%) |
| ui-pencil-stroke 1x |  | ui/pencil-stroke [ui-c] | 3600 | 0.165 [0.165, 0.165] | 0.340 [0.330, 0.350] | 3.00 | 4.92 | 0.00 | 0.0744 | 0.349 | 0.00 | 0.00 | 1.00 [1.00, 1.03] no significant difference (MDE ±2.3%) |
| ui-pencil-stroke 4x |  | ui/pencil-stroke [integ] | 3600 | 0.810 [0.805, 0.820] | 16.3 [15.7, 17.1] | 12.1 | 25.9 | 0.00 | 0.0869 | 0.435 | 1.42 | 88.5 |  |
| ui-pencil-stroke 4x |  | ui/pencil-stroke [ca0823c] | 3600 | 0.690 [0.645, 0.785] | 18.4 [17.5, 19.4] | 12.8 | 29.0 | 1.00 | 0.0878 | 0.405 | 0.139 | 71.1 | 0.852 [0.755, 1.13] no significant difference (MDE ±33.3%) |
| ui-pencil-stroke 4x |  | ui/pencil-stroke [ui-c] | 3600 | 0.800 [0.795, 0.810] | 13.1 [12.1, 14.6] | 11.1 | 22.1 | 0.00 | 0.0733 | 0.387 | 0.194 | 60.2 | 0.988 [0.927, 1.24] no significant difference (MDE ±23.2%) |
| ui-same-color 1x | same=1 | ui/color-change [integ] | 800 | 0.290 [0.280, 0.300] | 0.715 [0.577, 0.745] | 2.25 | 4.42 | 2.00 | 2.00 | 2.09 | 0.00 | 0.00 |  |
| ui-same-color 1x | same=1 | ui/color-change [ca0823c] | 800 | 2.48 [2.29, 2.58] | 6.96 [6.79, 7.11] | 3.61 | 8.80 | 58.0 | 4.00 | 6.01 | 0.125 | 61.3 | 8.54 [7.32, 9.70] slower (MDE ±22.3%) |
| ui-same-color 1x | same=1 | ui/color-change [ui-c] | 800 | 0.290 [0.275, 0.305] | 0.720 [0.650, 0.795] | 2.12 | 4.46 | 2.00 | 2.00 | 2.02 | 0.00 | 0.00 | 1.00 [0.874, 1.18] no significant difference (MDE ±23.9%) |
| ui-same-color 4x | same=1 | ui/color-change [integ] | 800 | 1.03 [1.02, 1.17] | 5.83 [3.81, 8.60] | 9.04 | 25.4 | 2.00 | 2.00 | 2.06 | 1.13 | 115 |  |
| ui-same-color 4x | same=1 | ui/color-change [ca0823c] | 800 | 10.3 [10.1, 10.9] | 51.6 [47.3, 55.5] | 14.7 | 44.0 | 58.0 | 4.00 | 6.12 | 1.38 | 81.4 | 10.0 [8.75, 14.9] slower (MDE ±46.0%) |
| ui-same-color 4x | same=1 | ui/color-change [ui-c] | 800 | 1.02 [1.01, 1.04] | 4.09 [3.30, 5.66] | 8.29 | 23.3 | 2.00 | 2.00 | 2.01 | 1.00 | 130 | 0.995 [0.876, 1.01] no significant difference (MDE ±10.9%) |
| ui-tool-switch 1x |  | ui/tool-switch [integ] | 800 | 3.74 [3.63, 3.88] | 7.95 [7.29, 10.4] | 6.53 | 11.7 | 111 | 5.55 | 11.2 | 0.125 | 58.2 |  |
| ui-tool-switch 1x |  | ui/tool-switch [ca0823c] | 800 | 2.18 [2.12, 2.27] | 3.69 [3.50, 3.84] | 5.01 | 8.32 | 96.0 | 5.55 | 9.30 | 0.125 | 68.9 | 0.584 [0.541, 0.626] faster (MDE ±11.0%) |
| ui-tool-switch 1x |  | ui/tool-switch [ui-c] | 800 | 1.98 [1.94, 2.05] | 3.36 [3.21, 3.61] | 4.31 | 7.45 | 60.1 | 4.70 | 8.45 | 0.125 | 59.5 | 0.530 [0.487, 0.571] faster (MDE ±12.2%) |
| ui-tool-switch 4x |  | ui/tool-switch [integ] | 800 | 39.9 [38.6, 41.7] | 79.3 [73.8, 87.8] | 61.7 | 133 | 111 | 5.55 | 13.0 | 21.0 | 204 |  |
| ui-tool-switch 4x |  | ui/tool-switch [ca0823c] | 800 | 22.5 [21.9, 23.0] | 49.9 [45.6, 56.5] | 26.8 | 78.1 | 96.2 | 5.55 | 10.1 | 3.25 | 143 | 0.564 [0.523, 0.635] faster (MDE ±14.9%) |
| ui-tool-switch 4x |  | ui/tool-switch [ui-c] | 800 | 20.4 [19.9, 20.8] | 37.6 [36.0, 45.2] | 19.7 | 58.5 | 60.1 | 4.70 | 9.06 | 1.50 | 155 | 0.510 [0.490, 0.554] faster (MDE ±9.0%) |

## Drags: pointer down, up and moves that wrote to the DOM

| Scenario | Variant | Down script ms | Up script ms | Down DOM writes | Up DOM writes | Move mean ms | Moves with DOM writes | Their median ms | Other moves median ms |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| ui-pencil-stroke 1x | ui/pencil-stroke [integ] | 0.695 | 9.45 | 32.0 | 65.0 | 0.195 | 0 of 3600 | n/a | 0.165 |
| ui-pencil-stroke 1x | ui/pencil-stroke [ca0823c] | 0.873 | 5.68 | 38.0 | 58.0 | 0.179 | 1 of 3600 | 8.99 | 0.150 |
| ui-pencil-stroke 1x | ui/pencil-stroke [ui-c] | 0.510 | 5.40 | 1.00 | 26.0 | 0.193 | 0 of 3600 | n/a | 0.165 |
| ui-pencil-stroke 4x | ui/pencil-stroke [integ] | 5.08 | 81.0 | 32.0 | 65.0 | 2.83 | 0 of 3600 | n/a | 0.810 |
| ui-pencil-stroke 4x | ui/pencil-stroke [ca0823c] | 3.52 | 50.2 | 38.0 | 58.0 | 3.25 | 701 of 3600 | 12.5 | 0.600 |
| ui-pencil-stroke 4x | ui/pencil-stroke [ui-c] | 3.38 | 52.1 | 1.00 | 26.0 | 2.19 | 0 of 3600 | n/a | 0.800 |

## Mount to first input

| Scenario | Variant | Total median ms | Ready ms | First input script ms | First frame work ms | Cold first mount total ms |
|---|---|---:|---:|---:|---:|---:|
| ui-first-input 1x | ui/first-input [integ] | 43.4 | 17.1 | 12.7 | 12.2 | 81.1 |
| ui-first-input 1x | ui/first-input [ca0823c] | 20.9 | 11.7 | 3.26 | 5.29 | 66.6 |
| ui-first-input 1x | ui/first-input [ui-c] | 25.6 | 12.9 | 7.94 | 5.13 | 69.2 |
| ui-first-input 4x | ui/first-input [integ] | 211 | 94.8 | 71.1 | 40.8 | 414 |
| ui-first-input 4x | ui/first-input [ca0823c] | 158 | 74.9 | 49.6 | 28.3 | 344 |
| ui-first-input 4x | ui/first-input [ui-c] | 149 | 76.8 | 44.1 | 25.9 | 351 |

## Frame pacing (rAF-paced drags)

Intervals are rAF-to-rAF (headless: virtual 60 Hz begin-frame source). Work = main-thread time from the frame's first rAF callback to a task after the frame.

| Scenario | Params | Variant | Moves | Interval p50 | Interval p95 | Intervals > 25 ms | Work p50 | Work p95 | Move dispatch median | p95 |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| ui-hd-pan 1x hardware | res=1080 layers=8 | ui/hd-pan [integ] | 1200 | 16.6 | 18.0 | 0.0% | 0.430 | 1.09 | 0.0750 | 0.0950 |
| ui-hd-pan 1x hardware | res=1080 layers=8 | ui/hd-pan [ca0823c] | 1200 | 16.6 | 17.9 | 0.0% | 0.505 | 0.983 | 0.0600 | 0.0900 |
| ui-hd-pan 1x hardware | res=1080 layers=8 | ui/hd-pan [ui-c] | 1200 | 16.6 | 18.0 | 0.0% | 0.620 | 1.31 | 0.0750 | 0.140 |
| ui-hd-pan 1x hardware | res=2160 layers=8 | ui/hd-pan [integ] | 1200 | 16.6 | 18.0 | 0.0% | 0.647 | 1.46 | 0.0750 | 0.125 |
| ui-hd-pan 1x hardware | res=2160 layers=8 | ui/hd-pan [ca0823c] | 1200 | 16.6 | 18.0 | 0.0% | 0.532 | 1.37 | 0.0650 | 0.0950 |
| ui-hd-pan 1x hardware | res=2160 layers=8 | ui/hd-pan [ui-c] | 1200 | 16.6 | 17.9 | 0.0% | 0.737 | 1.42 | 0.0750 | 0.105 |
| ui-hd-pan 4x hardware | res=1080 layers=8 | ui/hd-pan [integ] | 1200 | 16.6 | 18.0 | 0.0% | 1.38 | 4.20 | 0.205 | 0.395 |
| ui-hd-pan 4x hardware | res=1080 layers=8 | ui/hd-pan [ui-c] | 1200 | 16.6 | 18.0 | 0.0% | 1.51 | 4.08 | 0.205 | 0.395 |
| ui-hd-pan 4x hardware | res=2160 layers=8 | ui/hd-pan [integ] | 1200 | 16.6 | 17.9 | 0.0% | 2.28 | 8.38 | 0.250 | 0.635 |
| ui-hd-pan 4x hardware | res=2160 layers=8 | ui/hd-pan [ui-c] | 1200 | 16.6 | 17.9 | 0.0% | 2.44 | 8.59 | 0.235 | 0.600 |
| ui-hd-stroke 1x hardware | res=1080 layers=1 | ui/hd-stroke [integ] | 1200 | 16.6 | 17.9 | 0.0% | 0.467 | 0.903 | 0.145 | 0.260 |
| ui-hd-stroke 1x hardware | res=1080 layers=1 | ui/hd-stroke [ca0823c] | 1200 | 16.6 | 17.8 | 0.0% | 0.723 | 1.73 | 0.125 | 0.245 |
| ui-hd-stroke 1x hardware | res=1080 layers=1 | ui/hd-stroke [ui-c] | 1200 | 16.6 | 18.0 | 0.0% | 0.470 | 0.923 | 0.145 | 0.270 |
| ui-hd-stroke 1x hardware | res=1080 layers=8 | ui/hd-stroke [integ] | 1200 | 16.6 | 17.8 | 0.0% | 0.495 | 0.991 | 0.145 | 0.255 |
| ui-hd-stroke 1x hardware | res=1080 layers=8 | ui/hd-stroke [ca0823c] | 1200 | 16.6 | 18.0 | 0.0% | 0.843 | 2.03 | 0.125 | 0.250 |
| ui-hd-stroke 1x hardware | res=1080 layers=8 | ui/hd-stroke [ui-c] | 1200 | 16.6 | 17.9 | 0.0% | 0.505 | 0.940 | 0.145 | 0.265 |
| ui-hd-stroke 1x hardware | res=2160 layers=1 | ui/hd-stroke [integ] | 1200 | 16.6 | 18.0 | 0.0% | 0.520 | 1.15 | 0.160 | 0.290 |
| ui-hd-stroke 1x hardware | res=2160 layers=1 | ui/hd-stroke [ca0823c] | 1200 | 16.6 | 18.0 | 0.0% | 0.983 | 2.56 | 0.135 | 0.245 |
| ui-hd-stroke 1x hardware | res=2160 layers=1 | ui/hd-stroke [ui-c] | 1200 | 16.6 | 17.9 | 0.0% | 0.485 | 1.02 | 0.155 | 0.265 |
| ui-hd-stroke 1x hardware | res=2160 layers=8 | ui/hd-stroke [integ] | 1200 | 16.6 | 17.9 | 0.1% | 0.705 | 1.87 | 0.190 | 0.360 |
| ui-hd-stroke 1x hardware | res=2160 layers=8 | ui/hd-stroke [ca0823c] | 1200 | 16.6 | 17.8 | 0.0% | 1.44 | 3.50 | 0.160 | 0.330 |
| ui-hd-stroke 1x hardware | res=2160 layers=8 | ui/hd-stroke [ui-c] | 1200 | 16.6 | 18.0 | 0.2% | 0.700 | 1.53 | 0.185 | 0.345 |
| ui-hd-stroke 4x hardware | res=1080 layers=1 | ui/hd-stroke [integ] | 1200 | 16.7 | 19.3 | 2.3% | 1.68 | 5.39 | 0.605 | 1.67 |
| ui-hd-stroke 4x hardware | res=1080 layers=1 | ui/hd-stroke [ui-c] | 1200 | 16.6 | 18.1 | 0.0% | 2.04 | 4.32 | 0.625 | 1.43 |
| ui-hd-stroke 4x hardware | res=1080 layers=8 | ui/hd-stroke [integ] | 1200 | 16.6 | 20.4 | 1.3% | 2.13 | 9.89 | 0.640 | 3.60 |
| ui-hd-stroke 4x hardware | res=1080 layers=8 | ui/hd-stroke [ui-c] | 1200 | 16.7 | 21.6 | 2.6% | 2.14 | 10.1 | 0.635 | 3.38 |
| ui-hd-stroke 4x hardware | res=2160 layers=1 | ui/hd-stroke [integ] | 1200 | 16.6 | 19.5 | 0.3% | 2.09 | 10.4 | 0.745 | 4.04 |
| ui-hd-stroke 4x hardware | res=2160 layers=1 | ui/hd-stroke [ui-c] | 1200 | 16.7 | 19.8 | 0.4% | 2.14 | 10.3 | 0.707 | 3.91 |
| ui-hd-stroke 4x hardware | res=2160 layers=8 | ui/hd-stroke [integ] | 1200 | 16.6 | 17.9 | 0.1% | 2.26 | 4.87 | 0.760 | 1.26 |
| ui-hd-stroke 4x hardware | res=2160 layers=8 | ui/hd-stroke [ui-c] | 1200 | 16.6 | 17.9 | 0.3% | 2.21 | 5.27 | 0.765 | 1.42 |

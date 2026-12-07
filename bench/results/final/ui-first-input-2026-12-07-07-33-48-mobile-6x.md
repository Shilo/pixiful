# Browser bench: ui-first-input

B7 mount to first pencil input with the chunk cached (cold mount in metrics.coldMs)

- Date: 2026-12-07T07:33:48.976Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 6x, network none, viewport 390x844 @ dpr 3, touch screen
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 6 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 5 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## pointer="touch"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/first-input?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 30 | 184.2 [174.9, 201.5] | 270.7 [217.1, 356.0] | 6.7% |  |  |  |  |  |  |
| ui/first-input?lib=/bench/browser/builds/final/index.js | 1 | 30 | 171.2 [164.4, 180.9] | 209.4 [194.2, 265.7] | 3.3% | 0.930 [0.805, 0.995] | 0.774 [0.586, 0.970] | 0.0927 | 5/6 | +/-16.4% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/first-input?lib=/bench/browser/builds/ca0823c/index.js | 467.4 | 317.0 | 553.0 | 109.9 | 526.9 | 157.0 | 4.28 | 2109.0 | 6.00 | 973.3 |
| ui/first-input?lib=/bench/browser/builds/final/index.js | 506.4 | 266.0 | 436.0 | 85.23 | 355.6 | 230.9 | 4.06 | 699.0 | 5.00 | 645.2 |

Renderer used: ui/first-input?lib=/bench/browser/builds/ca0823c/index.js: unset; ui/first-input?lib=/bench/browser/builds/final/index.js: webgl2.

Machine load: calibration loop median 1.60 ms (min 1.59, max 1.60); host CPU busy median 18.5% (max 29.1%, includes the browser under test).

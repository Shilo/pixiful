# Browser bench: ui-first-input

B7 mount to first pencil input with the chunk cached (cold mount in metrics.coldMs)

- Date: 2026-12-07T07:10:30.645Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 4x, network none, viewport 390x844 @ dpr 3, touch screen
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 6 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 5 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## pointer="touch"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/first-input?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 30 | 116.6 [109.0, 127.1] | 199.0 [154.1, 246.3] | 13.3% |  |  |  |  |  |  |
| ui/first-input?lib=/bench/browser/builds/final/index.js | 1 | 30 | 91.66 [82.23, 106.1] | 265.9 [144.6, 382.3] | 16.7% | 0.786 [0.668, 0.982] | 1.34 [0.703, 1.63] | 0.173 | 4/6 | +/-31.7% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/first-input?lib=/bench/browser/builds/ca0823c/index.js | 329.9 | 317.0 | 552.0 | 61.80 | 303.0 | 87.95 | 4.28 | 2010.0 | 6.00 | 582.9 |
| ui/first-input?lib=/bench/browser/builds/final/index.js | 325.2 | 235.0 | 387.0 | 51.41 | 226.4 | 173.2 | 4.00 | 1446.0 | 5.00 | 445.1 |

Renderer used: ui/first-input?lib=/bench/browser/builds/ca0823c/index.js: unset; ui/first-input?lib=/bench/browser/builds/final/index.js: webgl2.

Machine load: calibration loop median 1.00 ms (min 1.00, max 1.59); host CPU busy median 21.9% (max 81.4%, includes the browser under test). Rounds over 1.25x the median calibration: 5.

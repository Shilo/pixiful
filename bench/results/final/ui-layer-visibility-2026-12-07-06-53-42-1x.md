# Browser bench: ui-layer-visibility

B4 toggle layer visibility (eye click), 64x64 x 32 layers

- Date: 2026-12-07T06:53:42.265Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 1x, network none, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 20 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 4 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## default parameters

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/layer-visibility?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 16 | 1280 | 2.35 [2.14, 2.54] | 5.72 [5.52, 6.07] | 0.8% |  |  |  |  |  |  |
| ui/layer-visibility?lib=/bench/browser/builds/final/index.js | 16 | 1280 | 0.345 [0.325, 0.360] | 0.850 [0.825, 0.875] | 2.7% | 0.147 [0.112, 0.174] | 0.149 [0.133, 0.160] | 6.81e-8 | 20/20 | +/-37.1% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/layer-visibility?lib=/bench/browser/builds/ca0823c/index.js | 183.6 | 192.0 | 320.0 | 27.90 | 86.03 | 115.9 | 2.87 | 1858.0 | 0.00 | 0.00 |
| ui/layer-visibility?lib=/bench/browser/builds/final/index.js | 185.8 | 64.00 | 64.00 | 11.31 | 32.74 | 72.63 | 4.04 | 1684.0 | 0.00 | 0.00 |

Renderer used: ui/layer-visibility?lib=/bench/browser/builds/ca0823c/index.js: unset; ui/layer-visibility?lib=/bench/browser/builds/final/index.js: webgl2.

Machine load: calibration loop median 0.470 ms (min 0.440, max 4.11); host CPU busy median 22.8% (max 95.5%, includes the browser under test). Rounds over 1.25x the median calibration: 1, 13, 17, 18, 19.

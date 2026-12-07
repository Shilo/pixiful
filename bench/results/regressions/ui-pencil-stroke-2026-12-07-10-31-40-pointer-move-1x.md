# Browser bench: ui-pencil-stroke

B2 pencil stroke, 120 pointer moves per stroke, 64x64 x 8 layers, Layers panel open

- Date: 2026-12-07T10:31:40.617Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 1x, network none, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 10 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## default parameters

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/pencil-stroke?lib=/bench/browser/builds/final/index.js (baseline) | 1 | 3600 | 0.130 [0.130, 0.130] | 0.405 [0.380, 0.445] | 10.8% |  |  |  |  |  |  |
| ui/pencil-stroke?lib=/bench/browser/builds/fix3/index.js | 1 | 3600 | 0.125 [0.125, 0.125] | 0.280 [0.265, 0.300] | 8.9% | 0.962 [0.917, 1.00] | 0.691 [0.567, 1.00] | 1.00 | 6/10 | +/-6.4% | **no significant difference** |
| ui/pencil-stroke?lib=/bench/browser/builds/ca0823c/index.js | 1 | 3600 | 0.110 [0.105, 0.110] | 0.380 [0.365, 0.395] | 12.3% | 0.846 [0.720, 0.889] | 0.938 [0.660, 1.43] | 0.419 | 9/10 | +/-16.3% | **no significant difference** |
| ui/pencil-stroke?lib=/bench/browser/builds/final/index.js&aa=1 | 1 | 3600 | 0.130 [0.130, 0.130] | 0.385 [0.355, 0.410] | 10.5% | 1.00 [0.929, 1.08] | 0.951 [0.536, 1.66] | 1.00 | 3/10 | +/-11.4% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/pencil-stroke?lib=/bench/browser/builds/final/index.js | 124.7 | 25.00 | 108.0 | 1.69 | 32.57 | 129.3 | 4.18 | 628.0 | 0.00 | 0.00 |
| ui/pencil-stroke?lib=/bench/browser/builds/fix3/index.js | 127.8 | 25.00 | 108.0 | 1.74 | 33.23 | 134.6 | 3.90 | 628.0 | 0.00 | 0.00 |
| ui/pencil-stroke?lib=/bench/browser/builds/ca0823c/index.js | 115.5 | 33.00 | 130.0 | 2.52 | 33.10 | 130.8 | 3.90 | 637.0 | 0.00 | 0.00 |
| ui/pencil-stroke?lib=/bench/browser/builds/final/index.js&aa=1 | 132.5 | 25.00 | 109.0 | 1.73 | 31.99 | 131.9 | 4.19 | 628.0 | 0.00 | 0.00 |

Renderer used: ui/pencil-stroke?lib=/bench/browser/builds/final/index.js: webgl2; ui/pencil-stroke?lib=/bench/browser/builds/fix3/index.js: webgl2; ui/pencil-stroke?lib=/bench/browser/builds/ca0823c/index.js: unset; ui/pencil-stroke?lib=/bench/browser/builds/final/index.js&aa=1: webgl2.

Machine load: calibration loop median 0.450 ms (min 0.440, max 1.59); host CPU busy median 34.9% (max 42.1%, includes the browser under test). Rounds over 1.25x the median calibration: 6, 8.

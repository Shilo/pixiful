# Browser bench: ui-hd-zoom

HD zoom in/out by shortcut, 8 layers

- Date: 2026-12-07T09:36:20.265Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 1x, network none, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 5 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 2 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=2160, layers=8

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-zoom?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 8 | 80 | 0.105 [0.100, 0.120] | 0.345 [0.170, 3.05] | 8.8% |  |  |  |  |  |  |
| ui/hd-zoom?lib=/bench/browser/builds/final/index.js | 8 | 80 | 0.135 [0.120, 0.143] | 0.281 [0.180, 1.03] | 7.5% | 1.29 [0.980, 1.49] | 0.814 [0.0967, 1.76] | 0.116 | 1/5 | +/-34.7% | **no significant difference** |
| ui/hd-zoom?lib=/bench/browser/builds/cand3/index.js | 8 | 80 | 0.160 [0.140, 0.170] | 0.310 [0.255, 0.375] | 3.8% | 1.52 [1.09, 1.65] | 0.899 [0.122, 1.82] | 0.0734 | 1/5 | +/-34.8% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-zoom?lib=/bench/browser/builds/ca0823c/index.js | 1651.2 | 16.00 | 32.00 | 1.80 | 7.15 | 11.47 | 2.47 | 659.0 | 0.00 | 0.00 |
| ui/hd-zoom?lib=/bench/browser/builds/final/index.js | 1092.4 | 16.00 | 32.00 | 1.81 | 6.50 | 4.86 | 2.94 | 677.0 | 0.00 | 0.00 |
| ui/hd-zoom?lib=/bench/browser/builds/cand3/index.js | 1128.3 | 16.00 | 32.00 | 2.09 | 7.76 | 5.78 | 2.95 | 677.0 | 0.00 | 0.00 |

Renderer used: ui/hd-zoom?lib=/bench/browser/builds/ca0823c/index.js: unset; ui/hd-zoom?lib=/bench/browser/builds/final/index.js: webgl2; ui/hd-zoom?lib=/bench/browser/builds/cand3/index.js: webgl2.

Machine load: calibration loop median 0.455 ms (min 0.445, max 0.725); host CPU busy median 55.8% (max 69.6%, includes the browser under test). Rounds over 1.25x the median calibration: 2.

# Browser bench: ui-tool-switch

B1 tool switch by keyboard shortcut (B E G I U M V), 64x64 x 8 layers

- Date: 2026-12-07T08:29:36.428Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 1x, network none, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 20 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 4 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## default parameters

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/tool-switch?lib=/bench/browser/builds/final/index.js (baseline) | 20 | 1600 | 1.66 [1.64, 1.68] | 3.80 [3.23, 4.37] | 8.9% |  |  |  |  |  |  |
| ui/tool-switch?lib=/bench/browser/builds/final/index.js #2 | 20 | 1600 | 1.60 [1.59, 1.62] | 3.49 [2.93, 3.85] | 10.6% | 0.967 [0.866, 1.02] | 0.917 [0.749, 1.12] | 0.425 | 13/20 | +/-12.3% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/tool-switch?lib=/bench/browser/builds/final/index.js | 117.8 | 240.0 | 244.0 | 14.05 | 63.60 | 69.50 | 4.73 | 4684.0 | 0.00 | 0.00 |
| ui/tool-switch?lib=/bench/browser/builds/final/index.js #2 | 119.2 | 240.0 | 244.0 | 14.21 | 61.85 | 71.04 | 4.73 | 4684.0 | 0.00 | 0.00 |

Renderer used: ui/tool-switch?lib=/bench/browser/builds/final/index.js: webgl2; ui/tool-switch?lib=/bench/browser/builds/final/index.js #2: webgl2.

Machine load: calibration loop median 0.450 ms (min 0.440, max 0.470); host CPU busy median 11.9% (max 29.9%, includes the browser under test).

# Browser bench: ui-tool-switch

B1 tool switch by keyboard shortcut (B E G I U M V), 64x64 x 8 layers

- Date: 2026-12-07T07:30:56.619Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 4x, network none, viewport 390x844 @ dpr 3, touch screen
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 6 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 4 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## default parameters

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/tool-switch?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 20 | 480 | 10.90 [10.81, 11.37] | 17.78 [16.72, 18.71] | 12.3% |  |  |  |  |  |  |
| ui/tool-switch?lib=/bench/browser/builds/final/index.js | 20 | 480 | 9.42 [9.27, 9.45] | 11.06 [10.70, 11.43] | 16.0% | 0.865 [0.804, 0.882] | 0.622 [0.579, 0.667] | 0.00507 | 6/6 | +/-6.9% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/tool-switch?lib=/bench/browser/builds/ca0823c/index.js | 272.4 | 940.0 | 1592.0 | 159.7 | 679.7 | 288.1 | 3.18 | 4949.0 | 0.00 | 0.00 |
| ui/tool-switch?lib=/bench/browser/builds/final/index.js | 267.5 | 731.0 | 1122.0 | 116.5 | 414.4 | 237.2 | 3.42 | 4683.0 | 0.00 | 0.00 |

Renderer used: ui/tool-switch?lib=/bench/browser/builds/ca0823c/index.js: unset; ui/tool-switch?lib=/bench/browser/builds/final/index.js: webgl2.

Machine load: calibration loop median 1.00 ms (min 0.995, max 1.04); host CPU busy median 10.7% (max 11.5%, includes the browser under test).

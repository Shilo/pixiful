# Browser bench: ui-tool-switch

B1 tool switch by keyboard shortcut (B E G I U M V), 64x64 x 8 layers

- Date: 2026-12-07T08:01:15.962Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 6x, network none, viewport 390x844 @ dpr 3, touch screen
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 6 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 4 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## default parameters

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/tool-switch?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 20 | 480 | 22.18 [21.56, 22.90] | 34.04 [32.10, 36.18] | 2.1% |  |  |  |  |  |  |
| ui/tool-switch?lib=/bench/browser/builds/final/index.js | 20 | 480 | 20.12 [19.75, 20.56] | 30.24 [28.67, 32.01] | 2.1% | 0.907 [0.809, 1.03] | 0.889 [0.769, 0.974] | 0.173 | 4/6 | +/-19.0% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/tool-switch?lib=/bench/browser/builds/ca0823c/index.js | 404.8 | 940.0 | 1618.0 | 285.5 | 1239.6 | 507.5 | 3.43 | 4949.0 | 1.00 | 51.83 |
| ui/tool-switch?lib=/bench/browser/builds/final/index.js | 441.7 | 731.0 | 1124.0 | 223.0 | 748.2 | 442.9 | 3.37 | 4683.0 | 1.00 | 51.44 |

Renderer used: ui/tool-switch?lib=/bench/browser/builds/ca0823c/index.js: unset; ui/tool-switch?lib=/bench/browser/builds/final/index.js: webgl2.

Machine load: calibration loop median 1.59 ms (min 1.59, max 1.63); host CPU busy median 13.2% (max 18.5%, includes the browser under test).

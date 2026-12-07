# Browser bench: load-open-image

L3 open an image file to the first complete frame

- Date: 2026-12-07T07:52:28.562Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 6x (setup at 1x), network none, viewport 390x844 @ dpr 3, touch screen
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 5 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## format="png", res=2160

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/open-image?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 15 | 798.7 [788.4, 819.7] | 883.4 [809.6, 1014.8] | 26.7% |  |  |  |  |  |  |
| load/open-image?lib=/bench/browser/builds/final/index.js | 1 | 15 | 708.3 [700.6, 734.1] | 817.5 [727.6, 821.3] | 13.3% | 0.887 [0.864, 0.949] | 0.925 [0.809, 0.931] | 0.0601 | 5/5 | +/-7.0% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| load/open-image?lib=/bench/browser/builds/ca0823c/index.js | 425.1 | 117.0 | 206.0 | 41.82 | 169.8 | 1272.7 | 2.58 | 559.0 | 5.00 | 2816.1 |
| load/open-image?lib=/bench/browser/builds/final/index.js | 443.9 | 70.00 | 151.0 | 25.61 | 148.6 | 860.4 | 3.54 | 574.0 | 6.00 | 1041.2 |

Renderer used: load/open-image?lib=/bench/browser/builds/ca0823c/index.js: unset; load/open-image?lib=/bench/browser/builds/final/index.js: webgl2.

Machine load: calibration loop median 1.59 ms (min 1.59, max 1.62); host CPU busy median 17.3% (max 38.0%, includes the browser under test).

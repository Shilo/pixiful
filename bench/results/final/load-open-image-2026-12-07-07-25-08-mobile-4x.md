# Browser bench: load-open-image

L3 open an image file to the first complete frame

- Date: 2026-12-07T07:25:08.828Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 4x (setup at 1x), network none, viewport 390x844 @ dpr 3, touch screen
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 5 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## format="png", res=2160

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/open-image?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 15 | 527.1 [464.8, 534.6] | 542.2 [535.6, 542.4] | 0.0% |  |  |  |  |  |  |
| load/open-image?lib=/bench/browser/builds/final/index.js | 1 | 15 | 460.6 [460.2, 463.1] | 495.5 [472.2, 495.8] | 26.7% | 0.874 [0.864, 0.922] | 0.914 [0.897, 0.919] | 0.0122 | 5/5 | +/-4.7% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| load/open-image?lib=/bench/browser/builds/ca0823c/index.js | 416.9 | 117.0 | 205.0 | 21.17 | 83.59 | 764.5 | 2.53 | 513.0 | 4.00 | 1696.3 |
| load/open-image?lib=/bench/browser/builds/final/index.js | 416.0 | 54.00 | 126.0 | 13.36 | 81.96 | 509.0 | 3.46 | 574.0 | 3.00 | 567.7 |

Renderer used: load/open-image?lib=/bench/browser/builds/ca0823c/index.js: unset; load/open-image?lib=/bench/browser/builds/final/index.js: webgl2.

Machine load: calibration loop median 0.995 ms (min 0.990, max 1.01); host CPU busy median 12.2% (max 13.8%, includes the browser under test).

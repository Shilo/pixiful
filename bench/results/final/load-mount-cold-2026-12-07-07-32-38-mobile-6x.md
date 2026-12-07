# Browser bench: load-mount-cold

L2 embedded element cold mount (reference network) to first pencil input, 256x256

- Date: 2026-12-07T07:32:38.193Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 6x, network reference, viewport 390x844 @ dpr 3, touch screen
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 8 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## size=256, pointer="touch"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/mount-cold?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 24 | 682.2 [668.5, 715.8] | 768.6 [720.7, 776.1] | 0.0% |  |  |  |  |  |  |
| load/mount-cold?lib=/bench/browser/builds/final/index.js | 1 | 24 | 579.6 [575.1, 585.5] | 737.5 [595.9, 810.8] | 12.5% | 0.850 [0.822, 0.870] | 0.960 [0.768, 1.05] | 0.0136 | 7/8 | +/-4.1% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| load/mount-cold?lib=/bench/browser/builds/ca0823c/index.js | 1.01 | 148.0 | 249.0 | 46.71 | 261.9 | 69.24 | 3.97 | 1452.0 | 4.00 | 833.2 |
| load/mount-cold?lib=/bench/browser/builds/final/index.js | 0.990 | 115.0 | 171.0 | 35.08 | 165.4 | 83.24 | 4.72 | 1598.0 | 4.00 | 688.2 |

Renderer used: load/mount-cold?lib=/bench/browser/builds/ca0823c/index.js: unset; load/mount-cold?lib=/bench/browser/builds/final/index.js: webgl2.

Machine load: calibration loop median 1.59 ms (min 1.41, max 1.66); host CPU busy median 11.8% (max 56.2%, includes the browser under test).

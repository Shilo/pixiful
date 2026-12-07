# Browser bench: load-mount-cold

L2 embedded element cold mount (reference network) to first pencil input, 256x256

- Date: 2026-12-07T20:50:28.377Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 1x, network reference, viewport 1280x800 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 10 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## size=256

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/mount-cold?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 30 | 525.0 [523.8, 529.3] | 539.7 [533.9, 541.8] | 3.3% |  |  |  |  |  |  |
| load/mount-cold?lib=/bench/browser/builds/r2-defer/index.js | 1 | 30 | 448.8 [447.1, 450.5] | 456.4 [453.3, 466.0] | 3.3% | 0.855 [0.848, 0.858] | 0.846 [0.841, 0.860] | 0.000365 | 10/10 | +/-0.9% | **faster** |
| load/mount-cold?lib=/bench/browser/builds/r3-webkit/index.js | 1 | 30 | 448.7 [445.0, 451.4] | 464.6 [454.1, 467.1] | 6.7% | 0.855 [0.843, 0.860] | 0.861 [0.840, 0.869] | 0.000365 | 10/10 | +/-1.4% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| load/mount-cold?lib=/bench/browser/builds/ca0823c/index.js | 0.130 | 61.00 | 111.0 | 4.13 | 21.88 | 10.11 | 4.33 | 1577.0 | 0.00 | 0.00 |
| load/mount-cold?lib=/bench/browser/builds/r2-defer/index.js | 0.125 | 52.00 | 65.00 | 2.98 | 17.40 | 49.45 | 4.90 | 1741.0 | 0.00 | 0.00 |
| load/mount-cold?lib=/bench/browser/builds/r3-webkit/index.js | 0.125 | 52.00 | 65.00 | 3.06 | 17.73 | 50.70 | 4.80 | 1729.0 | 0.00 | 0.00 |

Renderer used: load/mount-cold?lib=/bench/browser/builds/ca0823c/index.js: unset; load/mount-cold?lib=/bench/browser/builds/r2-defer/index.js: webgl2; load/mount-cold?lib=/bench/browser/builds/r3-webkit/index.js: webgl2.

Machine load: calibration loop median 0.460 ms (min 0.445, max 1.71); host CPU busy median 45.4% (max 50.7%, includes the browser under test). Rounds over 1.25x the median calibration: 1, 10.

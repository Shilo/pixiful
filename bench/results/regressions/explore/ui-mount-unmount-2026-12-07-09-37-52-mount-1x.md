# Browser bench: ui-mount-unmount

B8 mount/unmount cycle time (leak counts: node bench/browser/ui-leaks.mjs)

- Date: 2026-12-07T09:37:52.094Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 1x, network none, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 8 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 5 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## default parameters

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/mount-unmount?lib=/bench/browser/builds/final/index.js (baseline) | 10 | 400 | 15.94 [15.70, 16.08] | 19.54 [18.68, 20.89] | 3.3% |  |  |  |  |  |  |
| ui/mount-unmount?lib=/bench/browser/builds/ca0823c/index.js | 10 | 400 | 9.39 [9.33, 9.47] | 11.93 [11.62, 12.27] | 9.5% | 0.589 [0.567, 0.659] | 0.611 [0.593, 0.641] | 0.00376 | 8/8 | +/-11.3% | **faster** |
| ui/mount-unmount?lib=/bench/browser/builds/base/index.js | 10 | 400 | 15.81 [15.62, 15.96] | 20.19 [19.21, 21.84] | 6.8% | 0.992 [0.943, 1.08] | 1.03 [0.938, 1.18] | 0.875 | 5/8 | +/-10.1% | **no significant difference** |
| ui/mount-unmount?lib=/bench/browser/builds/cand3/index.js | 10 | 400 | 11.70 [11.54, 11.86] | 17.33 [15.99, 19.23] | 7.2% | 0.734 [0.709, 0.795] | 0.887 [0.723, 1.12] | 0.00552 | 8/8 | +/-8.6% | **faster** |
| ui/mount-unmount?renderer=canvas2d&lib=/bench/browser/builds/cand3/index.js | 10 | 400 | 9.17 [9.08, 9.27] | 11.92 [11.35, 12.15] | 5.5% | 0.575 [0.544, 0.640] | 0.610 [0.556, 0.652] | 0.00376 | 8/8 | +/-12.4% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/mount-unmount?lib=/bench/browser/builds/final/index.js | 65.95 | 800.0 | 950.0 | 56.12 | 181.1 | 159.1 | 6.31 | 12935.0 | 0.00 | 0.00 |
| ui/mount-unmount?lib=/bench/browser/builds/ca0823c/index.js | 53.98 | 930.0 | 1430.0 | 57.62 | 193.1 | 98.24 | 7.14 | 44594.0 | 0.00 | 0.00 |
| ui/mount-unmount?lib=/bench/browser/builds/base/index.js | 66.07 | 799.0 | 949.0 | 55.74 | 179.9 | 153.3 | 6.44 | 13038.0 | 0.00 | 0.00 |
| ui/mount-unmount?lib=/bench/browser/builds/cand3/index.js | 66.23 | 786.0 | 936.0 | 54.69 | 175.7 | 139.3 | 9.10 | 36547.0 | 0.00 | 0.00 |
| ui/mount-unmount?renderer=canvas2d&lib=/bench/browser/builds/cand3/index.js | 55.94 | 729.0 | 879.0 | 51.99 | 165.7 | 84.52 | 8.11 | 36831.0 | 0.00 | 0.00 |

Renderer used: ui/mount-unmount?lib=/bench/browser/builds/final/index.js: webgl2; ui/mount-unmount?lib=/bench/browser/builds/ca0823c/index.js: unset; ui/mount-unmount?lib=/bench/browser/builds/base/index.js: webgl2; ui/mount-unmount?lib=/bench/browser/builds/cand3/index.js: webgl2; ui/mount-unmount?renderer=canvas2d&lib=/bench/browser/builds/cand3/index.js: canvas2d.

Machine load: calibration loop median 0.455 ms (min 0.445, max 0.780); host CPU busy median 28.9% (max 42.2%, includes the browser under test). Rounds over 1.25x the median calibration: 4, 7.

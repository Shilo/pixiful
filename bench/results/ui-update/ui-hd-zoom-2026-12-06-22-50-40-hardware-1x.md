# Browser bench: ui-hd-zoom

HD zoom in/out by shortcut, 8 layers

- Date: 2026-12-06T22:50:40.758Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 1x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 5 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 2 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=1080, layers=8

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-zoom?lib=/bench/browser/builds/integ/index.js (baseline) | 8 | 80 | 0.168 [0.150, 0.218] | 0.340 [0.321, 1.87] | 2.5% |  |  |  |  |  |  |
| ui/hd-zoom?lib=/bench/browser/builds/ca0823c/index.js | 8 | 80 | 0.185 [0.155, 0.217] | 0.533 [0.315, 2.55] | 5.0% | 1.10 [0.484, 1.41] | 1.56 [0.962, 5.73] | 1.00 | 1/5 | +/-114.4% | **no significant difference** |
| ui/hd-zoom?lib=/bench/browser/builds/ui-c/index.js | 8 | 80 | 0.208 [0.175, 0.240] | 0.603 [0.335, 2.31] | 5.0% | 1.24 [0.946, 1.53] | 1.77 [0.958, 7.59] | 1.00 | 2/5 | +/-41.0% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-zoom?lib=/bench/browser/builds/integ/index.js | 429.2 | 16.00 | 32.00 | 2.11 | 9.02 | 20.86 | 2.74 | 675.0 | 0.00 | 0.00 |
| ui/hd-zoom?lib=/bench/browser/builds/ca0823c/index.js | 584.4 | 16.00 | 32.00 | 2.66 | 11.89 | 16.90 | 2.45 | 659.0 | 0.00 | 0.00 |
| ui/hd-zoom?lib=/bench/browser/builds/ui-c/index.js | 372.2 | 16.00 | 32.00 | 2.72 | 11.47 | 27.31 | 2.74 | 675.0 | 0.00 | 0.00 |

Machine load: calibration loop median 0.585 ms (min 0.445, max 2.65); host CPU busy median 42.4% (max 42.7%, includes the browser under test). Rounds over 1.25x the median calibration: 1, 4.

## res=2160, layers=8

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-zoom?lib=/bench/browser/builds/integ/index.js (baseline) | 8 | 80 | 0.150 [0.135, 0.170] | 17.87 [0.437, 21.35] | 11.3% |  |  |  |  |  |  |
| ui/hd-zoom?lib=/bench/browser/builds/ca0823c/index.js | 8 | 80 | 0.100 [0.0950, 0.105] | 0.193 [0.150, 2.13] | 6.3% | 0.667 [0.500, 0.839] | 0.0108 [0.00910, 0.697] | 0.0863 | 4/5 | +/-44.8% | **no significant difference** |
| ui/hd-zoom?lib=/bench/browser/builds/ui-c/index.js | 8 | 80 | 0.137 [0.122, 0.160] | 17.67 [1.08, 18.69] | 12.5% | 0.917 [0.731, 1.27] | 0.989 [0.829, 36.64] | 1.00 | 4/5 | +/-48.2% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-zoom?lib=/bench/browser/builds/integ/index.js | 667.7 | 16.00 | 32.00 | 2.01 | 8.57 | 95.06 | 2.74 | 675.0 | 0.00 | 0.00 |
| ui/hd-zoom?lib=/bench/browser/builds/ca0823c/index.js | 1634.1 | 16.00 | 32.00 | 1.48 | 5.82 | 9.98 | 2.45 | 659.0 | 0.00 | 0.00 |
| ui/hd-zoom?lib=/bench/browser/builds/ui-c/index.js | 594.9 | 16.00 | 32.00 | 2.00 | 8.56 | 86.87 | 2.90 | 675.0 | 0.00 | 0.00 |

Machine load: calibration loop median 0.455 ms (min 0.445, max 0.800); host CPU busy median 47.5% (max 53.1%, includes the browser under test). Rounds over 1.25x the median calibration: 3.

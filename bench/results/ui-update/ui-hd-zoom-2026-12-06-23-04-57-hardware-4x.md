# Browser bench: ui-hd-zoom

HD zoom in/out by shortcut, 8 layers

- Date: 2026-12-06T23:04:57.677Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 4x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 5 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 2 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=1080, layers=8

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-zoom?lib=/bench/browser/builds/integ/index.js (baseline) | 8 | 80 | 0.820 [0.785, 1.07] | 6.11 [1.89, 9.85] | 6.3% |  |  |  |  |  |  |
| ui/hd-zoom?lib=/bench/browser/builds/ui-c/index.js | 8 | 80 | 1.00 [0.808, 1.19] | 9.39 [1.83, 13.88] | 7.5% | 1.23 [0.935, 1.29] | 1.54 [0.940, 5.65] | 1.00 | 3/5 | +/-25.5% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-zoom?lib=/bench/browser/builds/integ/index.js | 1400.5 | 16.00 | 32.00 | 8.01 | 47.47 | 64.04 | 2.74 | 675.0 | 0.00 | 0.00 |
| ui/hd-zoom?lib=/bench/browser/builds/ui-c/index.js | 1240.7 | 16.00 | 32.00 | 10.22 | 44.72 | 66.24 | 2.75 | 675.0 | 0.00 | 0.00 |

Machine load: calibration loop median 1.47 ms (min 1.00, max 1.86); host CPU busy median 64.7% (max 96.6%, includes the browser under test). Rounds over 1.25x the median calibration: 4.

## res=2160, layers=8

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-zoom?lib=/bench/browser/builds/integ/index.js (baseline) | 8 | 80 | 0.628 [0.595, 0.795] | 100.4 [1.60, 160.1] | 12.5% |  |  |  |  |  |  |
| ui/hd-zoom?lib=/bench/browser/builds/ui-c/index.js | 8 | 80 | 0.612 [0.598, 0.785] | 97.52 [1.23, 138.8] | 10.0% | 0.976 [0.746, 1.26] | 0.972 [0.867, 1.24] | 1.00 | 1/5 | +/-45.4% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-zoom?lib=/bench/browser/builds/integ/index.js | 2233.7 | 16.00 | 32.00 | 7.64 | 32.62 | 243.8 | 2.96 | 675.0 | 3.00 | 273.1 |
| ui/hd-zoom?lib=/bench/browser/builds/ui-c/index.js | 2210.0 | 16.00 | 32.00 | 7.67 | 30.97 | 270.8 | 2.96 | 675.0 | 3.00 | 268.9 |

Machine load: calibration loop median 1.02 ms (min 1.00, max 1.17); host CPU busy median 43.5% (max 45.3%, includes the browser under test).

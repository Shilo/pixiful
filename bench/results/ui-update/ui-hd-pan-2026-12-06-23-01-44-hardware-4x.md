# Browser bench: ui-hd-pan

HD hand-tool pan, 120 rAF-paced moves at 3 zoom steps above fit, 8 layers

- Date: 2026-12-06T23:01:44.690Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 4x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 5 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 2 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=1080, layers=8

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-pan?lib=/bench/browser/builds/integ/index.js (baseline) | 1 | 1200 | 0.205 [0.205, 0.210] | 0.395 [0.390, 0.400] | 22.5% |  |  |  |  |  |  |
| ui/hd-pan?lib=/bench/browser/builds/ui-c/index.js | 1 | 1200 | 0.205 [0.205, 0.205] | 0.395 [0.390, 0.400] | 22.8% | 1.00 [0.953, 1.05] | 1.00 [0.987, 1.03] | 1.00 | 2/5 | +/-7.0% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-pan?lib=/bench/browser/builds/integ/index.js | 1299.4 | 2.00 | 124.0 | 0.990 | 102.8 | 231.3 | 3.40 | 634.0 | 0.00 | 0.00 |
| ui/hd-pan?lib=/bench/browser/builds/ui-c/index.js | 1145.4 | 0.00 | 120.0 | 0.00 | 99.05 | 228.8 | 3.41 | 630.0 | 0.00 | 0.00 |

Machine load: calibration loop median 1.19 ms (min 1.00, max 1.20); host CPU busy median 41.8% (max 51.6%, includes the browser under test).

## res=2160, layers=8

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-pan?lib=/bench/browser/builds/integ/index.js (baseline) | 1 | 1200 | 0.250 [0.240, 0.370] | 0.635 [0.605, 0.727] | 4.3% |  |  |  |  |  |  |
| ui/hd-pan?lib=/bench/browser/builds/ui-c/index.js | 1 | 1200 | 0.235 [0.235, 0.250] | 0.600 [0.585, 0.615] | 2.3% | 0.940 [0.597, 1.55] | 0.945 [0.657, 1.09] | 1.00 | 3/5 | +/-97.8% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-pan?lib=/bench/browser/builds/integ/index.js | 2386.4 | 2.00 | 124.0 | 0.748 | 170.6 | 567.5 | 3.37 | 634.0 | 0.00 | 0.00 |
| ui/hd-pan?lib=/bench/browser/builds/ui-c/index.js | 2357.1 | 0.00 | 120.0 | 0.00 | 176.1 | 576.7 | 3.38 | 630.0 | 0.00 | 0.00 |

Machine load: calibration loop median 1.00 ms (min 1.00, max 1.01); host CPU busy median 37.9% (max 45.1%, includes the browser under test).

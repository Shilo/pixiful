# Browser bench: ui-hd-layer-toggle

HD layer visibility toggle (full recomposite and thumbnails), 8 layers

- Date: 2026-12-07T09:42:52.569Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 1x, network none, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 6 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 2 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=1080, layers=8, sample="shown"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-layer-toggle?lib=/bench/browser/builds/final/index.js (baseline) | 8 | 96 | 78.05 [66.55, 102.2] | 150.9 [150.2, 151.5] | 0.0% |  |  |  |  |  |  |
| ui/hd-layer-toggle?lib=/bench/browser/builds/final/index.js #2 | 8 | 96 | 85.52 [70.39, 102.1] | 151.0 [150.4, 156.7] | 0.0% | 1.10 [0.994, 1.21] | 1.00 [0.997, 1.11] | 0.894 | 2/6 | +/-15.4% | **no significant difference** |
| ui/hd-layer-toggle?lib=/bench/browser/builds/mem2/index.js | 8 | 96 | 81.11 [69.55, 103.7] | 151.8 [150.8, 168.4] | 0.0% | 1.04 [0.971, 1.13] | 1.01 [1.00, 1.05] | 0.894 | 2/6 | +/-11.5% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-layer-toggle?lib=/bench/browser/builds/final/index.js | 348.6 | 16.00 | 16.00 | 1.50 | 4.60 | 881.7 | 3.67 | 804.0 | 0.00 | 0.00 |
| ui/hd-layer-toggle?lib=/bench/browser/builds/final/index.js #2 | 310.1 | 16.00 | 16.00 | 1.56 | 4.81 | 908.5 | 3.44 | 804.0 | 0.00 | 0.00 |
| ui/hd-layer-toggle?lib=/bench/browser/builds/mem2/index.js | 319.7 | 16.00 | 16.00 | 1.71 | 5.11 | 907.8 | 3.45 | 804.0 | 0.00 | 0.00 |

Renderer used: ui/hd-layer-toggle?lib=/bench/browser/builds/final/index.js: webgl2; ui/hd-layer-toggle?lib=/bench/browser/builds/final/index.js #2: webgl2; ui/hd-layer-toggle?lib=/bench/browser/builds/mem2/index.js: webgl2.

Machine load: calibration loop median 0.450 ms (min 0.445, max 0.955); host CPU busy median 28.1% (max 72.6%, includes the browser under test). Rounds over 1.25x the median calibration: 5.

## res=2160, layers=8, sample="shown"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-layer-toggle?lib=/bench/browser/builds/final/index.js (baseline) | 8 | 96 | 289.5 [248.0, 301.3] | 576.0 [570.2, 583.7] | 0.0% |  |  |  |  |  |  |
| ui/hd-layer-toggle?lib=/bench/browser/builds/final/index.js #2 | 8 | 96 | 291.2 [243.2, 317.9] | 576.1 [571.9, 598.7] | 0.0% | 1.01 [0.990, 1.03] | 1.00 [0.989, 1.06] | 0.894 | 2/6 | +/-2.8% | **equivalent** |
| ui/hd-layer-toggle?lib=/bench/browser/builds/mem2/index.js | 8 | 96 | 292.5 [284.5, 324.1] | 572.2 [568.5, 581.1] | 0.0% | 1.01 [1.00, 1.04] | 0.993 [0.984, 1.01] | 0.262 | 1/6 | +/-3.1% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-layer-toggle?lib=/bench/browser/builds/final/index.js | 580.2 | 16.00 | 16.00 | 1.80 | 5.35 | 3938.6 | 4.37 | 804.0 | 0.00 | 0.00 |
| ui/hd-layer-toggle?lib=/bench/browser/builds/final/index.js #2 | 582.0 | 16.00 | 16.00 | 1.71 | 5.15 | 3886.5 | 3.52 | 804.0 | 0.00 | 0.00 |
| ui/hd-layer-toggle?lib=/bench/browser/builds/mem2/index.js | 556.1 | 16.00 | 16.00 | 1.62 | 5.04 | 4255.0 | 4.08 | 804.0 | 0.00 | 0.00 |

Renderer used: ui/hd-layer-toggle?lib=/bench/browser/builds/final/index.js: webgl2; ui/hd-layer-toggle?lib=/bench/browser/builds/final/index.js #2: webgl2; ui/hd-layer-toggle?lib=/bench/browser/builds/mem2/index.js: webgl2.

Machine load: calibration loop median 0.470 ms (min 0.445, max 0.520); host CPU busy median 46.8% (max 56.3%, includes the browser under test).

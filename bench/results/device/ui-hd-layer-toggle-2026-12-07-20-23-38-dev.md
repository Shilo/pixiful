# Browser bench: ui-hd-layer-toggle

HD layer visibility toggle (full recomposite and thumbnails), 8 layers

- Date: 2026-12-07T20:23:38.274Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 158.0.8127.107 over CDP (http://localhost:9124): the device's own GPU and CPU, viewport 448x867 @ dpr 2.25, network none
- WebGL2: ANGLE (ARM, Mali-G715, OpenGL ES 3.2); WebGPU: arm valhall
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 7 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 2 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=1080, layers=8, sample="shown"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-layer-toggle?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 8 | 112 | 78.71 [66.90, 91.56] | 139.6 [135.0, 142.0] | 0.0% |  |  |  |  |  |  |
| ui/hd-layer-toggle?lib=/bench/browser/builds/r2/index.js | 8 | 112 | 96.77 [76.35, 107.9] | 174.5 [160.4, 257.7] | 0.0% | 1.23 [1.14, 1.29] | 1.25 [1.17, 1.53] | 0.00866 | 0/7 | +/-9.2% | **slower** |
| ui/hd-layer-toggle?lib=/bench/browser/builds/r3-device/index.js | 8 | 112 | 102.7 [89.50, 129.0] | 171.6 [159.9, 251.2] | 0.0% | 1.30 [1.29, 1.40] | 1.23 [1.19, 1.35] | 0.00866 | 0/7 | +/-6.5% | **slower** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-layer-toggle?lib=/bench/browser/builds/ca0823c/index.js | 685.6 | 160.0 | 272.0 | 16.57 | 50.86 | 1105.8 | 3.01 | 909.0 | 11.00 | 1087.0 |
| ui/hd-layer-toggle?lib=/bench/browser/builds/r2/index.js | 664.4 | 0.00 | 16.00 | 0.00 | 14.79 | 1090.0 | 3.96 | 855.0 | 0.00 | 0.00 |
| ui/hd-layer-toggle?lib=/bench/browser/builds/r3-device/index.js | 659.6 | 0.00 | 16.00 | 0.00 | 14.12 | 1210.6 | 3.92 | 859.0 | 0.00 | 0.00 |

Renderer used: ui/hd-layer-toggle?lib=/bench/browser/builds/ca0823c/index.js: unset; ui/hd-layer-toggle?lib=/bench/browser/builds/r2/index.js: webgl2; ui/hd-layer-toggle?lib=/bench/browser/builds/r3-device/index.js: webgl2.

Machine load: calibration loop median 1.46 ms (min 0.880, max 2.13); host CPU busy median 48.3% (max 56.0%, includes the browser under test). Rounds over 1.25x the median calibration: 2, 3, 5.

## res=2160, layers=8, sample="shown"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-layer-toggle?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 8 | 112 | 456.5 [370.1, 542.6] | 883.8 [828.3, 888.3] | 0.0% |  |  |  |  |  |  |
| ui/hd-layer-toggle?lib=/bench/browser/builds/r2/index.js | 8 | 112 | 580.4 [563.8, 597.4] | 882.8 [839.1, 918.8] | 0.0% | 1.27 [1.26, 1.28] | 0.999 [0.993, 1.02] | 0.00866 | 0/7 | +/-1.1% | **slower** |
| ui/hd-layer-toggle?lib=/bench/browser/builds/r3-device/index.js | 8 | 112 | 594.0 [576.4, 613.6] | 920.8 [886.8, 1009.4] | 0.0% | 1.30 [1.28, 1.32] | 1.04 [1.01, 1.09] | 0.00866 | 0/7 | +/-2.3% | **slower** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-layer-toggle?lib=/bench/browser/builds/ca0823c/index.js | 1444.8 | 160.0 | 272.0 | 23.94 | 79.59 | 7075.0 | 3.26 | 909.0 | 15.00 | 7259.0 |
| ui/hd-layer-toggle?lib=/bench/browser/builds/r2/index.js | 1415.5 | 0.00 | 16.00 | 0.00 | 14.05 | 7273.3 | 4.20 | 855.0 | 0.00 | 0.00 |
| ui/hd-layer-toggle?lib=/bench/browser/builds/r3-device/index.js | 1448.4 | 0.00 | 16.00 | 0.00 | 13.97 | 7386.1 | 3.75 | 855.0 | 0.00 | 0.00 |

Renderer used: ui/hd-layer-toggle?lib=/bench/browser/builds/ca0823c/index.js: unset; ui/hd-layer-toggle?lib=/bench/browser/builds/r2/index.js: webgl2; ui/hd-layer-toggle?lib=/bench/browser/builds/r3-device/index.js: webgl2.

Machine load: calibration loop median 1.14 ms (min 0.965, max 1.82); host CPU busy median 53.3% (max 92.3%, includes the browser under test). Rounds over 1.25x the median calibration: 4.

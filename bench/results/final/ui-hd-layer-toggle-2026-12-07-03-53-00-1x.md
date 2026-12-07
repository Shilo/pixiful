# Browser bench: ui-hd-layer-toggle

HD layer visibility toggle (full recomposite and thumbnails), 8 layers

- Date: 2026-12-07T03:53:00.973Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 1x, network none, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 5 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 2 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=1080, layers=8, sample="shown"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-layer-toggle?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 8 | 80 | 131.9 [97.56, 168.3] | 261.0 [242.6, 265.2] | 0.0% |  |  |  |  |  |  |
| ui/hd-layer-toggle?lib=/bench/browser/builds/final/index.js | 8 | 80 | 79.91 [64.96, 100.5] | 151.5 [150.3, 151.6] | 0.0% | 0.606 [0.580, 0.748] | 0.580 [0.575, 0.581] | 0.0244 | 5/5 | +/-20.0% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-layer-toggle?lib=/bench/browser/builds/ca0823c/index.js | 551.7 | 48.00 | 80.00 | 3.30 | 11.59 | 2013.0 | 3.76 | 834.0 | 13.00 | 2038.0 |
| ui/hd-layer-toggle?lib=/bench/browser/builds/final/index.js | 287.6 | 16.00 | 16.00 | 1.55 | 4.82 | 856.2 | 3.44 | 804.0 | 0.00 | 0.00 |

Renderer used: ui/hd-layer-toggle?lib=/bench/browser/builds/ca0823c/index.js: unset; ui/hd-layer-toggle?lib=/bench/browser/builds/final/index.js: webgl2.

Machine load: calibration loop median 0.445 ms (min 0.440, max 0.450); host CPU busy median 29.5% (max 36.7%, includes the browser under test).

## res=2160, layers=8, sample="shown"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-layer-toggle?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 8 | 80 | 520.1 [376.0, 646.9] | 1048.3 [962.4, 1092.7] | 0.0% |  |  |  |  |  |  |
| ui/hd-layer-toggle?lib=/bench/browser/builds/final/index.js | 8 | 80 | 288.6 [257.9, 296.6] | 572.4 [568.4, 575.8] | 0.0% | 0.555 [0.545, 0.564] | 0.546 [0.527, 0.549] | 0.0244 | 5/5 | +/-2.5% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-layer-toggle?lib=/bench/browser/builds/ca0823c/index.js | 1578.1 | 48.00 | 80.00 | 3.90 | 12.31 | 8250.8 | 2.99 | 834.0 | 15.00 | 8276.5 |
| ui/hd-layer-toggle?lib=/bench/browser/builds/final/index.js | 533.9 | 16.00 | 16.00 | 1.51 | 4.72 | 3805.7 | 3.41 | 804.0 | 0.00 | 0.00 |

Renderer used: ui/hd-layer-toggle?lib=/bench/browser/builds/ca0823c/index.js: unset; ui/hd-layer-toggle?lib=/bench/browser/builds/final/index.js: webgl2.

Machine load: calibration loop median 0.445 ms (min 0.445, max 0.605); host CPU busy median 20.9% (max 40.3%, includes the browser under test). Rounds over 1.25x the median calibration: 2.

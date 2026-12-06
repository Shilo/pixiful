# Browser bench: render-overlay

Render backends: overlay-only frame (ants or hover), pixels unchanged

- Date: 2026-12-06T19:40:34.287Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 158.0.4370.61 (msedge), headless, GPU preset `hardware`, CPU throttle 1x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 10 interleaved rounds (random order per round, fresh page per variant run), 3 warmup + 10 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## workload="overlay", doc=256, zoom="fit"

| Variant | Iterations/trial | n | Median ms per iteration [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| render/canvas2d-current (baseline) | 6 | 100 | 0.766 [0.737, 0.811] | 1.37 [1.11, 1.56] | 8.0% |  |  |  |  |  |  |
| render/canvas2d-split | 6 | 100 | 0.453 [0.430, 0.491] | 0.790 [0.708, 0.918] | 1.0% | 0.591 [0.534, 0.720] | 0.576 [0.488, 0.862] | 0.0154 | 10/10 | +/-23.9% | **faster** |
| render/webgl2 | 6 | 100 | 0.476 [0.445, 0.522] | 0.736 [0.687, 0.787] | 0.0% | 0.621 [0.541, 0.717] | 0.537 [0.480, 0.733] | 0.00692 | 10/10 | +/-22.4% | **faster** |
| render/webgl1 | 6 | 100 | 0.479 [0.437, 0.511] | 0.700 [0.654, 0.810] | 1.0% | 0.626 [0.561, 0.697] | 0.510 [0.451, 0.682] | 0.00294 | 10/10 | +/-16.7% | **faster** |
| render/webgpu | 6 | 100 | 0.473 [0.446, 0.508] | 0.858 [0.714, 0.899] | 6.0% | 0.618 [0.569, 0.726] | 0.626 [0.558, 0.719] | 0.0217 | 10/10 | +/-19.1% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| render/canvas2d-current | 13.17 | 0.00 | 0.00 | 0.00 | 0.00 | 0.136 | 2.23 | 24.00 | 1.00 | 54.73 |
| render/canvas2d-split | 13.09 | 0.00 | 0.00 | 0.00 | 0.00 | 0.0340 | 1.54 | 25.00 | 0.00 | 0.00 |
| render/webgl2 | 17.18 | 0.00 | 0.00 | 0.00 | 0.00 | 0.0370 | 1.68 | 25.00 | 0.00 | 0.00 |
| render/webgl1 | 18.62 | 0.00 | 0.00 | 0.00 | 0.00 | 0.0330 | 1.62 | 25.00 | 0.00 | 0.00 |
| render/webgpu | 123.4 | 0.00 | 0.00 | 0.00 | 0.00 | 0.0290 | 1.60 | 25.00 | 0.00 | 0.00 |

Machine load: calibration loop median 0.495 ms (min 0.445, max 0.790); host CPU busy median 49.1% (max 94.2%, includes the browser under test). Rounds over 1.25x the median calibration: 1, 2, 3, 4.

## workload="overlay", doc=256, zoom=8

| Variant | Iterations/trial | n | Median ms per iteration [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| render/canvas2d-current (baseline) | 12 | 100 | 0.748 [0.709, 0.767] | 0.925 [0.903, 0.939] | 0.0% |  |  |  |  |  |  |
| render/canvas2d-split | 12 | 100 | 0.563 [0.524, 0.612] | 0.774 [0.750, 0.854] | 0.0% | 0.752 [0.677, 0.880] | 0.836 [0.770, 0.948] | 0.0455 | 9/10 | +/-20.6% | **faster** |
| render/webgl2 | 12 | 100 | 0.528 [0.507, 0.555] | 0.764 [0.677, 0.799] | 0.0% | 0.706 [0.634, 0.816] | 0.826 [0.687, 0.869] | 0.00692 | 10/10 | +/-19.8% | **faster** |
| render/webgl1 | 12 | 100 | 0.519 [0.498, 0.539] | 0.676 [0.637, 0.713] | 0.0% | 0.694 [0.639, 0.770] | 0.731 [0.665, 0.783] | 0.00294 | 10/10 | +/-14.3% | **faster** |
| render/webgpu | 12 | 100 | 0.569 [0.522, 0.585] | 0.751 [0.692, 0.812] | 0.0% | 0.761 [0.694, 0.803] | 0.812 [0.738, 0.872] | 0.00330 | 10/10 | +/-11.0% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| render/canvas2d-current | 14.31 | 0.00 | 0.00 | 0.00 | 0.00 | 0.137 | 1.60 | 24.00 | 1.00 | 90.31 |
| render/canvas2d-split | 16.06 | 0.00 | 0.00 | 0.00 | 0.00 | 0.139 | 1.58 | 25.00 | 1.00 | 71.78 |
| render/webgl2 | 20.48 | 0.00 | 0.00 | 0.00 | 0.00 | 0.184 | 1.71 | 25.00 | 1.00 | 66.31 |
| render/webgl1 | 18.85 | 0.00 | 0.00 | 0.00 | 0.00 | 0.141 | 1.66 | 25.00 | 1.00 | 65.47 |
| render/webgpu | 130.4 | 0.00 | 0.00 | 0.00 | 0.00 | 0.143 | 1.63 | 25.00 | 1.00 | 71.66 |

Machine load: calibration loop median 0.465 ms (min 0.445, max 0.815); host CPU busy median 51.9% (max 64.2%, includes the browser under test). Rounds over 1.25x the median calibration: 7, 9.

## workload="overlay", doc=1024, zoom="fit"

| Variant | Iterations/trial | n | Median ms per iteration [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| render/canvas2d-current (baseline) | 8 | 100 | 1.94 [1.75, 2.18] | 2.89 [2.42, 3.05] | 0.0% |  |  |  |  |  |  |
| render/canvas2d-split | 8 | 100 | 0.544 [0.514, 0.578] | 0.821 [0.768, 0.907] | 5.0% | 0.280 [0.235, 0.346] | 0.284 [0.262, 0.341] | 0.00292 | 10/10 | +/-32.0% | **faster** |
| render/webgl2 | 8 | 100 | 0.565 [0.523, 0.630] | 0.886 [0.788, 1.01] | 2.0% | 0.291 [0.267, 0.333] | 0.306 [0.271, 0.387] | 0.00292 | 10/10 | +/-17.1% | **faster** |
| render/webgl1 | 8 | 100 | 0.584 [0.537, 0.633] | 1.07 [0.971, 1.17] | 6.0% | 0.301 [0.261, 0.351] | 0.372 [0.235, 0.512] | 0.00292 | 10/10 | +/-23.4% | **faster** |
| render/webgpu | 8 | 100 | 0.600 [0.551, 0.632] | 1.22 [0.956, 1.48] | 8.0% | 0.309 [0.269, 0.381] | 0.421 [0.312, 0.638] | 0.00292 | 10/10 | +/-28.3% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| render/canvas2d-current | 24.75 | 0.00 | 0.00 | 0.00 | 0.00 | 0.175 | 1.59 | 24.00 | 1.00 | 165.9 |
| render/canvas2d-split | 22.95 | 0.00 | 0.00 | 0.00 | 0.00 | 0.0450 | 1.56 | 25.00 | 0.00 | 0.00 |
| render/webgl2 | 28.75 | 0.00 | 0.00 | 0.00 | 0.00 | 0.0490 | 1.70 | 25.00 | 0.00 | 0.00 |
| render/webgl1 | 28.30 | 0.00 | 0.00 | 0.00 | 0.00 | 0.183 | 1.65 | 25.00 | 1.00 | 52.59 |
| render/webgpu | 166.1 | 0.00 | 0.00 | 0.00 | 0.00 | 0.174 | 1.62 | 25.00 | 1.00 | 51.74 |

Machine load: calibration loop median 0.525 ms (min 0.440, max 0.810); host CPU busy median 82.0% (max 94.3%, includes the browser under test). Rounds over 1.25x the median calibration: 5, 8, 9.

## workload="overlay", doc=1024, zoom=8

| Variant | Iterations/trial | n | Median ms per iteration [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| render/canvas2d-current (baseline) | 8 | 100 | 1.19 [0.978, 1.29] | 1.93 [1.59, 2.04] | 0.0% |  |  |  |  |  |  |
| render/canvas2d-split | 8 | 100 | 0.848 [0.792, 0.909] | 1.26 [1.10, 1.33] | 0.0% | 0.714 [0.627, 0.926] | 0.656 [0.523, 0.924] | 0.0455 | 9/10 | +/-32.1% | **faster** |
| render/webgl2 | 8 | 100 | 0.795 [0.733, 0.884] | 1.52 [1.49, 1.56] | 4.0% | 0.669 [0.579, 0.971] | 0.790 [0.676, 1.08] | 0.178 | 9/10 | +/-44.8% | **no significant difference** |
| render/webgl1 | 8 | 100 | 0.833 [0.764, 0.910] | 2.22 [1.18, 2.31] | 10.0% | 0.701 [0.591, 0.870] | 1.15 [0.725, 1.16] | 0.178 | 9/10 | +/-31.8% | **no significant difference** |
| render/webgpu | 8 | 100 | 0.822 [0.718, 0.903] | 1.14 [1.07, 1.15] | 0.0% | 0.692 [0.564, 0.854] | 0.591 [0.514, 0.786] | 0.113 | 10/10 | +/-34.5% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| render/canvas2d-current | 24.02 | 0.00 | 0.00 | 0.00 | 0.00 | 0.179 | 1.58 | 24.00 | 1.00 | 105.8 |
| render/canvas2d-split | 28.41 | 0.00 | 0.00 | 0.00 | 0.00 | 0.174 | 1.56 | 25.00 | 1.00 | 71.04 |
| render/webgl2 | 32.75 | 0.00 | 0.00 | 0.00 | 0.00 | 0.189 | 1.68 | 25.00 | 1.00 | 73.85 |
| render/webgl1 | 29.92 | 0.00 | 0.00 | 0.00 | 0.00 | 0.181 | 1.63 | 25.00 | 1.00 | 75.73 |
| render/webgpu | 177.0 | 0.00 | 0.00 | 0.00 | 0.00 | 0.165 | 1.60 | 25.00 | 1.00 | 75.13 |

Machine load: calibration loop median 0.700 ms (min 0.470, max 0.895); host CPU busy median 81.4% (max 96.6%, includes the browser under test). Rounds over 1.25x the median calibration: 7.

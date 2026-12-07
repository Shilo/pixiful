# Browser bench: ui-vp-backend

Real editor: Canvas 2D vs WebGL 2 vs WebGPU backend (stroke, overlay, pan, zoom, frame switch, open, init)

- Date: 2026-12-07T08:02:08.505Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 158.0.4370.61 (msedge), headless, GPU preset `hardware`, CPU throttle 1x, network none, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 7 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=1080, op="stroke"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/final/index.js (baseline) | 1 | 1260 | 0.430 [0.410, 0.445] | 1.25 [1.20, 1.34] | 4.5% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/final/index.js | 1 | 1260 | 0.520 [0.500, 0.540] | 1.31 [1.25, 1.43] | 2.4% | 1.21 [0.915, 1.53] | 1.05 [0.922, 1.23] | 1.00 | 3/7 | +/-44.6% | **no significant difference** |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/final/index.js | 1 | 1260 | 0.450 [0.425, 0.465] | 1.38 [1.31, 1.48] | 7.2% | 1.05 [0.790, 1.34] | 1.11 [0.908, 1.38] | 1.00 | 3/7 | +/-46.0% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/final/index.js | 167.4 | 1.00 | 50.00 | 0.0780 | 16.57 | 83.08 | 4.42 | 499.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/final/index.js | 173.8 | 1.00 | 50.00 | 0.166 | 15.46 | 86.53 | 4.56 | 501.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/final/index.js | 190.4 | 1.00 | 51.00 | 0.0740 | 15.06 | 84.09 | 4.73 | 501.0 | 0.00 | 0.00 |

Renderer used: ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/final/index.js: canvas2d; ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/final/index.js: webgl2; ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/final/index.js: webgpu.

Machine load: calibration loop median 0.445 ms (min 0.445, max 0.465); host CPU busy median 13.2% (max 16.6%, includes the browser under test).

## res=1080, op="overlay"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/final/index.js (baseline) | 1 | 1260 | 0.300 [0.290, 0.310] | 0.710 [0.690, 0.730] | 0.4% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/final/index.js | 1 | 1260 | 0.265 [0.255, 0.275] | 0.615 [0.605, 0.635] | 0.7% | 0.883 [0.738, 1.03] | 0.866 [0.817, 0.920] | 1.00 | 4/7 | +/-27.3% | **no significant difference** |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/final/index.js | 1 | 1260 | 0.240 [0.230, 0.250] | 0.620 [0.600, 0.635] | 4.6% | 0.800 [0.662, 1.00] | 0.873 [0.746, 0.971] | 0.774 | 5/7 | +/-34.4% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/final/index.js | 176.7 | 0.00 | 0.00 | 0.00 | 0.00 | 29.35 | 3.02 | 499.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/final/index.js | 169.6 | 0.00 | 0.00 | 0.00 | 0.00 | 23.65 | 3.03 | 501.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/final/index.js | 188.2 | 0.00 | 0.00 | 0.00 | 0.00 | 18.91 | 3.15 | 501.0 | 0.00 | 0.00 |

Renderer used: ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/final/index.js: canvas2d; ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/final/index.js: webgl2; ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/final/index.js: webgpu.

Machine load: calibration loop median 0.455 ms (min 0.445, max 0.580); host CPU busy median 14.0% (max 22.7%, includes the browser under test). Rounds over 1.25x the median calibration: 3.

## res=1080, op="pan"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/final/index.js (baseline) | 1 | 1260 | 0.270 [0.260, 0.275] | 0.750 [0.735, 0.765] | 1.5% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/final/index.js | 1 | 1260 | 0.280 [0.265, 0.288] | 0.670 [0.655, 0.695] | 1.2% | 1.04 [0.810, 1.24] | 0.893 [0.846, 1.00] | 1.00 | 3/7 | +/-35.5% | **no significant difference** |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/final/index.js | 1 | 1260 | 0.325 [0.320, 0.340] | 0.710 [0.695, 0.735] | 0.3% | 1.20 [1.05, 1.40] | 0.947 [0.904, 1.02] | 0.522 | 1/7 | +/-22.6% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/final/index.js | 167.6 | 0.00 | 0.00 | 0.00 | 0.00 | 28.56 | 3.04 | 499.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/final/index.js | 171.6 | 0.00 | 0.00 | 0.00 | 0.00 | 23.64 | 3.09 | 501.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/final/index.js | 219.7 | 0.00 | 0.00 | 0.00 | 0.00 | 28.37 | 3.20 | 501.0 | 0.00 | 0.00 |

Renderer used: ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/final/index.js: canvas2d; ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/final/index.js: webgl2; ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/final/index.js: webgpu.

Machine load: calibration loop median 0.445 ms (min 0.240, max 0.465); host CPU busy median 17.6% (max 24.2%, includes the browser under test).

## res=1080, op="zoom"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/final/index.js (baseline) | 1 | 1260 | 1.21 [1.15, 1.27] | 2.13 [2.09, 2.18] | 0.0% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/final/index.js | 1 | 1260 | 1.27 [1.21, 1.33] | 2.13 [2.08, 2.17] | 0.1% | 1.04 [0.705, 1.50] | 0.998 [0.948, 1.05] | 1.00 | 3/7 | +/-71.5% | **no significant difference** |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/final/index.js | 1 | 1260 | 1.33 [1.27, 1.37] | 2.13 [2.08, 2.18] | 0.0% | 1.10 [0.820, 1.59] | 0.998 [0.966, 1.05] | 1.00 | 3/7 | +/-60.3% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/final/index.js | 173.7 | 180.0 | 180.0 | 29.11 | 87.92 | 47.41 | 3.22 | 859.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/final/index.js | 173.1 | 180.0 | 180.0 | 28.53 | 87.16 | 41.67 | 3.24 | 861.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/final/index.js | 199.7 | 180.0 | 180.0 | 30.14 | 89.14 | 44.60 | 3.35 | 861.0 | 0.00 | 0.00 |

Renderer used: ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/final/index.js: canvas2d; ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/final/index.js: webgl2; ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/final/index.js: webgpu.

Machine load: calibration loop median 0.445 ms (min 0.440, max 0.530); host CPU busy median 15.7% (max 21.2%, includes the browser under test).

## res=2160, op="stroke"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/final/index.js (baseline) | 1 | 1260 | 0.785 [0.755, 0.820] | 2.09 [2.00, 2.20] | 1.8% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/final/index.js | 1 | 1260 | 0.625 [0.605, 0.655] | 1.69 [1.61, 1.76] | 1.3% | 0.796 [0.634, 1.00] | 0.808 [0.728, 0.866] | 1.00 | 5/7 | +/-38.8% | **no significant difference** |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/final/index.js | 1 | 1260 | 0.683 [0.660, 0.708] | 1.89 [1.84, 2.00] | 1.9% | 0.869 [0.812, 0.930] | 0.909 [0.866, 0.962] | 0.477 | 7/7 | +/-10.2% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/final/index.js | 187.5 | 1.00 | 51.00 | 0.178 | 21.00 | 183.4 | 3.35 | 499.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/final/index.js | 189.9 | 1.00 | 51.00 | 0.0910 | 17.44 | 157.5 | 3.44 | 501.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/final/index.js | 230.1 | 1.00 | 51.00 | 0.161 | 15.47 | 144.5 | 3.52 | 501.0 | 0.00 | 0.00 |

Renderer used: ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/final/index.js: canvas2d; ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/final/index.js: webgl2; ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/final/index.js: webgpu.

Machine load: calibration loop median 0.470 ms (min 0.445, max 0.870); host CPU busy median 14.4% (max 19.2%, includes the browser under test). Rounds over 1.25x the median calibration: 3, 7.

## res=2160, op="overlay"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/final/index.js (baseline) | 1 | 1260 | 0.270 [0.260, 0.280] | 0.750 [0.735, 0.770] | 1.8% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/final/index.js | 1 | 1260 | 0.285 [0.270, 0.290] | 0.655 [0.635, 0.670] | 1.0% | 1.06 [0.898, 1.17] | 0.873 [0.834, 0.908] | 1.00 | 3/7 | +/-21.0% | **no significant difference** |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/final/index.js | 1 | 1260 | 0.265 [0.255, 0.275] | 0.640 [0.630, 0.665] | 0.6% | 0.981 [0.733, 1.18] | 0.853 [0.806, 0.899] | 1.00 | 3/7 | +/-40.5% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/final/index.js | 189.9 | 0.00 | 0.00 | 0.00 | 0.00 | 31.12 | 3.04 | 499.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/final/index.js | 186.4 | 0.00 | 0.00 | 0.00 | 0.00 | 24.30 | 3.09 | 501.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/final/index.js | 240.7 | 0.00 | 0.00 | 0.00 | 0.00 | 25.31 | 3.16 | 501.0 | 0.00 | 0.00 |

Renderer used: ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/final/index.js: canvas2d; ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/final/index.js: webgl2; ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/final/index.js: webgpu.

Machine load: calibration loop median 0.450 ms (min 0.445, max 0.730); host CPU busy median 16.8% (max 20.9%, includes the browser under test). Rounds over 1.25x the median calibration: 3.

## res=2160, op="pan"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/final/index.js (baseline) | 1 | 1260 | 0.282 [0.270, 0.295] | 0.765 [0.750, 0.785] | 1.3% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/final/index.js | 1 | 1260 | 0.290 [0.280, 0.295] | 0.665 [0.655, 0.685] | 0.2% | 1.03 [0.821, 1.16] | 0.869 [0.833, 0.910] | 1.00 | 4/7 | +/-28.0% | **no significant difference** |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/final/index.js | 1 | 1260 | 0.275 [0.265, 0.285] | 0.685 [0.670, 0.700] | 0.5% | 0.973 [0.714, 1.22] | 0.895 [0.827, 0.932] | 1.00 | 4/7 | +/-46.6% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/final/index.js | 189.4 | 0.00 | 0.00 | 0.00 | 0.00 | 32.45 | 3.10 | 499.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/final/index.js | 194.0 | 0.00 | 0.00 | 0.00 | 0.00 | 26.20 | 3.15 | 501.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/final/index.js | 229.2 | 0.00 | 0.00 | 0.00 | 0.00 | 26.35 | 3.22 | 501.0 | 0.00 | 0.00 |

Renderer used: ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/final/index.js: canvas2d; ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/final/index.js: webgl2; ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/final/index.js: webgpu.

Machine load: calibration loop median 0.455 ms (min 0.445, max 0.575); host CPU busy median 17.9% (max 21.4%, includes the browser under test). Rounds over 1.25x the median calibration: 1.

## res=2160, op="zoom"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/final/index.js (baseline) | 1 | 1260 | 0.865 [0.835, 0.907] | 2.06 [1.99, 2.12] | 0.4% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/final/index.js | 1 | 1260 | 1.16 [1.12, 1.21] | 2.12 [2.06, 2.17] | 0.2% | 1.34 [0.855, 1.82] | 1.03 [0.945, 1.23] | 1.00 | 2/7 | +/-71.8% | **no significant difference** |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/final/index.js | 1 | 1260 | 1.01 [0.968, 1.05] | 2.08 [2.04, 2.14] | 0.4% | 1.17 [0.867, 1.44] | 1.01 [0.945, 1.19] | 1.00 | 3/7 | +/-43.9% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/final/index.js | 184.1 | 180.0 | 180.0 | 22.05 | 60.05 | 37.11 | 3.25 | 859.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/final/index.js | 190.9 | 180.0 | 180.0 | 28.00 | 85.40 | 42.98 | 3.30 | 861.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/final/index.js | 257.3 | 180.0 | 180.0 | 26.95 | 76.44 | 39.60 | 3.37 | 861.0 | 0.00 | 0.00 |

Renderer used: ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/final/index.js: canvas2d; ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/final/index.js: webgl2; ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/final/index.js: webgpu.

Machine load: calibration loop median 0.460 ms (min 0.445, max 0.660); host CPU busy median 21.5% (max 29.8%, includes the browser under test). Rounds over 1.25x the median calibration: 4.

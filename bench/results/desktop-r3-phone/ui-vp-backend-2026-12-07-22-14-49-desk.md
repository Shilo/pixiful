# Browser bench: ui-vp-backend

Real editor: Canvas 2D vs WebGL 2 vs WebGPU backend (stroke, overlay, pan, zoom, frame switch, open, init)

- Date: 2026-12-07T22:14:49.297Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 1x, network none, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 4 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=2160, op="stroke"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r3-tip0/index.js (baseline) | 1 | 720 | 0.380 [0.375, 0.390] | 0.782 [0.731, 0.870] | 3.9% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r3-phone/index.js | 1 | 720 | 0.385 [0.370, 0.390] | 0.736 [0.670, 0.820] | 2.2% | 1.01 [0.962, 1.04] | 0.941 [0.810, 1.08] | 0.682 | 2/4 | +/-5.8% | **no significant difference** (unclustered) |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r3-tip0/index.js | 208.0 | 1.00 | 48.00 | 0.0570 | 10.64 | 69.63 | 4.28 | 505.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r3-phone/index.js | 242.4 | 1.00 | 48.00 | 0.0560 | 10.45 | 73.02 | 3.69 | 505.0 | 0.00 | 0.00 |

Renderer used: ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r3-tip0/index.js: webgl2; ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r3-phone/index.js: webgl2.

Machine load: calibration loop median 0.715 ms (min 0.445, max 0.775); host CPU busy median 53.6% (max 62.2%, includes the browser under test).

## res=2160, op="pan"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r3-tip0/index.js (baseline) | 1 | 720 | 0.175 [0.175, 0.180] | 0.270 [0.265, 0.275] | 0.8% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r3-phone/index.js | 1 | 720 | 0.180 [0.175, 0.180] | 0.285 [0.280, 0.295] | 1.3% | 1.03 [0.972, 1.03] | 1.06 [1.02, 1.10] | 0.682 | 2/4 | +/-4.1% | **equivalent** (unclustered) |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r3-tip0/index.js | 262.0 | 0.00 | 0.00 | 0.00 | 0.00 | 14.98 | 3.13 | 505.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r3-phone/index.js | 264.1 | 0.00 | 0.00 | 0.00 | 0.00 | 15.48 | 3.10 | 505.0 | 0.00 | 0.00 |

Renderer used: ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r3-tip0/index.js: webgl2; ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r3-phone/index.js: webgl2.

Machine load: calibration loop median 0.505 ms (min 0.450, max 0.750); host CPU busy median 69.8% (max 81.8%, includes the browser under test). Rounds over 1.25x the median calibration: 2.

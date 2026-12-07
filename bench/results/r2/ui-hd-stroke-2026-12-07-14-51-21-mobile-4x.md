# Browser bench: ui-hd-stroke

HD pencil strokes, 120 rAF-paced moves, full-coverage 1920x1080 / 3840x2160 document, 1 and 8 layers

- Date: 2026-12-07T14:51:21.286Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 4x, network none, viewport 390x844 @ dpr 3, touch screen
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 7 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 2 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=1080, layers=8, pointer="touch"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-stroke?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 1680 | 0.390 [0.390, 0.390] | 0.765 [0.625, 0.795] | 38.2% |  |  |  |  |  |  |
| ui/hd-stroke?lib=/bench/browser/builds/final/index.js | 1 | 1680 | 0.410 [0.410, 0.410] | 0.836 [0.820, 1.00] | 4.8% | 1.05 [1.03, 1.18] | 1.09 [0.975, 1.83] | 0.00790 | 0/7 | +/-10.5% | **slower** |
| ui/hd-stroke?lib=/bench/browser/builds/r2/index.js | 1 | 1680 | 0.405 [0.400, 0.405] | 0.825 [0.810, 0.851] | 4.3% | 1.04 [1.01, 1.06] | 1.08 [0.988, 1.57] | 0.0505 | 0/7 | +/-3.5% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-stroke?lib=/bench/browser/builds/ca0823c/index.js | 1864.8 | 42.00 | 91.00 | 10.24 | 63.69 | 348.7 | 3.12 | 627.0 | 0.00 | 0.00 |
| ui/hd-stroke?lib=/bench/browser/builds/final/index.js | 1295.8 | 0.00 | 16.00 | 0.00 | 29.21 | 249.0 | 3.62 | 627.0 | 0.00 | 0.00 |
| ui/hd-stroke?lib=/bench/browser/builds/r2/index.js | 1302.0 | 0.00 | 20.00 | 0.00 | 25.99 | 234.7 | 3.50 | 627.0 | 0.00 | 0.00 |

Renderer used: ui/hd-stroke?lib=/bench/browser/builds/ca0823c/index.js: unset; ui/hd-stroke?lib=/bench/browser/builds/final/index.js: webgl2; ui/hd-stroke?lib=/bench/browser/builds/r2/index.js: webgl2.

Machine load: calibration loop median 1.00 ms (min 1.00, max 1.18); host CPU busy median 25.4% (max 81.9%, includes the browser under test).

## res=2160, layers=8, pointer="touch"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-stroke?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 1680 | 0.400 [0.400, 0.400] | 0.830 [0.805, 1.00] | 5.2% |  |  |  |  |  |  |
| ui/hd-stroke?lib=/bench/browser/builds/final/index.js | 1 | 1680 | 0.570 [0.570, 0.575] | 1.04 [1.01, 1.21] | 8.0% | 1.43 [1.41, 1.44] | 1.25 [1.01, 1.52] | 0.00790 | 0/7 | +/-1.8% | **slower** |
| ui/hd-stroke?lib=/bench/browser/builds/r2/index.js | 1 | 1680 | 0.425 [0.420, 0.430] | 0.820 [0.805, 0.970] | 4.3% | 1.06 [1.03, 1.17] | 0.988 [0.688, 1.06] | 0.00790 | 0/7 | +/-9.6% | **slower** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-stroke?lib=/bench/browser/builds/ca0823c/index.js | 6728.2 | 42.00 | 90.00 | 11.21 | 72.77 | 690.2 | 4.16 | 615.0 | 0.00 | 0.00 |
| ui/hd-stroke?lib=/bench/browser/builds/final/index.js | 3872.6 | 0.00 | 15.00 | 0.00 | 24.31 | 350.7 | 3.88 | 627.0 | 0.00 | 0.00 |
| ui/hd-stroke?lib=/bench/browser/builds/r2/index.js | 3862.6 | 0.00 | 22.00 | 0.00 | 28.03 | 332.8 | 4.29 | 627.0 | 0.00 | 0.00 |

Renderer used: ui/hd-stroke?lib=/bench/browser/builds/ca0823c/index.js: unset; ui/hd-stroke?lib=/bench/browser/builds/final/index.js: webgl2; ui/hd-stroke?lib=/bench/browser/builds/r2/index.js: webgl2.

Machine load: calibration loop median 1.01 ms (min 1.00, max 1.38); host CPU busy median 30.3% (max 36.4%, includes the browser under test). Rounds over 1.25x the median calibration: 1.

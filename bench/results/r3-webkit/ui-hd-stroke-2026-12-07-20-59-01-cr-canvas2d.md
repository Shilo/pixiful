# Browser bench: ui-hd-stroke

HD pencil strokes, 120 rAF-paced moves, full-coverage 1920x1080 / 3840x2160 document, 1 and 8 layers

- Date: 2026-12-07T20:59:01.823Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 1x, network none, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 7 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 2 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=1080, layers=8

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-stroke?lib=/bench/browser/builds/r2-defer/index.js&renderer=canvas2d (baseline) | 1 | 1680 | 0.105 [0.105, 0.110] | 0.250 [0.220, 0.270] | 6.6% |  |  |  |  |  |  |
| ui/hd-stroke?lib=/bench/browser/builds/r3-webkit/index.js&renderer=canvas2d | 1 | 1680 | 0.115 [0.110, 0.120] | 0.270 [0.265, 0.280] | 9.6% | 1.10 [1.00, 1.19] | 1.08 [0.982, 1.32] | 0.219 | 1/7 | +/-13.3% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-stroke?lib=/bench/browser/builds/r2-defer/index.js&renderer=canvas2d | 369.0 | 0.00 | 26.00 | 0.00 | 8.13 | 73.18 | 4.17 | 626.0 | 0.00 | 0.00 |
| ui/hd-stroke?lib=/bench/browser/builds/r3-webkit/index.js&renderer=canvas2d | 410.9 | 0.00 | 26.00 | 0.00 | 10.96 | 81.45 | 3.69 | 626.0 | 0.00 | 0.00 |

Renderer used: ui/hd-stroke?lib=/bench/browser/builds/r2-defer/index.js&renderer=canvas2d: canvas2d; ui/hd-stroke?lib=/bench/browser/builds/r3-webkit/index.js&renderer=canvas2d: canvas2d.

Machine load: calibration loop median 0.460 ms (min 0.445, max 0.750); host CPU busy median 44.8% (max 76.0%, includes the browser under test). Rounds over 1.25x the median calibration: 1, 3.

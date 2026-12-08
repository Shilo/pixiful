# Browser bench: ui-hd-stroke

HD pencil strokes, 120 rAF-paced moves, full-coverage 1920x1080 / 3840x2160 document, 1 and 8 layers

- Date: 2026-12-08T02:30:43.162Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: firefox 159.0, headless, GPU preset `default`, CPU throttle 1x, network none, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce GTX 980 Direct3D11 vs_5_0 ps_5_0), or similar; WebGPU: no adapter
- Timer: cross-origin isolated true, resolution 20.00 us
- Design: 6 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 2 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=2160, layers=8

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-stroke?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 1440 | 0.220 [0.200, 0.220] | 0.560 [0.540, 0.620] | 9.9% |  |  |  |  |  |  |
| ui/hd-stroke?lib=/bench/browser/builds/tip-final/index.js | 1 | 1440 | 0.280 [0.280, 0.280] | 0.640 [0.600, 0.660] | 7.3% | 1.27 [1.25, 1.40] | 1.14 [1.03, 1.19] | 0.00861 | 0/6 | +/-8.4% | **slower** |

Renderer used: ui/hd-stroke?lib=/bench/browser/builds/ca0823c/index.js: unset; ui/hd-stroke?lib=/bench/browser/builds/tip-final/index.js: webgl2.

Machine load: calibration loop median 0.980 ms (min 0.980, max 1.00); host CPU busy median 27.9% (max 42.1%, includes the browser under test).

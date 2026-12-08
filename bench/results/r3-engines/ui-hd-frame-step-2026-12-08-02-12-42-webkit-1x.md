# Browser bench: ui-hd-frame-step

HD frame step through 4 full-coverage frames, 1 layer

- Date: 2026-12-08T02:12:42.062Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: webkit 27.2, headless, GPU preset `default`, CPU throttle 1x, network none, viewport 1440x900 @ dpr 1
- WebGL2: Apple GPU; WebGPU: unavailable
- Timer: cross-origin isolated true, resolution 20.00 us
- Design: 6 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 2 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=2160, frames=4, layers=1, gap=400

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-frame-step?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 8 | 96 | 109.5 [108.6, 121.8] | 165.0 [154.0, 183.6] | 14.6% |  |  |  |  |  |  |
| ui/hd-frame-step?lib=/bench/browser/builds/r3-perf/index.js | 8 | 96 | 61.53 [61.18, 62.22] | 78.83 [77.52, 86.20] | 14.6% | 0.562 [0.455, 0.570] | 0.478 [0.360, 0.645] | 0.00507 | 6/6 | +/-17.5% | **faster** |

Renderer used: ui/hd-frame-step?lib=/bench/browser/builds/ca0823c/index.js: unset; ui/hd-frame-step?lib=/bench/browser/builds/r3-perf/index.js: webgl2.

Machine load: calibration loop median 1.24 ms (min 1.00, max 1.78); host CPU busy median 33.6% (max 39.8%, includes the browser under test). Rounds over 1.25x the median calibration: 5.

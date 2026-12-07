# Browser bench: load-mount-cold

L2 embedded element cold mount (reference network) to first pencil input, 256x256

- Date: 2026-12-07T19:53:35.738Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: webkit 27.2, headless, GPU preset `default`, CPU throttle 1x, network reference, viewport 1280x800 @ dpr 1
- WebGL2: Apple GPU; WebGPU: unavailable
- Timer: cross-origin isolated true, resolution 20.00 us
- Design: 10 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## size=256

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/mount-cold?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 30 | 124.1 [123.3, 124.9] | 147.1 [125.1, 154.3] | 10.0% |  |  |  |  |  |  |
| load/mount-cold?lib=/bench/browser/builds/r2-defer/index.js | 1 | 30 | 140.8 [139.4, 155.5] | 325.7 [173.1, 435.2] | 16.7% | 1.13 [1.12, 1.26] | 2.21 [1.30, 3.31] | 0.00848 | 1/10 | +/-8.4% | **slower** |
| load/mount-cold?lib=/bench/browser/builds/r3-b/index.js | 1 | 30 | 124.2 [123.3, 131.9] | 163.8 [139.8, 296.0] | 6.7% | 1.00 [0.993, 1.11] | 1.11 [0.907, 2.23] | 1.00 | 6/10 | +/-8.4% | **no significant difference** |
| load/mount-cold?lib=/bench/browser/builds/r3-c/index.js | 1 | 30 | 124.6 [123.5, 125.4] | 168.4 [139.8, 170.3] | 16.7% | 1.00 [0.993, 1.02] | 1.14 [1.00, 1.35] | 1.00 | 4/10 | +/-1.6% | **equivalent** |

Renderer used: load/mount-cold?lib=/bench/browser/builds/ca0823c/index.js: unset; load/mount-cold?lib=/bench/browser/builds/r2-defer/index.js: webgl2; load/mount-cold?lib=/bench/browser/builds/r3-b/index.js: webgl2; load/mount-cold?lib=/bench/browser/builds/r3-c/index.js: webgl2.

Machine load: calibration loop median 1.00 ms (min 0.980, max 1.72); host CPU busy median 27.4% (max 53.6%, includes the browser under test). Rounds over 1.25x the median calibration: 7, 8, 9.

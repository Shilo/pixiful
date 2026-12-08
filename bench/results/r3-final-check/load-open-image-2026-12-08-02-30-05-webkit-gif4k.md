# Browser bench: load-open-image

L3 open an image file to the first complete frame

- Date: 2026-12-08T02:30:05.011Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: webkit 27.2, headless, GPU preset `default`, CPU throttle 1x (setup at 1x), network none, viewport 1440x900 @ dpr 1
- WebGL2: Apple GPU; WebGPU: unavailable
- Timer: cross-origin isolated true, resolution 20.00 us
- Design: 6 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## format="gif", res=2160

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/open-image?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 18 | 217.4 [216.0, 218.7] | 233.5 [220.9, 235.2] | 33.3% |  |  |  |  |  |  |
| load/open-image?lib=/bench/browser/builds/tip-final/index.js | 1 | 18 | 219.0 [218.4, 233.7] | 298.3 [240.1, 307.7] | 22.2% | 1.01 [1.00, 1.06] | 1.28 [1.13, 1.34] | 0.0453 | 1/6 | +/-4.1% | **slower** |

Renderer used: load/open-image?lib=/bench/browser/builds/ca0823c/index.js: unset; load/open-image?lib=/bench/browser/builds/tip-final/index.js: webgl2.

Machine load: calibration loop median 1.04 ms (min 0.980, max 1.88); host CPU busy median 26.4% (max 31.8%, includes the browser under test). Rounds over 1.25x the median calibration: 2, 4.

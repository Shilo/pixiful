# Browser bench: load-mount-cold

L2 embedded element cold mount (reference network) to first pencil input, 256x256

- Date: 2026-12-07T16:56:33.652Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: webkit 27.2, headless, GPU preset `default`, CPU throttle 1x, network reference, viewport 1280x800 @ dpr 1
- WebGL2: Apple GPU; WebGPU: unavailable
- Timer: cross-origin isolated true, resolution 20.00 us
- Design: 10 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## size=256

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/mount-cold?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 30 | 123.9 [123.3, 124.8] | 146.8 [125.0, 155.6] | 10.0% |  |  |  |  |  |  |
| load/mount-cold?lib=/bench/browser/builds/r2/index.js | 1 | 30 | 186.7 [171.4, 192.8] | 209.7 [201.7, 217.0] | 0.0% | 1.51 [1.37, 1.58] | 1.43 [1.34, 1.68] | 0.000365 | 0/10 | +/-10.7% | **slower** |
| load/mount-cold?lib=/bench/browser/builds/r2-defer/index.js | 1 | 30 | 202.2 [188.7, 205.6] | 245.1 [219.5, 254.0] | 0.0% | 1.63 [1.51, 1.66] | 1.67 [1.43, 2.02] | 0.000365 | 0/10 | +/-7.0% | **slower** |

Renderer used: load/mount-cold?lib=/bench/browser/builds/ca0823c/index.js: unset; load/mount-cold?lib=/bench/browser/builds/r2/index.js: webgl2; load/mount-cold?lib=/bench/browser/builds/r2-defer/index.js: webgl2.

Machine load: calibration loop median 1.00 ms (min 0.980, max 2.66); host CPU busy median 29.4% (max 44.2%, includes the browser under test). Rounds over 1.25x the median calibration: 2, 3, 8.

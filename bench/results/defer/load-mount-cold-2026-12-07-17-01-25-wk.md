# Browser bench: load-mount-cold

L2 embedded element cold mount (reference network) to first pencil input, 256x256

- Date: 2026-12-07T17:01:25.101Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: webkit 27.2, headless, GPU preset `default`, CPU throttle 1x, network reference, viewport 1280x800 @ dpr 1
- WebGL2: Apple GPU; WebGPU: unavailable
- Timer: cross-origin isolated true, resolution 20.00 us
- Design: 10 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## size=256

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/mount-cold?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 30 | 124.8 [124.3, 126.2] | 155.0 [140.4, 156.1] | 0.0% |  |  |  |  |  |  |
| load/mount-cold?lib=/bench/browser/builds/r2/index.js | 1 | 30 | 186.5 [171.0, 189.0] | 219.2 [204.4, 231.3] | 0.0% | 1.49 [1.37, 1.51] | 1.41 [1.37, 1.56] | 0.000365 | 0/10 | +/-7.2% | **slower** |
| load/mount-cold?lib=/bench/browser/builds/r2-defer/index.js | 1 | 30 | 153.3 [140.3, 155.0] | 180.3 [158.5, 187.3] | 6.7% | 1.23 [1.13, 1.25] | 1.16 [1.05, 1.33] | 0.00101 | 0/10 | +/-7.6% | **slower** |

Renderer used: load/mount-cold?lib=/bench/browser/builds/ca0823c/index.js: unset; load/mount-cold?lib=/bench/browser/builds/r2/index.js: webgl2; load/mount-cold?lib=/bench/browser/builds/r2-defer/index.js: webgl2.

Machine load: calibration loop median 1.44 ms (min 0.980, max 1.96); host CPU busy median 22.0% (max 36.6%, includes the browser under test). Rounds over 1.25x the median calibration: 6, 10.

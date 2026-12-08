# Browser bench: load-mount-cold

L2 embedded element cold mount (reference network) to first pencil input, 256x256

- Date: 2026-12-08T00:01:31.992Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: webkit 27.2, headless, GPU preset `default`, CPU throttle 1x, network none, viewport 1280x800 @ dpr 1
- WebGL2: Apple GPU; WebGPU: unavailable
- Timer: cross-origin isolated true, resolution 20.00 us
- Design: 10 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## size=256

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/mount-cold?lib=/bench/browser/builds/r2-defer/index.js (baseline) | 1 | 30 | 180.3 [171.7, 187.8] | 254.4 [203.0, 503.0] | 6.7% |  |  |  |  |  |  |
| load/mount-cold?lib=/bench/browser/builds/r3-pre/index.js | 1 | 30 | 142.4 [139.3, 163.8] | 227.4 [178.1, 419.2] | 6.7% | 0.790 [0.743, 0.889] | 0.894 [0.438, 1.99] | 0.0108 | 10/10 | +/-13.7% | **faster** |
| load/mount-cold?lib=/bench/browser/builds/r3-tip/index.js | 1 | 30 | 143.8 [139.5, 159.2] | 210.8 [185.1, 246.1] | 0.0% | 0.798 [0.750, 0.870] | 0.829 [0.431, 1.14] | 0.0108 | 10/10 | +/-11.1% | **faster** |
| load/mount-cold?lib=/bench/browser/builds/r3-c2d/index.js | 1 | 30 | 156.3 [143.1, 164.3] | 859.6 [218.3, 1229.6] | 16.7% | 0.867 [0.772, 0.945] | 3.38 [0.929, 3.44] | 0.0140 | 8/10 | +/-15.6% | **faster** |

Renderer used: load/mount-cold?lib=/bench/browser/builds/r2-defer/index.js: webgl2; load/mount-cold?lib=/bench/browser/builds/r3-pre/index.js: webgl2; load/mount-cold?lib=/bench/browser/builds/r3-tip/index.js: webgl2; load/mount-cold?lib=/bench/browser/builds/r3-c2d/index.js: webgl2.

Machine load: calibration loop median 1.28 ms (min 1.00, max 1.60); host CPU busy median 81.7% (max 96.0%, includes the browser under test).

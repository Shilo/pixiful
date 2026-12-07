# Browser bench: load-mount-cold

L2 embedded element cold mount (reference network) to first pencil input, 256x256

- Date: 2026-12-07T20:46:59.341Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: webkit 27.2, headless, GPU preset `default`, CPU throttle 1x, network reference, viewport 1280x800 @ dpr 1
- WebGL2: Apple GPU; WebGPU: unavailable
- Timer: cross-origin isolated true, resolution 20.00 us
- Design: 10 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## size=256

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/mount-cold?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 30 | 123.8 [123.3, 124.6] | 132.3 [125.4, 140.4] | 6.7% |  |  |  |  |  |  |
| load/mount-cold?lib=/bench/browser/builds/r2-defer/index.js | 1 | 30 | 153.4 [140.4, 154.7] | 164.4 [156.1, 171.8] | 0.0% | 1.24 [1.13, 1.25] | 1.24 [1.12, 1.36] | 0.00202 | 0/10 | +/-7.3% | **slower** |
| load/mount-cold?lib=/bench/browser/builds/r3-webkit/index.js | 1 | 30 | 124.5 [124.1, 130.8] | 148.1 [139.9, 155.5] | 0.0% | 1.01 [0.999, 1.11] | 1.12 [1.00, 1.23] | 0.273 | 1/10 | +/-7.9% | **no significant difference** |

Renderer used: load/mount-cold?lib=/bench/browser/builds/ca0823c/index.js: unset; load/mount-cold?lib=/bench/browser/builds/r2-defer/index.js: webgl2; load/mount-cold?lib=/bench/browser/builds/r3-webkit/index.js: webgl2.

Machine load: calibration loop median 1.00 ms (min 0.980, max 1.90); host CPU busy median 37.5% (max 73.5%, includes the browser under test). Rounds over 1.25x the median calibration: 2, 6, 8.

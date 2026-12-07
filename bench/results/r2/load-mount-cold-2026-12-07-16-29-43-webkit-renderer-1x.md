# Browser bench: load-mount-cold

L2 embedded element cold mount (reference network) to first pencil input, 256x256

- Date: 2026-12-07T16:29:43.997Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: webkit 27.2, headless, GPU preset `default`, CPU throttle 1x, network reference, viewport 1280x800 @ dpr 1
- WebGL2: Apple GPU; WebGPU: unavailable
- Timer: cross-origin isolated true, resolution 20.00 us
- Design: 6 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## size=256

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/mount-cold?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 18 | 124.2 [123.9, 124.6] | 141.8 [125.1, 155.6] | 27.8% |  |  |  |  |  |  |
| load/mount-cold?lib=/bench/browser/builds/r2/index.js | 1 | 18 | 172.4 [170.1, 186.9] | 237.2 [189.8, 356.4] | 11.1% | 1.39 [1.37, 1.50] | 1.67 [1.31, 2.86] | 0.0100 | 0/6 | +/-7.0% | **slower** |
| load/mount-cold?renderer=canvas2d&lib=/bench/browser/builds/r2/index.js | 1 | 18 | 140.0 [138.8, 141.0] | 155.1 [141.9, 156.9] | 16.7% | 1.13 [1.11, 1.14] | 1.09 [1.01, 1.24] | 0.0100 | 0/6 | +/-1.9% | **slower** |

Renderer used: load/mount-cold?lib=/bench/browser/builds/ca0823c/index.js: unset; load/mount-cold?lib=/bench/browser/builds/r2/index.js: webgl2; load/mount-cold?renderer=canvas2d&lib=/bench/browser/builds/r2/index.js: canvas2d.

Machine load: calibration loop median 1.02 ms (min 0.980, max 1.48); host CPU busy median 22.1% (max 32.2%, includes the browser under test). Rounds over 1.25x the median calibration: 1, 6.

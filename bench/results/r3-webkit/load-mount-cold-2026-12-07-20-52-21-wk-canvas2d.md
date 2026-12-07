# Browser bench: load-mount-cold

L2 embedded element cold mount (reference network) to first pencil input, 256x256

- Date: 2026-12-07T20:52:21.274Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: webkit 27.2, headless, GPU preset `default`, CPU throttle 1x, network reference, viewport 1280x800 @ dpr 1
- WebGL2: Apple GPU; WebGPU: unavailable
- Timer: cross-origin isolated true, resolution 20.00 us
- Design: 8 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## size=64

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/mount-cold?lib=/bench/browser/builds/r2-defer/index.js&renderer=canvas2d (baseline) | 1 | 24 | 156.8 [148.2, 170.9] | 199.7 [171.5, 259.7] | 4.2% |  |  |  |  |  |  |
| load/mount-cold?lib=/bench/browser/builds/r3-webkit/index.js&renderer=canvas2d | 1 | 24 | 140.9 [138.6, 153.6] | 175.8 [156.4, 292.4] | 4.2% | 0.899 [0.827, 0.919] | 0.880 [0.824, 1.13] | 0.256 | 7/8 | +/-7.8% | **no significant difference** |

Renderer used: load/mount-cold?lib=/bench/browser/builds/r2-defer/index.js&renderer=canvas2d: canvas2d; load/mount-cold?lib=/bench/browser/builds/r3-webkit/index.js&renderer=canvas2d: canvas2d.

Machine load: calibration loop median 1.24 ms (min 1.00, max 1.56); host CPU busy median 51.5% (max 74.9%, includes the browser under test). Rounds over 1.25x the median calibration: 8.

## size=256

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/mount-cold?lib=/bench/browser/builds/r2-defer/index.js&renderer=canvas2d (baseline) | 1 | 24 | 140.8 [139.1, 154.8] | 170.4 [156.4, 171.3] | 0.0% |  |  |  |  |  |  |
| load/mount-cold?lib=/bench/browser/builds/r3-webkit/index.js&renderer=canvas2d | 1 | 24 | 124.4 [124.1, 132.5] | 153.4 [140.1, 172.0] | 4.2% | 0.884 [0.801, 0.986] | 0.901 [0.837, 1.00] | 0.256 | 7/8 | +/-16.1% | **no significant difference** |

Renderer used: load/mount-cold?lib=/bench/browser/builds/r2-defer/index.js&renderer=canvas2d: canvas2d; load/mount-cold?lib=/bench/browser/builds/r3-webkit/index.js&renderer=canvas2d: canvas2d.

Machine load: calibration loop median 1.02 ms (min 0.980, max 1.54); host CPU busy median 58.0% (max 77.4%, includes the browser under test). Rounds over 1.25x the median calibration: 3, 4.

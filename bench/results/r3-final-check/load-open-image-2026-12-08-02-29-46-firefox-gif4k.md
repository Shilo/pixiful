# Browser bench: load-open-image

L3 open an image file to the first complete frame

- Date: 2026-12-08T02:29:46.097Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: firefox 159.0, headless, GPU preset `default`, CPU throttle 1x (setup at 1x), network none, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce GTX 980 Direct3D11 vs_5_0 ps_5_0), or similar; WebGPU: no adapter
- Timer: cross-origin isolated true, resolution 20.00 us
- Design: 6 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## format="gif", res=2160

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/open-image?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 18 | 111.1 [109.8, 111.8] | 115.1 [112.1, 115.2] | 5.6% |  |  |  |  |  |  |
| load/open-image?lib=/bench/browser/builds/tip-final/index.js | 1 | 18 | 98.25 [95.06, 108.2] | 113.3 [108.5, 115.4] | 0.0% | 0.884 [0.853, 0.984] | 0.984 [0.966, 1.00] | 0.0776 | 6/6 | +/-10.8% | **no significant difference** |

Renderer used: load/open-image?lib=/bench/browser/builds/ca0823c/index.js: unset; load/open-image?lib=/bench/browser/builds/tip-final/index.js: webgl2.

Machine load: calibration loop median 0.980 ms (min 0.980, max 0.980); host CPU busy median 25.7% (max 39.0%, includes the browser under test).

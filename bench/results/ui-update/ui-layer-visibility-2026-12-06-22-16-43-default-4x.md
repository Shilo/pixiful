# Browser bench: ui-layer-visibility

B4 toggle layer visibility (eye click), 64x64 x 32 layers

- Date: 2026-12-06T22:16:43.196Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `default`, CPU throttle 4x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver); WebGPU: no adapter
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 10 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 4 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## default parameters

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/layer-visibility?lib=/bench/browser/builds/integ/index.js (baseline) | 16 | 640 | 3.06 [3.02, 3.21] | 26.71 [18.23, 32.02] | 10.5% |  |  |  |  |  |  |
| ui/layer-visibility?lib=/bench/browser/builds/ca0823c/index.js | 16 | 640 | 31.52 [30.35, 32.69] | 61.10 [56.32, 64.29] | 0.5% | 10.31 [8.70, 11.52] | 2.29 [1.63, 9.10] | 0.000365 | 0/10 | +/-22.2% | **slower** |
| ui/layer-visibility?lib=/bench/browser/builds/ui-c/index.js | 16 | 640 | 2.19 [2.04, 2.21] | 5.78 [4.68, 22.62] | 8.3% | 0.715 [0.601, 0.791] | 0.216 [0.149, 0.986] | 0.000365 | 10/10 | +/-21.7% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/layer-visibility?lib=/bench/browser/builds/integ/index.js | 785.5 | 64.00 | 64.00 | 70.84 | 207.2 | 398.7 | 3.03 | 1874.0 | 0.00 | 0.00 |
| ui/layer-visibility?lib=/bench/browser/builds/ca0823c/index.js | 663.2 | 192.0 | 320.0 | 142.6 | 472.6 | 529.0 | 3.92 | 1858.0 | 0.00 | 0.00 |
| ui/layer-visibility?lib=/bench/browser/builds/ui-c/index.js | 688.5 | 64.00 | 64.00 | 43.91 | 146.7 | 331.9 | 4.22 | 1682.0 | 0.00 | 0.00 |

Machine load: calibration loop median 1.02 ms (min 1.00, max 1.04); host CPU busy median 64.5% (max 69.2%, includes the browser under test).

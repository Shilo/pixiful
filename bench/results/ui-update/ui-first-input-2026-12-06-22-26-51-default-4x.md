# Browser bench: ui-first-input

B7 mount to first pencil input with the chunk cached (cold mount in metrics.coldMs)

- Date: 2026-12-06T22:26:51.778Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `default`, CPU throttle 4x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver); WebGPU: no adapter
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 10 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 5 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## default parameters

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/first-input?lib=/bench/browser/builds/integ/index.js (baseline) | 1 | 50 | 210.9 [204.8, 229.5] | 290.8 [252.6, 335.8] | 6.0% |  |  |  |  |  |  |
| ui/first-input?lib=/bench/browser/builds/ca0823c/index.js | 1 | 50 | 157.8 [146.4, 172.5] | 245.0 [217.6, 294.1] | 2.0% | 0.748 [0.667, 0.806] | 0.843 [0.713, 1.09] | 0.000583 | 10/10 | +/-14.5% | **faster** |
| ui/first-input?lib=/bench/browser/builds/ui-c/index.js | 1 | 50 | 149.3 [141.4, 153.8] | 196.5 [184.4, 224.2] | 4.0% | 0.708 [0.646, 0.730] | 0.676 [0.580, 0.861] | 0.000365 | 10/10 | +/-9.1% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/first-input?lib=/bench/browser/builds/integ/index.js | 458.4 | 127.0 | 264.0 | 54.15 | 543.9 | 161.0 | 3.31 | 2740.0 | 5.00 | 833.2 |
| ui/first-input?lib=/bench/browser/builds/ca0823c/index.js | 403.8 | 137.0 | 253.0 | 59.27 | 284.6 | 142.0 | 4.06 | 2106.0 | 6.00 | 618.9 |
| ui/first-input?lib=/bench/browser/builds/ui-c/index.js | 410.7 | 107.0 | 203.0 | 43.92 | 246.4 | 147.4 | 4.50 | 3533.0 | 6.00 | 608.1 |

Machine load: calibration loop median 1.01 ms (min 0.995, max 1.21); host CPU busy median 45.0% (max 53.8%, includes the browser under test).

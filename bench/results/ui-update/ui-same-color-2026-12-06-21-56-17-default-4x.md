# Browser bench: ui-same-color

Bs same color again (quick swatch), 64x64 x 8 layers

- Date: 2026-12-06T21:56:17.035Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `default`, CPU throttle 4x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver); WebGPU: no adapter
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 10 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 4 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## same=1

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/color-change?lib=/bench/browser/builds/integ/index.js (baseline) | 20 | 800 | 1.03 [1.02, 1.17] | 5.83 [3.81, 8.60] | 10.9% |  |  |  |  |  |  |
| ui/color-change?lib=/bench/browser/builds/ca0823c/index.js | 20 | 800 | 10.33 [10.08, 10.89] | 51.64 [47.31, 55.54] | 2.1% | 10.02 [8.75, 14.86] | 8.85 [6.30, 14.13] | 0.000365 | 0/10 | +/-46.0% | **slower** |
| ui/color-change?lib=/bench/browser/builds/ui-c/index.js | 20 | 800 | 1.02 [1.01, 1.04] | 4.09 [3.30, 5.66] | 11.5% | 0.995 [0.876, 1.01] | 0.701 [0.474, 1.13] | 0.623 | 6/10 | +/-10.9% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/color-change?lib=/bench/browser/builds/integ/index.js | 614.1 | 160.0 | 161.0 | 85.99 | 118.4 | 45.19 | 2.67 | 626.0 | 0.00 | 0.00 |
| ui/color-change?lib=/bench/browser/builds/ca0823c/index.js | 497.4 | 320.0 | 485.0 | 148.2 | 514.8 | 355.2 | 2.83 | 850.0 | 1.00 | 50.17 |
| ui/color-change?lib=/bench/browser/builds/ui-c/index.js | 526.2 | 160.0 | 161.0 | 72.33 | 115.5 | 45.23 | 2.68 | 626.0 | 1.00 | 81.98 |

Machine load: calibration loop median 1.03 ms (min 0.995, max 1.19); host CPU busy median 56.6% (max 69.1%, includes the browser under test).

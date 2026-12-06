# Browser bench: ui-host-status

B6 host controller setHostChrome with a status-only change (PixelDoll pattern)

- Date: 2026-12-06T22:22:25.469Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `default`, CPU throttle 1x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver); WebGPU: no adapter
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 10 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 4 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## default parameters

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/host-status?lib=/bench/browser/builds/integ/index.js (baseline) | 20 | 800 | 0.813 [0.775, 0.860] | 2.64 [1.86, 2.72] | 7.1% |  |  |  |  |  |  |
| ui/host-status?lib=/bench/browser/builds/ca0823c/index.js | 20 | 800 | 0.735 [0.720, 0.750] | 1.31 [1.22, 1.37] | 2.5% | 0.905 [0.749, 1.03] | 0.495 [0.444, 0.975] | 0.241 | 8/10 | +/-25.4% | **no significant difference** |
| ui/host-status?lib=/bench/browser/builds/ui-c/index.js | 20 | 800 | 0.672 [0.660, 0.690] | 1.19 [1.12, 1.26] | 2.6% | 0.828 [0.680, 0.959] | 0.451 [0.387, 0.885] | 0.00914 | 8/10 | +/-27.8% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/host-status?lib=/bench/browser/builds/integ/index.js | 143.1 | 80.00 | 320.0 | 12.20 | 48.77 | 7.14 | 3.03 | 823.0 | 0.00 | 0.00 |
| ui/host-status?lib=/bench/browser/builds/ca0823c/index.js | 131.1 | 80.00 | 320.0 | 10.89 | 41.81 | 6.78 | 2.86 | 807.0 | 0.00 | 0.00 |
| ui/host-status?lib=/bench/browser/builds/ui-c/index.js | 139.6 | 80.00 | 320.0 | 10.93 | 37.07 | 5.38 | 2.98 | 823.0 | 0.00 | 0.00 |

Machine load: calibration loop median 0.475 ms (min 0.450, max 0.785); host CPU busy median 43.5% (max 57.0%, includes the browser under test). Rounds over 1.25x the median calibration: 8, 9.

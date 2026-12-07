# Browser bench: ui-host-status

B6 host controller setHostChrome with a status-only change (PixelDoll pattern)

- Date: 2026-12-06T22:24:20.446Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `default`, CPU throttle 4x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver); WebGPU: no adapter
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 10 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 4 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## default parameters

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/host-status?lib=/bench/browser/builds/integ/index.js (baseline) | 20 | 800 | 3.75 [3.64, 3.83] | 7.45 [6.90, 8.96] | 9.6% |  |  |  |  |  |  |
| ui/host-status?lib=/bench/browser/builds/ca0823c/index.js | 20 | 800 | 3.46 [3.44, 3.61] | 6.27 [5.85, 6.88] | 8.0% | 0.925 [0.886, 1.00] | 0.842 [0.684, 0.961] | 0.151 | 6/10 | +/-9.2% | **no significant difference** |
| ui/host-status?lib=/bench/browser/builds/ui-c/index.js | 20 | 800 | 3.23 [3.21, 3.26] | 5.66 [5.27, 6.29] | 7.8% | 0.862 [0.811, 0.930] | 0.759 [0.618, 0.872] | 0.00440 | 9/10 | +/-10.2% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/host-status?lib=/bench/browser/builds/integ/index.js | 657.0 | 80.00 | 320.0 | 48.88 | 220.2 | 31.99 | 3.03 | 823.0 | 0.00 | 0.00 |
| ui/host-status?lib=/bench/browser/builds/ca0823c/index.js | 539.5 | 80.00 | 320.0 | 47.88 | 207.2 | 27.83 | 2.86 | 807.0 | 0.00 | 0.00 |
| ui/host-status?lib=/bench/browser/builds/ui-c/index.js | 548.5 | 80.00 | 320.0 | 49.28 | 172.3 | 23.18 | 2.99 | 823.0 | 0.00 | 0.00 |

Machine load: calibration loop median 1.02 ms (min 0.995, max 1.63); host CPU busy median 40.8% (max 53.5%, includes the browser under test). Rounds over 1.25x the median calibration: 7.

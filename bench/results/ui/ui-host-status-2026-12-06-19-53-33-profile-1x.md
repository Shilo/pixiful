# Browser bench: ui-host-status

B6 host controller setHostChrome with a status-only change (PixelDoll pattern)

- Date: 2026-12-06T19:53:33.990Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `default`, CPU throttle 1x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver); WebGPU: no adapter
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 5 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 4 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## profile=1

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/host-status?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 20 | 400 | 0.797 [0.782, 0.815] | 1.29 [1.26, 1.33] | 0.0% |  |  |  |  |  |  |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/host-status?lib=/bench/browser/builds/ca0823c/index.js | 138.8 | 80.00 | 320.0 | 11.87 | 46.82 | 7.92 | 3.02 | 807.0 | 0.00 | 0.00 |

Machine load: calibration loop median 0.460 ms (min 0.445, max 0.695); host CPU busy median 56.6% (max 63.8%, includes the browser under test). Rounds over 1.25x the median calibration: 4.

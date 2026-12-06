# Browser bench: adhoc

- Date: 2026-12-06T19:15:43.349Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `default`, CPU throttle 1x, viewport 1280x800
- WebGL2: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver); WebGPU: no adapter
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 10 interleaved rounds (random order per round, fresh page per variant run), 5 warmup + 15 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## size=256

| Variant | Iterations/trial | n | Median ms per iteration [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| blit-putimagedata (baseline) | 1335 | 150 | 0.00760 [0.00756, 0.00763] | 0.00865 [0.00819, 0.00897] | 12.7% |  |  |  |  |  |  |
| blit-putimagedata #2 | 1335 | 150 | 0.00762 [0.00755, 0.00765] | 0.00994 [0.00840, 0.0107] | 10.7% | 1.00 [0.992, 1.01] | 1.15 [0.930, 1.24] | 0.570 | 3/10 | +/-1.4% | **equivalent** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| blit-putimagedata | 1.20 | 0.00 | 0.00 | 0.00 | 0.00 | 0.119 | 1.27 | 22.00 | 2.00 | 210.9 |
| blit-putimagedata #2 | 1.01 | 0.00 | 0.00 | 0.00 | 0.00 | 0.121 | 1.27 | 22.00 | 2.00 | 215.4 |

Machine load: calibration loop median 0.460 ms (min 0.440, max 0.650); host CPU busy median 32.5% (max 42.8%, includes the browser under test). Rounds over 1.25x the median calibration: 1.

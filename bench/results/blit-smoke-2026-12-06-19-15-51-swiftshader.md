# Browser bench: blit-smoke

Present a size² ImageData: putImageData directly vs off-screen upload + drawImage blit

- Date: 2026-12-06T19:15:51.377Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `default`, CPU throttle 1x, viewport 1280x800
- WebGL2: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver); WebGPU: no adapter
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 12 interleaved rounds (random order per round, fresh page per variant run), 5 warmup + 15 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## size=256

| Variant | Iterations/trial | n | Median ms per iteration [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| blit-putimagedata (baseline) | 1340 | 180 | 0.00753 [0.00750, 0.00757] | 0.00848 [0.00815, 0.00913] | 8.9% |  |  |  |  |  |  |
| blit-drawimage | 1340 | 180 | 0.0117 [0.0117, 0.0117] | 0.0128 [0.0123, 0.0131] | 6.7% | 1.55 [1.53, 1.57] | 1.51 [1.32, 1.59] | 0.0000363 | 0/12 | +/-1.8% | **slower** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| blit-putimagedata | 1.16 | 0.00 | 0.00 | 0.00 | 0.00 | 0.115 | 1.27 | 22.00 | 2.00 | 211.8 |
| blit-drawimage | 1.16 | 0.00 | 0.00 | 0.00 | 0.00 | 0.122 | 1.28 | 23.00 | 2.00 | 324.9 |

Machine load: calibration loop median 0.450 ms (min 0.445, max 0.480); host CPU busy median 27.2% (max 36.5%, includes the browser under test).

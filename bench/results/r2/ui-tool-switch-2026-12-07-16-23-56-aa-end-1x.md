# Browser bench: ui-tool-switch

B1 tool switch by keyboard shortcut (B E G I U M V), 64x64 x 8 layers

- Date: 2026-12-07T16:23:56.565Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 1x, network none, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 20 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 4 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## default parameters

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/tool-switch?lib=/bench/browser/builds/r2/index.js (baseline) | 20 | 1600 | 2.05 [1.99, 2.09] | 7.04 [6.84, 7.15] | 14.5% |  |  |  |  |  |  |
| ui/tool-switch?lib=/bench/browser/builds/r2/index.js #2 | 20 | 1600 | 1.98 [1.93, 2.04] | 6.57 [6.14, 6.89] | 12.1% | 0.968 [0.877, 1.10] | 0.933 [0.754, 1.06] | 0.968 | 12/20 | +/-17.2% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/tool-switch?lib=/bench/browser/builds/r2/index.js | 128.5 | 240.0 | 244.0 | 23.27 | 101.8 | 111.4 | 4.77 | 4684.0 | 0.00 | 0.00 |
| ui/tool-switch?lib=/bench/browser/builds/r2/index.js #2 | 129.6 | 240.0 | 244.0 | 21.77 | 91.44 | 104.6 | 4.77 | 4684.0 | 0.00 | 0.00 |

Renderer used: ui/tool-switch?lib=/bench/browser/builds/r2/index.js: webgl2; ui/tool-switch?lib=/bench/browser/builds/r2/index.js #2: webgl2.

Machine load: calibration loop median 0.480 ms (min 0.445, max 0.750); host CPU busy median 33.0% (max 78.0%, includes the browser under test). Rounds over 1.25x the median calibration: 3, 8, 10, 18.

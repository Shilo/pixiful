# Browser bench: ui-hd-pan

HD hand-tool pan, 120 rAF-paced moves at 3 zoom steps above fit, 8 layers

- Date: 2026-12-07T16:26:25.713Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 4x, network none, viewport 390x844 @ dpr 3, touch screen
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 6 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 2 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=1080, layers=8, pointer="touch"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-pan?lib=/bench/browser/builds/r2/index.js (baseline) | 1 | 1440 | 0.200 [0.195, 0.200] | 0.975 [0.805, 0.990] | 30.8% |  |  |  |  |  |  |
| ui/hd-pan?lib=/bench/browser/builds/r2/index.js #2 | 1 | 1440 | 0.195 [0.195, 0.195] | 0.630 [0.605, 0.790] | 24.2% | 0.975 [0.975, 1.03] | 0.646 [0.443, 0.981] | 0.924 | 2/6 | +/-3.7% | **equivalent** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-pan?lib=/bench/browser/builds/r2/index.js | 1346.7 | 0.00 | 120.0 | 0.00 | 87.61 | 153.7 | 3.65 | 631.0 | 0.00 | 0.00 |
| ui/hd-pan?lib=/bench/browser/builds/r2/index.js #2 | 1375.6 | 0.00 | 120.0 | 0.00 | 90.29 | 157.2 | 3.65 | 631.0 | 0.00 | 0.00 |

Renderer used: ui/hd-pan?lib=/bench/browser/builds/r2/index.js: webgl2; ui/hd-pan?lib=/bench/browser/builds/r2/index.js #2: webgl2.

Machine load: calibration loop median 1.16 ms (min 0.995, max 2.22); host CPU busy median 35.0% (max 48.5%, includes the browser under test). Rounds over 1.25x the median calibration: 3, 5.

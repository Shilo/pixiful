# Browser bench: ui-hd-pan

HD hand-tool pan, 120 rAF-paced moves at 3 zoom steps above fit, 8 layers

- Date: 2026-12-07T20:57:23.351Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 1x, network none, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 7 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 2 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=1080, layers=8

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-pan?lib=/bench/browser/builds/r2-defer/index.js&renderer=canvas2d (baseline) | 1 | 1680 | 0.0450 [0.0450, 0.0500] | 0.130 [0.125, 0.130] | 2.4% |  |  |  |  |  |  |
| ui/hd-pan?lib=/bench/browser/builds/r3-webkit/index.js&renderer=canvas2d | 1 | 1680 | 0.0500 [0.0500, 0.0500] | 0.135 [0.135, 0.140] | 0.5% | 1.11 [0.818, 1.44] | 1.04 [1.00, 1.18] | 0.601 | 2/7 | +/-50.1% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-pan?lib=/bench/browser/builds/r2-defer/index.js&renderer=canvas2d | 392.4 | 0.00 | 120.0 | 0.00 | 30.43 | 76.46 | 3.02 | 630.0 | 0.00 | 0.00 |
| ui/hd-pan?lib=/bench/browser/builds/r3-webkit/index.js&renderer=canvas2d | 436.4 | 0.00 | 120.0 | 0.00 | 26.54 | 57.81 | 2.94 | 630.0 | 0.00 | 0.00 |

Renderer used: ui/hd-pan?lib=/bench/browser/builds/r2-defer/index.js&renderer=canvas2d: canvas2d; ui/hd-pan?lib=/bench/browser/builds/r3-webkit/index.js&renderer=canvas2d: canvas2d.

Machine load: calibration loop median 0.450 ms (min 0.440, max 0.675); host CPU busy median 27.5% (max 37.6%, includes the browser under test). Rounds over 1.25x the median calibration: 7.

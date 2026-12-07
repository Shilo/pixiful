# Browser bench: render-hd-reupload

HD/4K: frame switch (full recomposite + upload, or N layer uploads)

- Date: 2026-12-06T20:30:02.831Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 158.0.4370.61 (msedge), headless, GPU preset `hardware`, CPU throttle 1x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 6 interleaved rounds (random order per round, fresh page per variant run disabled), 1 warmup + 5 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## workload="reupload", doc="3840x2160", layers=8, zoom="fit"

| Variant | Iterations/trial | n | Median ms per iteration [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| render/webgl2-layers (baseline) | 1 | 30 | 79.52 [78.06, 81.63] | 112.9 [92.61, 135.5] | 3.3% |  |  |  |  |  |  |
| render/webgl2-layers #2 | 1 | 30 | 70.38 [53.61, 77.75] | 90.84 [79.44, 104.7] | 0.0% | 0.885 [0.654, 1.01] | 0.805 [0.583, 1.22] | 0.378 | 4/6 | +/-36.7% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| render/webgl2-layers | 156.0 | 1.00 | 1.00 | 0.0430 | 0.0680 | 0.0420 | 1.70 | 25.00 | 0.00 | 0.00 |
| render/webgl2-layers #2 | 159.2 | 0.00 | 0.00 | 0.00 | 0.00 | 0.0450 | 1.70 | 25.00 | 2.00 | 512.8 |

Machine load: calibration loop median 0.445 ms (min 0.295, max 0.515); host CPU busy median 25.0% (max 39.6%, includes the browser under test).

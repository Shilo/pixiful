# Browser bench: ui-vp-backend

Real editor: Canvas 2D vs WebGL 2 vs WebGPU backend (stroke, overlay, pan, zoom, frame switch, open, init)

- Date: 2026-12-07T22:18:51.070Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 158.0.8127.107 over CDP (http://localhost:9511): the device's own GPU and CPU, viewport 448x867 @ dpr 2.25, network none
- WebGL2: ANGLE (ARM, Mali-G715, OpenGL ES 3.2); WebGPU: arm valhall
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 4 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=1080, op="init"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/r3-phone/index.js (baseline) | 1 | 12 | 23.29 [20.79, 29.17] | 34.49 [27.40, 38.05] | 0.0% |  |  |  |  |  |  |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/r3-phone/index.js | 462.0 | 64.00 | 103.0 | 7.84 | 24.96 | 8.33 | 3.16 | 2435.0 | 0.00 | 0.00 |

Machine load: calibration loop median 1.42 ms (min 0.900, max 1.88); host CPU busy median 63.7% (max 69.5%, includes the browser under test). Rounds over 1.25x the median calibration: 3.

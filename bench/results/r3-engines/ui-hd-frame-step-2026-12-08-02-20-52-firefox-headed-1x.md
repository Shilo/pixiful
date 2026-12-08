# Browser bench: ui-hd-frame-step

HD frame step through 4 full-coverage frames, 1 layer

- Date: 2026-12-08T02:20:52.158Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: firefox 159.0, headed, GPU preset `default`, CPU throttle 1x, network none, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce GTX 980 Direct3D11 vs_5_0 ps_5_0), or similar; WebGPU: adapter without info
- Timer: cross-origin isolated true, resolution 20.00 us
- Design: 6 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 2 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=2160, frames=4, layers=1, sample="shown", gap=400

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-frame-step?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 8 | 96 | 137.8 [135.6, 139.5] | 165.1 [152.2, 192.8] | 6.3% |  |  |  |  |  |  |
| ui/hd-frame-step?lib=/bench/browser/builds/r3-perf/index.js | 8 | 96 | 19.91 [19.68, 20.88] | 33.77 [26.94, 49.78] | 9.4% | 0.144 [0.143, 0.155] | 0.205 [0.156, 0.242] | 0.00507 | 6/6 | +/-5.7% | **faster** |

Renderer used: ui/hd-frame-step?lib=/bench/browser/builds/ca0823c/index.js: unset; ui/hd-frame-step?lib=/bench/browser/builds/r3-perf/index.js: webgl2.

Machine load: calibration loop median 1.00 ms (min 0.980, max 1.28); host CPU busy median 33.8% (max 43.6%, includes the browser under test). Rounds over 1.25x the median calibration: 2.

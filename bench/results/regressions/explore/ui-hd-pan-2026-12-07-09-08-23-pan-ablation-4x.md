# Browser bench: ui-hd-pan

HD hand-tool pan, 120 rAF-paced moves at 3 zoom steps above fit, 8 layers

- Date: 2026-12-07T09:08:23.171Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 4x, network none, viewport 390x844 @ dpr 3, touch screen
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 7 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 2 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=1080, layers=8, pointer="touch"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-pan?lib=/bench/browser/builds/final/index.js (baseline) | 1 | 1680 | 0.400 [0.395, 0.400] | 1.65 [1.47, 1.81] | 10.1% |  |  |  |  |  |  |
| ui/hd-pan?lib=/bench/browser/builds/ca0823c/index.js | 1 | 1680 | 0.225 [0.225, 0.230] | 1.45 [1.24, 1.71] | 13.1% | 0.563 [0.525, 0.925] | 0.881 [0.554, 1.38] | 0.179 | 7/7 | +/-49.9% | **no significant difference** |
| ui/hd-pan?lib=/bench/browser/builds/base/index.js | 1 | 1680 | 0.245 [0.240, 0.260] | 1.01 [0.835, 1.07] | 8.3% | 0.613 [0.573, 0.778] | 0.614 [0.385, 0.893] | 0.150 | 6/7 | +/-24.4% | **no significant difference** |
| ui/hd-pan?renderer=canvas2d&lib=/bench/browser/builds/final/index.js | 1 | 1680 | 0.245 [0.240, 0.295] | 0.880 [0.795, 1.02] | 7.0% | 0.613 [0.537, 1.00] | 0.535 [0.253, 0.886] | 0.896 | 5/7 | +/-55.9% | **no significant difference** |
| ui/hd-pan?lib=/bench/browser/builds/exp-noclear/index.js | 1 | 1680 | 0.235 [0.230, 0.240] | 1.21 [1.07, 1.33] | 11.3% | 0.588 [0.506, 0.975] | 0.738 [0.433, 1.21] | 0.896 | 5/7 | +/-59.7% | **no significant difference** |
| ui/hd-pan?lib=/bench/browser/builds/exp-noio/index.js | 1 | 1680 | 0.282 [0.250, 0.370] | 1.02 [0.861, 1.16] | 10.0% | 0.706 [0.568, 0.988] | 0.617 [0.401, 0.883] | 0.896 | 5/7 | +/-48.5% | **no significant difference** |
| ui/hd-pan?lib=/bench/browser/builds/exp-nomap/index.js | 1 | 1680 | 0.375 [0.285, 0.380] | 1.48 [1.33, 1.68] | 12.6% | 0.938 [0.590, 1.01] | 0.897 [0.500, 1.55] | 0.896 | 5/7 | +/-47.2% | **no significant difference** |
| ui/hd-pan?lib=/bench/browser/builds/exp-all/index.js | 1 | 1680 | 0.288 [0.255, 0.375] | 1.08 [1.02, 1.26] | 10.6% | 0.719 [0.582, 0.988] | 0.657 [0.537, 0.934] | 0.896 | 6/7 | +/-45.9% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-pan?lib=/bench/browser/builds/final/index.js | 1075.1 | 0.00 | 120.0 | 0.00 | 189.1 | 330.5 | 3.61 | 631.0 | 0.00 | 0.00 |
| ui/hd-pan?lib=/bench/browser/builds/ca0823c/index.js | 2018.3 | 2.00 | 124.0 | 1.22 | 155.1 | 222.4 | 2.88 | 617.0 | 0.00 | 0.00 |
| ui/hd-pan?lib=/bench/browser/builds/base/index.js | 1040.9 | 0.00 | 120.0 | 0.00 | 159.3 | 249.0 | 3.61 | 631.0 | 0.00 | 0.00 |
| ui/hd-pan?renderer=canvas2d&lib=/bench/browser/builds/final/index.js | 1063.9 | 0.00 | 120.0 | 0.00 | 152.4 | 255.7 | 2.79 | 629.0 | 0.00 | 0.00 |
| ui/hd-pan?lib=/bench/browser/builds/exp-noclear/index.js | 1080.0 | 0.00 | 120.0 | 0.00 | 160.9 | 242.1 | 3.61 | 631.0 | 0.00 | 0.00 |
| ui/hd-pan?lib=/bench/browser/builds/exp-noio/index.js | 1081.5 | 0.00 | 120.0 | 0.00 | 165.5 | 260.2 | 3.60 | 631.0 | 0.00 | 0.00 |
| ui/hd-pan?lib=/bench/browser/builds/exp-nomap/index.js | 1063.4 | 0.00 | 120.0 | 0.00 | 160.3 | 256.2 | 3.61 | 631.0 | 0.00 | 0.00 |
| ui/hd-pan?lib=/bench/browser/builds/exp-all/index.js | 1006.5 | 0.00 | 120.0 | 0.00 | 167.3 | 258.5 | 3.60 | 631.0 | 0.00 | 0.00 |

Renderer used: ui/hd-pan?lib=/bench/browser/builds/final/index.js: webgl2; ui/hd-pan?lib=/bench/browser/builds/ca0823c/index.js: unset; ui/hd-pan?lib=/bench/browser/builds/base/index.js: webgl2; ui/hd-pan?renderer=canvas2d&lib=/bench/browser/builds/final/index.js: canvas2d; ui/hd-pan?lib=/bench/browser/builds/exp-noclear/index.js: webgl2; ui/hd-pan?lib=/bench/browser/builds/exp-noio/index.js: webgl2; ui/hd-pan?lib=/bench/browser/builds/exp-nomap/index.js: webgl2; ui/hd-pan?lib=/bench/browser/builds/exp-all/index.js: webgl2.

Machine load: calibration loop median 1.16 ms (min 1.02, max 1.44); host CPU busy median 38.3% (max 64.7%, includes the browser under test).

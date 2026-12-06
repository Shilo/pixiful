# Render check: webkit 27.2, GPU preset default, dpr 1

- Date: 2026-12-06T20:11:27.288Z
- WebGL2: Apple GPU; max texture 16384; WebGPU: unavailable

## Correctness: displayed art vs nearest-neighbor magnification of the JS composite

Exact-match share of device pixels on the artwork (61x47 test doc, grid/onion/overlays off). Native = backend readback; screenshot = Playwright page screenshot of the composited page.

| Backend | Zoom | Opaque native | Opaque screenshot | Translucent exact / <=1 (native) | Transparent (checker) native | Boundary mismatches |
|---|---:|---:|---:|---:|---:|---:|
| canvas2d-current | 8 | 100.0% | 100.0% | 44.9% / 100.0% (max 1) | 100.0% | 0 |
| canvas2d-current | 3 | 100.0% | 100.0% | 44.9% / 100.0% (max 1) | 100.0% | 0 |
| canvas2d-current | 2.37 | 98.6% | 98.6% | 40.3% / 92.0% (max 186) | 89.3% | 923 |
| canvas2d-current | 5.6 | 99.7% | 99.7% | 43.1% / 96.6% (max 38) | 96.5% | 1998 |
| canvas2d-current | 0.61 | 93.3% | 93.3% | 35.6% / 79.6% (max 184) | 82.3% | 152 |
| canvas2d-split | 8 | 100.0% | 100.0% | 44.9% / 100.0% (max 1) | 100.0% | 0 |
| canvas2d-split | 3 | 100.0% | 100.0% | 44.9% / 100.0% (max 1) | 100.0% | 0 |
| canvas2d-split | 2.37 | 98.6% | 98.6% | 40.3% / 92.0% (max 186) | 89.3% | 923 |
| canvas2d-split | 5.6 | 99.7% | 99.7% | 43.1% / 96.6% (max 38) | 96.5% | 1998 |
| canvas2d-split | 0.61 | 93.3% | 93.3% | 35.6% / 79.6% (max 184) | 82.3% | 152 |
| webgl2 | 8 | 100.0% | 100.0% | 89.6% / 100.0% (max 1) | 100.0% | 0 |
| webgl2 | 3 | 100.0% | 100.0% | 89.6% / 100.0% (max 1) | 100.0% | 0 |
| webgl2 | 2.37 | 100.0% | 100.0% | 89.8% / 100.0% (max 1) | 100.0% | 0 |
| webgl2 | 5.6 | 100.0% | 100.0% | 89.6% / 100.0% (max 1) | 100.0% | 0 |
| webgl2 | 0.61 | 100.0% | 100.0% | 90.5% / 100.0% (max 1) | 100.0% | 0 |
| webgl1 | 8 | 100.0% | 100.0% | 89.6% / 100.0% (max 1) | 100.0% | 0 |
| webgl1 | 3 | 100.0% | 100.0% | 89.6% / 100.0% (max 1) | 100.0% | 0 |
| webgl1 | 2.37 | 100.0% | 100.0% | 89.8% / 100.0% (max 1) | 100.0% | 0 |
| webgl1 | 5.6 | 100.0% | 100.0% | 89.6% / 100.0% (max 1) | 100.0% | 0 |
| webgl1 | 0.61 | 100.0% | 100.0% | 90.5% / 100.0% (max 1) | 100.0% | 0 |
| webgpu | 8 | error: page.evaluate: Error: WebGPU is not available (no adapter). | | | | |
| webgpu | 3 | error: page.evaluate: Error: WebGPU is not available (no adapter). | | | | |
| webgpu | 2.37 | error: page.evaluate: Error: WebGPU is not available (no adapter). | | | | |
| webgpu | 5.6 | error: page.evaluate: Error: WebGPU is not available (no adapter). | | | | |
| webgpu | 0.61 | error: page.evaluate: Error: WebGPU is not available (no adapter). | | | | |

## Whole frame vs canvas2d-current (grid, onion, shadow, edge included)

| Backend | Zoom | Grid | Onion | Artwork pixels differing (max diff) | Off-artwork pixels differing (max diff) |
|---|---:|---|---|---:|---:|
| canvas2d-split | 8 | true | false | 0.0% (0) | 0.0% (0) |
| canvas2d-split | 5.6 | true | false | 0.0% (0) | 0.0% (0) |
| canvas2d-split | 8 | false | true | 0.0% (0) | 0.0% (0) |
| webgl2 | 8 | true | false | 16.0% (1) | 1.5% (1) |
| webgl2 | 5.6 | true | false | 56.1% (68) | 1.1% (84) |
| webgl2 | 8 | false | true | 38.7% (2) | 1.5% (1) |
| webgl1 | 8 | true | false | 16.0% (1) | 1.5% (1) |
| webgl1 | 5.6 | true | false | 56.1% (68) | 1.1% (84) |
| webgl1 | 8 | false | true | 38.7% (2) | 1.5% (1) |
| webgpu | 8 | | | error: page.evaluate: Error: WebGPU is not available (no adapter). | |
| webgpu | 5.6 | | | error: page.evaluate: Error: WebGPU is not available (no adapter). | |
| webgpu | 8 | | | error: page.evaluate: Error: WebGPU is not available (no adapter). | |

## GPU compositing exactness (512², 8 translucent layers, raw composite readback)

| Backend | Shader math | vs Pixiful JS (float blendOver): RGB / alpha mismatches, max diff | vs integer blendNormal reference | JS float vs JS integer differing pixels |
|---|---|---|---|---:|
| webgl2-layers | integer blendNormal | 143123 / 9612 of 262144, max 3 | 0 / 0, max 0 | 144864 |
| webgl2-layers | float blendOver | 1851 / 662 of 262144, max 1 | 143432 / 8978, max 3 | 144864 |
| webgpu-layers | integer blendNormal | error: page.evaluate: Error: WebGPU is not available (no adapter). | | |

## Instances on one page

| Backend | N | Created | Lost (indices) | Create all ms | Redraw all ms | Console |
|---|---:|---:|---|---:|---:|---|
| canvas2d-current | 1 | 1 | 0 | 8.9 | 7.8 |  |
| canvas2d-current | 4 | 4 | 0 | 16.3 | 13.7 |  |
| canvas2d-current | 8 | 8 | 0 | 24.6 | 21.6 |  |
| canvas2d-current | 16 | 16 | 0 | 20.6 | 13.7 |  |
| canvas2d-current | 17 | 17 | 0 | 21.6 | 13.9 |  |
| canvas2d-current | 20 | 20 | 0 | 19.7 | 15.8 |  |
| canvas2d-current | 32 | 32 | 0 | 27.4 | 17.2 |  |
| canvas2d-split | 1 | 1 | 0 | 11.8 | 7.8 |  |
| canvas2d-split | 4 | 4 | 0 | 18.5 | 13.9 |  |
| canvas2d-split | 8 | 8 | 0 | 28.5 | 20.8 |  |
| canvas2d-split | 16 | 16 | 0 | 20.9 | 13.0 |  |
| canvas2d-split | 17 | 17 | 0 | 26.9 | 12.5 |  |
| canvas2d-split | 20 | 20 | 0 | 24.8 | 14.8 |  |
| canvas2d-split | 32 | 32 | 0 | 54.1 | 30.1 |  |
| webgl2 | 1 | 1 | 0 | 31.3 | 5.2 |  |
| webgl2 | 4 | 4 | 0 | 139.2 | 8.3 | error: There are too many active WebGL contexts on this page, the oldest context will be lost.; error: WebGL: INVALID_OPERATION: loseContext: context already lo |
| webgl2 | 8 | 8 | 0 | 310.8 | 19.4 | error: There are too many active WebGL contexts on this page, the oldest context will be lost.; error: WebGL: INVALID_OPERATION: loseContext: context already lo |
| webgl2 | 16 | 16 | 0 | 982.5 | 20.7 | error: There are too many active WebGL contexts on this page, the oldest context will be lost.; error: WebGL: INVALID_OPERATION: loseContext: context already lo |
| webgl2 | 17 | 17 | 1 (0) | 670.4 | 17.6 | error: There are too many active WebGL contexts on this page, the oldest context will be lost.; error: WebGL: INVALID_OPERATION: loseContext: context already lo |
| webgl2 | 20 | 20 | 4 (0,1,2,3) | 1083.0 | 13.5 | error: There are too many active WebGL contexts on this page, the oldest context will be lost.; error: WebGL: INVALID_OPERATION: loseContext: context already lo |
| webgl2 | 32 | 32 | 16 (0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15) | 1325.7 | 14.9 | error: There are too many active WebGL contexts on this page, the oldest context will be lost.; error: WebGL: INVALID_OPERATION: loseContext: context already lo |
| webgl1 | 1 | 1 | 0 | 47.9 | 3.2 | error: There are too many active WebGL contexts on this page, the oldest context will be lost.; error: WebGL: INVALID_OPERATION: loseContext: context already lo |
| webgl1 | 4 | 4 | 0 | 168.8 | 5.2 | error: There are too many active WebGL contexts on this page, the oldest context will be lost.; error: WebGL: INVALID_OPERATION: loseContext: context already lo |
| webgl1 | 8 | 8 | 0 | 397.1 | 14.7 | error: There are too many active WebGL contexts on this page, the oldest context will be lost.; error: WebGL: INVALID_OPERATION: loseContext: context already lo |
| webgl1 | 16 | 16 | 0 | 798.6 | 23.4 | error: There are too many active WebGL contexts on this page, the oldest context will be lost.; error: WebGL: INVALID_OPERATION: loseContext: context already lo |
| webgl1 | 17 | 17 | 1 (0) | 803.4 | 65.0 | error: There are too many active WebGL contexts on this page, the oldest context will be lost.; error: WebGL: INVALID_OPERATION: loseContext: context already lo |
| webgl1 | 20 | 20 | 4 (0,1,2,3) | 1254.6 | 67.2 | error: There are too many active WebGL contexts on this page, the oldest context will be lost.; error: WebGL: INVALID_OPERATION: loseContext: context already lo |
| webgl1 | 32 | 32 | 16 (0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15) | 2903.9 | 31.4 | error: There are too many active WebGL contexts on this page, the oldest context will be lost.; error: WebGL: INVALID_OPERATION: loseContext: context already lo |
| webgpu | 1 | 0 | 0 | 0.2 | 0.0 |  errors: #0: WebGPU is not available (no adapter). |
| webgpu | 4 | 0 | 0 | 0.2 | 0.0 |  errors: #0: WebGPU is not available (no adapter). |
| webgpu | 8 | 0 | 0 | 0.3 | 0.0 |  errors: #0: WebGPU is not available (no adapter). |
| webgpu | 16 | 0 | 0 | 0.9 | 0.0 |  errors: #0: WebGPU is not available (no adapter). |
| webgpu | 17 | 0 | 0 | 0.3 | 0.0 |  errors: #0: WebGPU is not available (no adapter). |
| webgpu | 20 | 0 | 0 | 0.4 | 0.0 |  errors: #0: WebGPU is not available (no adapter). |
| webgpu | 32 | 0 | 0 | 2.8 | 0.0 |  errors: #0: WebGPU is not available (no adapter). |

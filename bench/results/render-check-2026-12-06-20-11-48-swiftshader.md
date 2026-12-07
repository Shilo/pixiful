# Render check: chromium 159.0.8154.6, GPU preset swiftshader, dpr 1

- Date: 2026-12-06T20:11:48.920Z
- WebGL2: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver); max texture 8192; WebGPU: {"vendor":"google","architecture":"swiftshader","device":"","description":"","isFallbackAdapter":true,"timestampQuery":true}

## Correctness: displayed art vs nearest-neighbor magnification of the JS composite

Exact-match share of device pixels on the artwork (61x47 test doc, grid/onion/overlays off). Native = backend readback; screenshot = Playwright page screenshot of the composited page.

| Backend | Zoom | Opaque native | Opaque screenshot | Translucent exact / <=1 (native) | Transparent (checker) native | Boundary mismatches |
|---|---:|---:|---:|---:|---:|---:|
| canvas2d-current | 8 | 100.0% | 100.0% | 44.9% / 100.0% (max 1) | 100.0% | 0 |
| canvas2d-current | 3 | 100.0% | 100.0% | 44.9% / 100.0% (max 1) | 100.0% | 0 |
| canvas2d-current | 2.37 | 99.3% | 99.3% | 40.5% / 92.5% (max 44) | 89.8% | 938 |
| canvas2d-current | 5.6 | 99.7% | 99.7% | 43.2% / 96.6% (max 35) | 96.5% | 1997 |
| canvas2d-current | 0.61 | 93.3% | 93.3% | 35.6% / 79.6% (max 184) | 82.3% | 152 |
| canvas2d-split | 8 | 100.0% | 100.0% | 44.9% / 100.0% (max 1) | 100.0% | 0 |
| canvas2d-split | 3 | 100.0% | 100.0% | 44.9% / 100.0% (max 1) | 100.0% | 0 |
| canvas2d-split | 2.37 | 99.3% | 99.3% | 40.5% / 92.5% (max 44) | 89.8% | 938 |
| canvas2d-split | 5.6 | 99.7% | 99.7% | 43.2% / 96.6% (max 35) | 96.5% | 1997 |
| canvas2d-split | 0.61 | 93.3% | 93.3% | 35.6% / 79.6% (max 184) | 82.3% | 152 |
| webgl2 | 8 | 100.0% | 100.0% | 100.0% / 100.0% (max 0) | 100.0% | 0 |
| webgl2 | 3 | 100.0% | 100.0% | 100.0% / 100.0% (max 0) | 100.0% | 0 |
| webgl2 | 2.37 | 100.0% | 100.0% | 100.0% / 100.0% (max 0) | 100.0% | 0 |
| webgl2 | 5.6 | 100.0% | 100.0% | 100.0% / 100.0% (max 0) | 100.0% | 0 |
| webgl2 | 0.61 | 100.0% | 100.0% | 100.0% / 100.0% (max 0) | 100.0% | 0 |
| webgl1 | 8 | 100.0% | 100.0% | 100.0% / 100.0% (max 0) | 100.0% | 0 |
| webgl1 | 3 | 100.0% | 100.0% | 100.0% / 100.0% (max 0) | 100.0% | 0 |
| webgl1 | 2.37 | 100.0% | 100.0% | 100.0% / 100.0% (max 0) | 100.0% | 0 |
| webgl1 | 5.6 | 100.0% | 100.0% | 100.0% / 100.0% (max 0) | 100.0% | 0 |
| webgl1 | 0.61 | 100.0% | 100.0% | 100.0% / 100.0% (max 0) | 100.0% | 0 |
| webgpu | 8 | 100.0% | 100.0% | 100.0% / 100.0% (max 0) | 100.0% | 0 |
| webgpu | 3 | 100.0% | 100.0% | 100.0% / 100.0% (max 0) | 100.0% | 0 |
| webgpu | 2.37 | 100.0% | 100.0% | 100.0% / 100.0% (max 0) | 100.0% | 0 |
| webgpu | 5.6 | 100.0% | 100.0% | 100.0% / 100.0% (max 0) | 100.0% | 0 |
| webgpu | 0.61 | 100.0% | 100.0% | 100.0% / 100.0% (max 0) | 100.0% | 0 |

## Whole frame vs canvas2d-current (grid, onion, shadow, edge included)

| Backend | Zoom | Grid | Onion | Artwork pixels differing (max diff) | Off-artwork pixels differing (max diff) |
|---|---:|---|---|---:|---:|
| canvas2d-split | 8 | true | false | 0.0% (0) | 0.0% (0) |
| canvas2d-split | 5.6 | true | false | 0.0% (0) | 0.0% (0) |
| canvas2d-split | 8 | false | true | 0.0% (0) | 0.0% (0) |
| webgl2 | 8 | true | false | 14.9% (1) | 0.2% (1) |
| webgl2 | 5.6 | true | false | 55.9% (68) | 0.3% (61) |
| webgl2 | 8 | false | true | 20.5% (1) | 0.2% (1) |
| webgl1 | 8 | true | false | 14.9% (1) | 0.2% (1) |
| webgl1 | 5.6 | true | false | 55.9% (68) | 0.3% (61) |
| webgl1 | 8 | false | true | 20.5% (1) | 0.2% (1) |
| webgpu | 8 | true | false | 14.9% (1) | 0.2% (1) |
| webgpu | 5.6 | true | false | 55.9% (68) | 0.3% (61) |
| webgpu | 8 | false | true | 20.5% (1) | 0.2% (1) |

## GPU compositing exactness (512², 8 translucent layers, raw composite readback)

| Backend | Shader math | vs Pixiful JS (float blendOver): RGB / alpha mismatches, max diff | vs integer blendNormal reference | JS float vs JS integer differing pixels |
|---|---|---|---|---:|
| webgl2-layers | integer blendNormal | 143123 / 9612 of 262144, max 3 | 0 / 0, max 0 | 144864 |
| webgl2-layers | float blendOver | 452 / 662 of 262144, max 1 | 143039 / 8978, max 3 | 144864 |
| webgpu-layers | integer blendNormal | 143123 / 9612 of 262144, max 3 | 0 / 0, max 0 | 144864 |

## Instances on one page

| Backend | N | Created | Lost (indices) | Create all ms | Redraw all ms | Console |
|---|---:|---:|---|---:|---:|---|
| canvas2d-current | 1 | 1 | 0 | 17.1 | 21.1 |  |
| canvas2d-current | 4 | 4 | 0 | 47.8 | 48.8 |  |
| canvas2d-current | 8 | 8 | 0 | 70.0 | 70.8 |  |
| canvas2d-current | 16 | 16 | 0 | 31.9 | 34.9 |  |
| canvas2d-current | 17 | 17 | 0 | 33.0 | 36.6 |  |
| canvas2d-current | 20 | 20 | 0 | 63.8 | 68.3 |  |
| canvas2d-current | 32 | 32 | 0 | 60.4 | 63.5 |  |
| canvas2d-split | 1 | 1 | 0 | 19.6 | 17.6 |  |
| canvas2d-split | 4 | 4 | 0 | 46.9 | 49.9 |  |
| canvas2d-split | 8 | 8 | 0 | 73.3 | 76.5 |  |
| canvas2d-split | 16 | 16 | 0 | 41.3 | 44.2 |  |
| canvas2d-split | 17 | 17 | 0 | 42.9 | 48.1 |  |
| canvas2d-split | 20 | 20 | 0 | 78.1 | 79.9 |  |
| canvas2d-split | 32 | 32 | 0 | 80.0 | 80.0 |  |
| webgl2 | 1 | 1 | 0 | 40.9 | 16.5 |  |
| webgl2 | 4 | 4 | 0 | 148.3 | 25.9 |  |
| webgl2 | 8 | 8 | 0 | 285.8 | 35.7 |  |
| webgl2 | 16 | 16 | 0 | 550.0 | 41.1 |  |
| webgl2 | 17 | 17 | 1 (0) | 664.9 | 63.2 | warning: WARNING: Too many active WebGL contexts. Oldest context will be lost. |
| webgl2 | 20 | 20 | 4 (0,1,2,3) | 742.4 | 38.3 | warning: WARNING: Too many active WebGL contexts. Oldest context will be lost. |
| webgl2 | 32 | 32 | 16 (0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15) | 1162.7 | 43.6 | warning: WARNING: Too many active WebGL contexts. Oldest context will be lost. |
| webgl1 | 1 | 1 | 0 | 45.7 | 18.3 | warning: WARNING: Too many active WebGL contexts. Oldest context will be lost. |
| webgl1 | 4 | 4 | 0 | 159.0 | 28.5 | warning: WARNING: Too many active WebGL contexts. Oldest context will be lost. |
| webgl1 | 8 | 8 | 0 | 323.6 | 42.5 | warning: WARNING: Too many active WebGL contexts. Oldest context will be lost. |
| webgl1 | 16 | 16 | 0 | 610.0 | 41.3 | warning: WARNING: Too many active WebGL contexts. Oldest context will be lost. |
| webgl1 | 17 | 17 | 1 (0) | 632.8 | 42.7 | warning: WARNING: Too many active WebGL contexts. Oldest context will be lost. |
| webgl1 | 20 | 20 | 4 (0,1,2,3) | 766.4 | 37.1 | warning: WARNING: Too many active WebGL contexts. Oldest context will be lost. |
| webgl1 | 32 | 32 | 16 (0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15) | 1195.9 | 38.0 | warning: WARNING: Too many active WebGL contexts. Oldest context will be lost. |
| webgpu | 1 | 1 | 0 | 39.6 | 22.4 |  |
| webgpu | 4 | 4 | 0 | 46.1 | 25.3 |  |
| webgpu | 8 | 8 | 0 | 77.8 | 43.0 |  |
| webgpu | 16 | 16 | 0 | 125.8 | 34.9 |  |
| webgpu | 17 | 17 | 0 | 135.4 | 42.5 |  |
| webgpu | 20 | 20 | 0 | 154.3 | 41.9 |  |
| webgpu | 32 | 32 | 0 | 239.3 | 52.7 |  |

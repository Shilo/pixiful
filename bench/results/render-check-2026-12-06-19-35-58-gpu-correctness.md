# Render check: chromium (msedge) 158.0.4370.61, GPU preset hardware, dpr 1

- Date: 2026-12-06T19:35:58.196Z
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); max texture 16384; WebGPU: {"vendor":"nvidia","architecture":"ampere","device":"","description":"","isFallbackAdapter":false,"timestampQuery":true}

## Correctness: displayed art vs nearest-neighbor magnification of the JS composite

Exact-match share of device pixels on the artwork (61x47 test doc, grid/onion/overlays off). Native = backend readback; screenshot = Playwright page screenshot of the composited page.

| Backend | Zoom | Opaque native | Opaque screenshot | Translucent exact / <=1 (native) | Transparent (checker) native | Boundary mismatches |
|---|---:|---:|---:|---:|---:|---:|
| canvas2d-current | 8 | 100.0% | 100.0% | 44.9% / 100.0% (max 1) | 100.0% | 0 |
| canvas2d-current | 3 | 100.0% | 100.0% | 44.9% / 100.0% (max 1) | 100.0% | 0 |
| canvas2d-current | 2.37 | 98.6% | 98.6% | 40.3% / 92.0% (max 186) | 89.3% | 921 |
| canvas2d-current | 5.6 | 99.7% | 99.7% | 43.1% / 96.6% (max 37) | 96.5% | 2003 |
| canvas2d-current | 0.61 | 93.3% | 93.3% | 35.6% / 79.6% (max 184) | 82.3% | 152 |
| canvas2d-split | 8 | 100.0% | 100.0% | 44.9% / 100.0% (max 1) | 100.0% | 0 |
| canvas2d-split | 3 | 100.0% | 100.0% | 44.9% / 100.0% (max 1) | 100.0% | 0 |
| canvas2d-split | 2.37 | 98.6% | 98.6% | 40.3% / 92.0% (max 186) | 89.3% | 921 |
| canvas2d-split | 5.6 | 99.7% | 99.7% | 43.1% / 96.6% (max 37) | 96.5% | 2003 |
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
| webgpu | 8 | 100.0% | 100.0% | 89.6% / 100.0% (max 1) | 100.0% | 0 |
| webgpu | 3 | 100.0% | 100.0% | 89.6% / 100.0% (max 1) | 100.0% | 0 |
| webgpu | 2.37 | 100.0% | 100.0% | 89.8% / 100.0% (max 1) | 100.0% | 0 |
| webgpu | 5.6 | 100.0% | 100.0% | 89.6% / 100.0% (max 1) | 100.0% | 0 |
| webgpu | 0.61 | 100.0% | 100.0% | 90.5% / 100.0% (max 1) | 100.0% | 0 |

## GPU compositing exactness (512², 8 translucent layers, raw composite readback)

| Backend | Shader math | vs Pixiful JS (float blendOver): RGB / alpha mismatches, max diff | vs integer blendNormal reference | JS float vs JS integer differing pixels |
|---|---|---|---|---:|
| webgl2-layers | integer blendNormal | 143123 / 9612 of 262144, max 3 | 0 / 0, max 0 | 144864 |
| webgl2-layers | float blendOver | 1851 / 662 of 262144, max 1 | 143432 / 8978, max 3 | 144864 |
| webgpu-layers | integer blendNormal | 143123 / 9612 of 262144, max 3 | 0 / 0, max 0 | 144864 |

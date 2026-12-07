# Render check: chromium (msedge) 158.0.4370.61, GPU preset hardware, dpr 1

- Date: 2026-12-06T20:11:02.734Z
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); max texture 16384; WebGPU: {"vendor":"nvidia","architecture":"ampere","device":"","description":"","isFallbackAdapter":false,"timestampQuery":true}

## Instances on one page

| Backend | N | Created | Lost (indices) | Create all ms | Redraw all ms | Console |
|---|---:|---:|---|---:|---:|---|
| canvas2d-current | 1 | 1 | 0 | 28.9 | 1.5 |  |
| canvas2d-current | 4 | 4 | 0 | 20.8 | 5.5 |  |
| canvas2d-current | 8 | 8 | 0 | 12.2 | 8.2 |  |
| canvas2d-current | 16 | 16 | 0 | 13.1 | 16.8 |  |
| canvas2d-current | 17 | 17 | 0 | 13.1 | 13.3 |  |
| canvas2d-current | 20 | 20 | 0 | 20.2 | 19.1 |  |
| canvas2d-current | 32 | 32 | 0 | 26.2 | 27.0 |  |
| canvas2d-split | 1 | 1 | 0 | 2.8 | 2.5 |  |
| canvas2d-split | 4 | 4 | 0 | 8.4 | 6.1 |  |
| canvas2d-split | 8 | 8 | 0 | 13.8 | 11.3 |  |
| canvas2d-split | 16 | 16 | 0 | 21.4 | 20.1 |  |
| canvas2d-split | 17 | 17 | 0 | 21.4 | 19.5 |  |
| canvas2d-split | 20 | 20 | 0 | 30.2 | 23.7 |  |
| canvas2d-split | 32 | 32 | 0 | 39.5 | 38.2 |  |
| webgl2 | 1 | 1 | 0 | 24.0 | 1.4 |  |
| webgl2 | 4 | 4 | 0 | 21.0 | 4.8 |  |
| webgl2 | 8 | 8 | 0 | 36.9 | 7.5 |  |
| webgl2 | 16 | 16 | 0 | 74.4 | 12.5 |  |
| webgl2 | 17 | 17 | 1 (0) | 80.5 | 16.7 | warning: WARNING: Too many active WebGL contexts. Oldest context will be lost. |
| webgl2 | 20 | 20 | 4 (0,1,2,3) | 106.7 | 17.5 | warning: WARNING: Too many active WebGL contexts. Oldest context will be lost. |
| webgl2 | 32 | 32 | 16 (0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15) | 164.4 | 21.8 | warning: WARNING: Too many active WebGL contexts. Oldest context will be lost. |
| webgl1 | 1 | 1 | 0 | 22.4 | 1.5 |  |
| webgl1 | 4 | 4 | 0 | 21.6 | 4.1 |  |
| webgl1 | 8 | 8 | 0 | 39.1 | 8.6 |  |
| webgl1 | 16 | 16 | 0 | 72.1 | 13.6 |  |
| webgl1 | 17 | 17 | 1 (0) | 76.2 | 13.7 | warning: WARNING: Too many active WebGL contexts. Oldest context will be lost. |
| webgl1 | 20 | 20 | 4 (0,1,2,3) | 93.3 | 16.1 | warning: WARNING: Too many active WebGL contexts. Oldest context will be lost. |
| webgl1 | 32 | 32 | 16 (0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15) | 147.1 | 20.3 | warning: WARNING: Too many active WebGL contexts. Oldest context will be lost. |
| webgpu | 1 | 1 | 0 | 57.0 | 3.1 |  |
| webgpu | 4 | 4 | 0 | 11.5 | 7.7 |  |
| webgpu | 8 | 8 | 0 | 20.4 | 10.4 |  |
| webgpu | 16 | 16 | 0 | 37.8 | 18.7 |  |
| webgpu | 17 | 17 | 0 | 45.4 | 20.2 |  |
| webgpu | 20 | 20 | 0 | 39.4 | 23.5 |  |
| webgpu | 32 | 32 | 0 | 69.8 | 39.9 |  |

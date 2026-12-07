# Render check: chromium (msedge) 158.0.4370.61, GPU preset hardware, dpr 1

- Date: 2026-12-06T19:37:12.589Z
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); max texture 16384; WebGPU: {"vendor":"nvidia","architecture":"ampere","device":"","description":"","isFallbackAdapter":false,"timestampQuery":true}

## Whole frame vs canvas2d-current (grid, onion, shadow, edge included)

| Backend | Zoom | Grid | Onion | Artwork pixels differing (max diff) | Off-artwork pixels differing (max diff) |
|---|---:|---|---|---:|---:|
| canvas2d-split | 8 | true | false | 0.0% (0) | 0.0% (0) |
| canvas2d-split | 5.6 | true | false | 0.0% (0) | 0.0% (0) |
| canvas2d-split | 8 | false | true | 0.0% (0) | 0.0% (0) |
| webgl2 | 8 | true | false | 16.0% (1) | 0.9% (1) |
| webgl2 | 5.6 | true | false | 56.2% (70) | 0.7% (65) |
| webgl2 | 8 | false | true | 33.0% (2) | 0.9% (1) |
| webgl1 | 8 | true | false | 16.0% (1) | 0.9% (1) |
| webgl1 | 5.6 | true | false | 56.2% (70) | 0.7% (65) |
| webgl1 | 8 | false | true | 33.0% (2) | 0.9% (1) |
| webgpu | 8 | true | false | 16.0% (1) | 0.9% (1) |
| webgpu | 5.6 | true | false | 56.2% (70) | 0.7% (65) |
| webgpu | 8 | false | true | 33.0% (2) | 0.9% (1) |

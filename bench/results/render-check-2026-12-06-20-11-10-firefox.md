# Render check: firefox 159.0, GPU preset default, dpr 1

- Date: 2026-12-06T20:11:10.811Z
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce GTX 980 Direct3D11 vs_5_0 ps_5_0), or similar; max texture 16384; WebGPU: {"adapter":null}

## Correctness: displayed art vs nearest-neighbor magnification of the JS composite

Exact-match share of device pixels on the artwork (61x47 test doc, grid/onion/overlays off). Native = backend readback; screenshot = Playwright page screenshot of the composited page.

| Backend | Zoom | Opaque native | Opaque screenshot | Translucent exact / <=1 (native) | Transparent (checker) native | Boundary mismatches |
|---|---:|---:|---:|---:|---:|---:|
| canvas2d-current | 8 | 100.0% | 100.0% | 30.5% / 98.9% (max 2) | 100.0% | 224 |
| canvas2d-current | 3 | 100.0% | 100.0% | 30.5% / 98.9% (max 2) | 100.0% | 64 |
| canvas2d-current | 2.37 | 98.6% | 98.6% | 29.4% / 97.4% (max 186) | 98.9% | 258 |
| canvas2d-current | 5.6 | 99.7% | 99.7% | 30.7% / 98.7% (max 16) | 99.7% | 407 |
| canvas2d-current | 0.61 | 0.2% | 0.2% | 0.4% / 1.4% (max 101) | 8.0% | 1033 |
| canvas2d-split | 8 | 100.0% | 100.0% | 30.5% / 98.9% (max 2) | 100.0% | 224 |
| canvas2d-split | 3 | 100.0% | 100.0% | 30.5% / 98.9% (max 2) | 100.0% | 64 |
| canvas2d-split | 2.37 | 98.6% | 98.6% | 29.4% / 97.4% (max 186) | 98.9% | 258 |
| canvas2d-split | 5.6 | 99.7% | 99.7% | 30.7% / 98.7% (max 16) | 99.7% | 407 |
| canvas2d-split | 0.61 | 0.2% | 0.2% | 0.4% / 1.4% (max 101) | 8.0% | 1033 |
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
| webgpu | 8 | error: page.evaluate: WebGPU is not available (no adapter). | | | | |
| webgpu | 3 | error: page.evaluate: WebGPU is not available (no adapter). | | | | |
| webgpu | 2.37 | error: page.evaluate: WebGPU is not available (no adapter). | | | | |
| webgpu | 5.6 | error: page.evaluate: WebGPU is not available (no adapter). | | | | |
| webgpu | 0.61 | error: page.evaluate: WebGPU is not available (no adapter). | | | | |

## Whole frame vs canvas2d-current (grid, onion, shadow, edge included)

| Backend | Zoom | Grid | Onion | Artwork pixels differing (max diff) | Off-artwork pixels differing (max diff) |
|---|---:|---|---|---:|---:|
| canvas2d-split | 8 | true | false | 0.0% (0) | 0.0% (0) |
| canvas2d-split | 5.6 | true | false | 0.0% (0) | 0.0% (0) |
| canvas2d-split | 8 | false | true | 0.0% (0) | 0.0% (0) |
| webgl2 | 8 | true | false | 25.5% (2) | 2.7% (1) |
| webgl2 | 5.6 | true | false | 44.9% (84) | 1.7% (6) |
| webgl2 | 8 | false | true | 37.4% (2) | 2.7% (1) |
| webgl1 | 8 | true | false | 25.5% (2) | 2.7% (1) |
| webgl1 | 5.6 | true | false | 44.9% (84) | 1.7% (6) |
| webgl1 | 8 | false | true | 37.4% (2) | 2.7% (1) |
| webgpu | 8 | | | error: page.evaluate: WebGPU is not available (no adapter). | |
| webgpu | 5.6 | | | error: page.evaluate: WebGPU is not available (no adapter). | |
| webgpu | 8 | | | error: page.evaluate: WebGPU is not available (no adapter). | |

## GPU compositing exactness (512², 8 translucent layers, raw composite readback)

| Backend | Shader math | vs Pixiful JS (float blendOver): RGB / alpha mismatches, max diff | vs integer blendNormal reference | JS float vs JS integer differing pixels |
|---|---|---|---|---:|
| webgl2-layers | integer blendNormal | 143123 / 9612 of 262144, max 3 | 0 / 0, max 0 | 144864 |
| webgl2-layers | float blendOver | 1851 / 662 of 262144, max 1 | 143432 / 8978, max 3 | 144864 |
| webgpu-layers | integer blendNormal | error: page.evaluate: WebGPU is not available (no adapter). | | |

## Instances on one page

| Backend | N | Created | Lost (indices) | Create all ms | Redraw all ms | Console |
|---|---:|---:|---|---:|---:|---|
| canvas2d-current | 1 | 1 | 0 | 8.3 | 7.3 | warning: [JavaScript Warning: "WebGPU is disabled by blocklist." {file: "http://127.0.0.1:52743/bench/browser/variants/render/backend-webgpu.mjs" line: 51}] |
| canvas2d-current | 4 | 4 | 0 | 17.1 | 14.2 |  |
| canvas2d-current | 8 | 8 | 0 | 22.0 | 18.2 |  |
| canvas2d-current | 16 | 16 | 0 | 24.7 | 18.8 |  |
| canvas2d-current | 17 | 17 | 0 | 25.7 | 20.4 |  |
| canvas2d-current | 20 | 20 | 0 | 27.6 | 20.3 |  |
| canvas2d-current | 32 | 32 | 0 | 38.7 | 26.6 |  |
| canvas2d-split | 1 | 1 | 0 | 8.6 | 8.7 |  |
| canvas2d-split | 4 | 4 | 0 | 15.3 | 17.1 |  |
| canvas2d-split | 8 | 8 | 0 | 25.6 | 23.1 |  |
| canvas2d-split | 16 | 16 | 0 | 32.1 | 23.9 |  |
| canvas2d-split | 17 | 17 | 0 | 28.5 | 24.3 |  |
| canvas2d-split | 20 | 20 | 0 | 31.5 | 26.2 |  |
| canvas2d-split | 32 | 32 | 0 | 40.8 | 32.8 |  |
| webgl2 | 1 | 1 | 0 | 208.3 | 2.2 | warning: [JavaScript Warning: "WebGL warning: drawArraysInstanced: Tex image TEXTURE_2D level 0 is incurring lazy initialization."] |
| webgl2 | 4 | 4 | 0 | 323.9 | 5.9 | warning: [JavaScript Warning: "WebGL context was lost." {file: "http://127.0.0.1:52743/bench/browser/variants/render/backend-webgl2.mjs" line: 181}]; warning: [ |
| webgl2 | 8 | 8 | 0 | 445.2 | 8.8 | warning: [JavaScript Warning: "WebGL context was lost." {file: "http://127.0.0.1:52743/bench/browser/variants/render/backend-webgl2.mjs" line: 181}]; warning: [ |
| webgl2 | 16 | 16 | 0 | 705.9 | 12.4 | warning: [JavaScript Warning: "WebGL context was lost." {file: "http://127.0.0.1:52743/bench/browser/variants/render/backend-webgl2.mjs" line: 181}]; warning: [ |
| webgl2 | 17 | 17 | 0 | 723.7 | 13.4 | warning: [JavaScript Warning: "WebGL context was lost." {file: "http://127.0.0.1:52743/bench/browser/variants/render/backend-webgl2.mjs" line: 181}]; warning: [ |
| webgl2 | 20 | 20 | 0 | 507.0 | 11.0 | warning: [JavaScript Warning: "WebGL context was lost." {file: "http://127.0.0.1:52743/bench/browser/variants/render/backend-webgl2.mjs" line: 181}]; warning: [ |
| webgl2 | 32 | 32 | 0 | 696.3 | 20.1 | warning: [JavaScript Warning: "WebGL context was lost." {file: "http://127.0.0.1:52743/bench/browser/variants/render/backend-webgl2.mjs" line: 181}]; warning: [ |
| webgl1 | 1 | 1 | 0 | 128.5 | 2.1 | warning: [JavaScript Warning: "WebGL context was lost." {file: "http://127.0.0.1:52743/bench/browser/variants/render/backend-webgl2.mjs" line: 181}]; warning: [ |
| webgl1 | 4 | 4 | 0 | 197.2 | 4.0 | warning: [JavaScript Warning: "WebGL context was lost." {file: "http://127.0.0.1:52743/bench/browser/variants/render/backend-webgl1.mjs" line: 183}]; warning: [ |
| webgl1 | 8 | 8 | 0 | 270.2 | 6.8 | warning: [JavaScript Warning: "WebGL context was lost." {file: "http://127.0.0.1:52743/bench/browser/variants/render/backend-webgl1.mjs" line: 183}]; warning: [ |
| webgl1 | 16 | 16 | 0 | 410.0 | 8.6 | warning: [JavaScript Warning: "WebGL context was lost." {file: "http://127.0.0.1:52743/bench/browser/variants/render/backend-webgl1.mjs" line: 183}]; warning: [ |
| webgl1 | 17 | 17 | 0 | 411.5 | 8.1 | warning: [JavaScript Warning: "WebGL context was lost." {file: "http://127.0.0.1:52743/bench/browser/variants/render/backend-webgl1.mjs" line: 183}]; warning: [ |
| webgl1 | 20 | 20 | 0 | 472.3 | 8.1 | warning: [JavaScript Warning: "WebGL context was lost." {file: "http://127.0.0.1:52743/bench/browser/variants/render/backend-webgl1.mjs" line: 183}]; warning: [ |
| webgl1 | 32 | 32 | 0 | 691.8 | 15.4 | warning: [JavaScript Warning: "WebGL context was lost." {file: "http://127.0.0.1:52743/bench/browser/variants/render/backend-webgl1.mjs" line: 183}]; warning: [ |
| webgpu | 1 | 0 | 0 | 0.1 | 0.0 | warning: [JavaScript Warning: "WebGL context was lost." {file: "http://127.0.0.1:52743/bench/browser/variants/render/backend-webgl1.mjs" line: 183}]; warning: [ errors: #0: WebGPU is not available (no adapter). |
| webgpu | 4 | 0 | 0 | 0.2 | 0.0 | warning: [JavaScript Warning: "WebGPU is disabled by blocklist." {file: "http://127.0.0.1:52743/bench/browser/variants/render/backend-webgpu.mjs" line: 51}] errors: #0: WebGPU is not available (no adapter). |
| webgpu | 8 | 0 | 0 | 0.2 | 0.0 | warning: [JavaScript Warning: "WebGPU is disabled by blocklist." {file: "http://127.0.0.1:52743/bench/browser/variants/render/backend-webgpu.mjs" line: 51}] errors: #0: WebGPU is not available (no adapter). |
| webgpu | 16 | 0 | 0 | 0.4 | 0.0 | warning: [JavaScript Warning: "WebGPU is disabled by blocklist." {file: "http://127.0.0.1:52743/bench/browser/variants/render/backend-webgpu.mjs" line: 51}] errors: #0: WebGPU is not available (no adapter). |
| webgpu | 17 | 0 | 0 | 0.4 | 0.0 | warning: [JavaScript Warning: "WebGPU is disabled by blocklist." {file: "http://127.0.0.1:52743/bench/browser/variants/render/backend-webgpu.mjs" line: 51}] errors: #0: WebGPU is not available (no adapter). |
| webgpu | 20 | 0 | 0 | 0.5 | 0.0 | warning: [JavaScript Warning: "WebGPU is disabled by blocklist." {file: "http://127.0.0.1:52743/bench/browser/variants/render/backend-webgpu.mjs" line: 51}] errors: #0: WebGPU is not available (no adapter). |
| webgpu | 32 | 0 | 0 | 0.8 | 0.0 | warning: [JavaScript Warning: "WebGPU is disabled by blocklist." {file: "http://127.0.0.1:52743/bench/browser/variants/render/backend-webgpu.mjs" line: 51}] errors: #0: WebGPU is not available (no adapter). |

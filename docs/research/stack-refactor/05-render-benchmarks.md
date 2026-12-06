# Render backend benchmarks: Canvas 2D, split Canvas 2D, WebGL 2, WebGL 1, WebGPU, and GPU compositing

6 December 2026. Measurements for the display-backend decision in the stack refactor. It uses the harness and statistics in [04-benchmark-methodology.md](04-benchmark-methodology.md), the seam and invariants in [03-render-coupling-audit.md](03-render-coupling-audit.md), and tests the claims in [01-render-backends.md](01-render-backends.md). Nothing in `src/` changed. Prototype code is in `bench/browser/variants/render/`; raw summaries are in `bench/results/render-*.md`.

## Summary and recommendation

- **Default display backend: WebGL 2, split from a separate 2D vector canvas.** Full-frame present is about 2x faster than today's Canvas 2D at fit (256 fit dpr 2: 1.24 -> 0.66 ms; 2048 fit: 1.73 -> 0.88 ms, 8/8 rounds), strokes at fit 0.45x (1024: 1.44 -> 0.64 ms), full re-upload 0.63x (2048: 9.83 -> 6.19 ms), and CPU submit per frame drops from 0.07-0.38 ms to 0.015-0.16 ms. It is the only GPU backend that is 100% byte-exact on opaque pixels at every zoom, in every browser tested.
- **The split matters more than the GPU for overlay ticks:** marching ants and cursor moves over 4K x8 cost 2.9-3.9 ms on today's single canvas and 0.8-1.9 ms with any split design (6/6 rounds).
- **Fallback: Canvas 2D** (split, same vector layer) for no WebGL 2, context loss or eviction (WebGL caps at 16 contexts per page in Chromium and WebKit), and `MAX_TEXTURE_SIZE` below the document. It is exact only at integer zoom (98.6% at 2.37x, 93.3% at 0.61x).
- **Drop WebGL 1:** never distinguishable from WebGL 2, larger, and Canvas 2D is the better fallback.
- **WebGPU does not earn the default:** 120-160 ms device and pipeline init (vs 10 ms for WebGL 2), async setup, no adapter in Firefox or WebKit headless, and no per-frame gain once its 3 ms sync artifact is removed. Revisit only for hosts with many instances (one shared device, no 16-context cap).
- **The 4K bottleneck is JS compositing, not display.** Every display backend presents a 4K x8 stroke frame in 2-6 ms with the dirty composite at 0.05 ms, but a frame switch or document open recomposites everything: 4K x8 = 662 ms (2.3 s at 4x CPU throttle). GPU compositing (WebGL 2 RGBA8UI array) cuts that to about 100 ms (7x) and 4K x8 init from 580 to 258 ms, but doubles layer memory (4K x8: 330 -> 520 MiB) and is not byte-identical to Pixiful's float compositor (integer Aseprite blend differs on 55% of pixels by up to 3; a float shader port differs on 0.7% by 1). Do ADR-0003's cached below/above composites first; treat GPU compositing as an opt-in large-document mode that needs an owner decision on exactness.

## What the owner asked about first: HD and 4K documents

Documents are built with Pixiful's real `PixelDocument`: a full-coverage photographic-like opaque base and upper layers with about 40% coverage, half opaque and half translucent, at layer opacities 1, 0.8, 1, 0.6, 1, 0.9, 0.5, 1. "JS composite" is Pixiful's own compositor (from `dist/core.js`) feeding a display backend; `webgl2-layers` and `webgpu-layers` upload layer cels and composite in the shader instead. Edge 158, RTX 3070 Ti, CPU 1x, 1440x900 stage unless noted. Each cell: median ms (ratio to `canvas2d-current`, rounds won). Throttled (mobile-proxy) results are in "Mobile" below.

### (a) Continuous strokes (Lissajous pencil line on the top layer, dirty rect per frame)

| Document | canvas2d-current | canvas2d-split | webgl2 | webgl1 | webgpu | webgl2-layers | webgpu-layers |
|---|---:|---:|---:|---:|---:|---:|---:|
| HD x1 | 2.05 (p95 3.33) | 3.81 (1.86, 0/8) | 1.31 (0.64, 7/8) | 1.44 (0.70, 6/8) | 4.77 | 1.86 (0.91, 5/8) | 4.77 |
| HD x4 | 3.12 | 5.96 (1.91) | 3.69 (1.19, 3/8) | 3.60 (1.15) | 6.62 | 3.48 (1.12) | 5.40 |
| HD x8 | 4.07 | 5.07 (1.25) | 3.13 (0.77, 8/8) | 3.23 (0.79, 8/8) | 5.56 | 4.77 (1.17) | 5.89 |
| 4K x1 | 4.92 (p95 6.58) | 6.26 (1.27) | 3.70 (0.75, 7/8) | 4.25 (0.86, 8/8) | 6.34 | 4.24 (0.86, 6/8) | 6.41 |
| 4K x4 | 4.66 (p95 5.79) | 6.51 (1.40) | 4.21 (0.90, 6/8) | 3.88 (0.83, 4/8) | 6.00 | 4.49 (0.96) | 7.70 |
| 4K x8 | 4.24 (p95 6.27) | 5.54 (1.31) | 4.05 (0.96, 4/8) | 1.97 (0.46, 8/8) | 5.67 | **1.77 (0.42 [0.30, 0.60], 8/8)** | 6.32 |
| 4K x8, dpr 2 | 3.23 (p95 5.26) | 4.01 (1.24) | 2.00 (0.62, 7/8) | 2.15 (0.67, 6/8) | *5.02* | 2.59 (0.80, 6/8) | *5.34* |

- **The dirty JS composite is negligible**: 0.006 ms (1 layer) to 0.055 ms (4K, 8 layers) per stroke frame. Pixiful's dirty-rect compositor already handles 4K strokes; nothing in the stroke path scales with document size except the display's draw of the visible area.
- Every backend presents a 4K stroke frame in 2 to 6 ms including the full GPU sync, with p95 under 9 ms: **all are inside a 60 Hz budget on this machine**. WebGL 2 wins most rounds (0.62 to 0.96x) but few comparisons resolve at this noise level. CPU submit per frame: canvas2d 0.19 to 0.38 ms, webgl2 0.06 to 0.16, webgpu 0.16 to 0.31, layered 0.13 to 0.28.
- GPU compositing does not help strokes: the shader composites 8 layers per screen pixel every frame, so its per-frame GPU cost is higher, and the dirty upload it saves was already only 0.05 ms. The one "faster" verdict (4K x8 webgl2-layers) sits next to webgl1 at the same 0.46 and webgl2 at 0.96 in the same run, which points to run-order noise more than a real effect.

### (b) Full re-upload / frame switch (recompose everything, upload, present)

| Document | canvas2d-current | of which JS composite | webgl2 | webgpu | webgl2-layers | webgpu-layers |
|---|---:|---:|---:|---:|---:|---:|
| HD x1 | 7.81 | 3.67 | 8.94 (1.14) | 11.3 | 5.18 (0.66, 5/6) | 6.02 (0.77, 5/6) |
| HD x4 | 80.5 | 69.9 | 81.8 (1.02) | 85.9 | 15.0 (0.19, 6/6) | 31.3 (0.39, 6/6) |
| HD x8 | 181 | 167 | 185 (1.02) | 182 | 44.3 (0.25, 6/6) | 44.1 (0.24, 6/6) |
| 4K x1 | 35.2 | 13.5 | 28.9 (0.82, 4/6) | 35.8 | 17.6 (0.50, 6/6) | 17.2 (0.49, 5/6) |
| 4K x4 | 285 | 264 | 283 (0.99, "equivalent ±2%") | 278 | 37.3 (0.13 [0.11, 0.18], 6/6) | 41.8 (0.15 [0.14, 0.16], 6/6) |
| 4K x8 | 691 (p95 703) | 662 | 687 (0.99) | 691 | **97.4 (0.14 [0.13, 0.18], 6/6)** | **107 (0.15 [0.14, 0.17], 6/6)** |

(canvas2d-split and webgl1 track canvas2d-current and webgl2 within ±10%.) **This is the large-document bottleneck, and no display backend touches it**: switching to a 4K, 8-layer frame costs about 660 ms of JS compositing whichever backend shows the result (35 ms for a single-layer 4K frame, where the 31.6 MiB upload itself is 15 to 20 ms). Uploading the 8 cels and compositing in the shader cuts the switch to about 100 ms (7x, 6/6 rounds; the printed verdict cannot reach significance with 6 rounds and Holm, see Setup), at the cost of exactness and memory (below). The cheaper first step is the cached below/above composites from ADR-0003, which remove the recomposite from the common paths (strokes, selected-layer edits) without touching exactness.

### (c) Pan and zoom on 4K x8

Pan at 60 Hz in rAF, one synced frame per callback, measured under the 4x CPU throttle (the unthrottled GPU run of this scenario hung in its first attempt and was not repeated in time):

| Zoom | canvas2d-current | canvas2d-split | webgl2 | webgl1 | webgpu | webgl2-layers | webgpu-layers |
|---|---:|---:|---:|---:|---:|---:|---:|
| fit, CPU 4x | 6.17 (p95 9.84, submit 1.21) | 7.25 (1.18) | 3.46 (0.56, 6/6, submit 0.37) | 4.97 (0.81) | 5.51 (0.89) | 3.80 (0.62, 5/6) | 3.91 (0.63, 5/6) |
| 4, CPU 4x | 4.66 (p95 10.6) | 6.27 (1.35) | 4.67 (1.00) | 4.09 (0.88) | 5.48 (1.18) | 3.68 (0.79, 5/6) | 4.29 (0.92) |

No backend dropped a frame (rAF interval p95 16.7 ms everywhere). WebGL 2 roughly halves the frame cost at fit, where the Canvas 2D path scales the whole 4K composite and draws the shadow; at 4x zoom the visible area is small and the backends are level. Pan never touches the composite, so layer count does not matter for any display backend.

### (d) Overlay-only ticks over 4K x8 (marching ants, cursor move)

| Zoom | canvas2d-current | canvas2d-split | webgl2 | webgl1 | webgpu | webgl2-layers | webgpu-layers |
|---|---:|---:|---:|---:|---:|---:|---:|
| fit | 2.88 (p95 5.13) | 1.60 (0.56, 6/6) | 1.16 (0.40, 6/6) | 1.66 (0.58, 5/6) | 1.93 (0.67, 4/6) | 0.90 (0.31, 6/6) | 1.14 (0.40, 6/6) |
| 1 | 3.88 (p95 5.50) | 1.62 (0.42, 6/6) | 1.44 (0.37, 6/6) | 1.76 (0.45, 6/6) | 1.90 (0.49, 6/6) | 0.83 (0.21, 6/6) | 1.11 (0.29, 6/6) |

Today's single canvas redraws the 4K pixel layer for every ants tick and cursor move (CPU submit 0.26 to 0.58 ms); any split design redraws only the vector canvas (0.02 to 0.03 ms CPU) and is 2 to 4x faster, 6/6 rounds. Differences between split designs are within this run's noise (the layered variants draw exactly the same vector layer as webgl2).

### (e) Init and first frame for 4K (cold page, includes building the composite)

| Document | canvas2d-current | webgl2 | webgl1 | webgpu | webgl2-layers | webgpu-layers |
|---|---:|---:|---:|---:|---:|---:|
| 4K x1 | 61.9 (JS composite 21.2) | 55.4 (ctx 4.2, program 6.0) | 58.0 | *183* (device 77, pipeline 119) | 36.8 (0.60, 8/8) | *183* |
| 4K x8 | 580 (JS composite 536) | 588 | 576 | *711* (device 92, pipeline 135) | **258 (0.44, 8/8)** | **396 (0.68, 8/8)** |

Opening a 4K, 8-layer document costs about 0.58 s on every display backend, nearly all JS compositing; GPU compositing halves it. WebGPU adds about 120 to 130 ms of device and pipeline creation to the first frame (see "Init cost").

### (f) Memory

See "Memory at 4K" below: 4K x8 is about 330 MiB with any display backend and about 520 MiB with GPU compositing, which keeps a full GPU copy of every cel.

## Setup

- Machine: Windows 11, i7-13700K (24 logical), RTX 3070 Ti, 32 GiB. Node 25. Playwright 1.65.1.
- **Chromium runs use Microsoft Edge 158 (`--channel msedge`) headless with `--gpu hardware`** (ANGLE D3D11 on the RTX 3070 Ti). Playwright's own Chromium 159 build cannot create a WebGPU device on Windows (`requestDevice` fails: `DynamicLib.Open: dxcompiler.dll`, measured again today), so Edge is the only way to run all five backends in one browser. SwiftShader runs use Playwright's Chromium 159 headless shell with `--gpu swiftshader` (software WebGL and a fallback WebGPU adapter). Firefox 159 and WebKit 27.2 are Playwright's builds; neither exposes a WebGPU adapter headless.
- Stage: 1440x900 CSS px at dpr 1 (1440x900 device px) unless a table says dpr 2 (2880x1800).
- **The machine was heavily loaded** throughout: other agents ran their own browser benchmarks at the same time, host CPU was 45 to 100% busy and the calibration loop ranged from 0.39 to 1.35 ms (median about 0.46). Interleaved rounds keep this drift from biasing any one backend, but it widens every interval. Many MDEs are ±20 to ±60%. Effects smaller than that are not resolved here, and "no significant difference" in this report usually means "not resolved", not "the same".
- Verdict rule (04): Holm-adjusted Mann-Whitney on per-round medians and a clustered bootstrap CI of the median ratio. With 6 to 8 rounds and 20 to 40 comparisons per run, the smallest possible Holm-adjusted p is above 0.05 for runs of 6 rounds, so a 7x effect that wins 6/6 rounds can still print "no significant difference". The tables therefore also show rounds won; read a CI far from 1 plus N/N rounds won as a clear effect, and treat the printed verdict as the conservative floor.

## Prototypes

All code is in `bench/browser/variants/render/`. The backends are plain modern JavaScript with JSDoc types, written to seed `src/ui/render/`; the bench glue is separate.

| File | Role |
| --- | --- |
| `common.mjs` | Backend-independent parts: `FramePlan` (view, checker cell, grid flag, theme), `viewFor`, `checkerCell`, the hit-testing pixel formula `docIndex`, a cached CSS color parser, `packUniforms` (10 `vec4` uniforms shared by GLSL and WGSL), stage and canvas stacking, and `drawVectorLayer` (selection ants and brush cursor, as `viewport.ts` draws them). |
| `backend-canvas2d.mjs` | A and B. Today's `draw()` pixel layer line for line: bed `fillRect`, artboard `shadowBlur` fill, `paintChecker` with one `fillRect` per alternate cell, onion `drawImage` at `globalAlpha`, `drawImage` of the 1x composite canvas (`putImageData` dirty upload), grid `fillRect`s, edge `strokeRect`. `split: true` adds a transparent 2D canvas on top. |
| `backend-webgl2.mjs` | C. One full-screen triangle. RGBA8 texture (`texStorage2D`), dirty rects uploaded straight out of the full-width buffer with `UNPACK_ROW_LENGTH` and `SKIP_PIXELS/ROWS` (no JS copy), `UNPACK_PREMULTIPLY_ALPHA_WEBGL` false, no color-space conversion, `texelFetch`. Fragment shader computes bed, an analytic Gaussian artboard shadow (erf box blur, sigma = shadowBlur / 2), the document-anchored checker, onion, artwork, grid and edge hairline. `alpha: false`, so the drawing buffer is opaque and `premultipliedAlpha` has no effect; `mix(base, art, 1.0)` returns the art color, so opaque pixels are byte-exact. Context loss: `preventDefault`, rebuild and re-upload on restore. |
| `backend-webgl1.mjs` | D. Same shader in GLSL ES 1.00: `texture2D` with `NEAREST` at texel centers, a 3-vertex buffer, `texImage2D` allocation, and a JS row gather into a scratch buffer for dirty rects (no `UNPACK_ROW_LENGTH`). Uses `highp` when the fragment stage has it. |
| `backend-webgpu.mjs` | E. Same shader in WGSL with `textureLoad` (no sampler), `rgba8unorm` texture, `queue.writeTexture` of the dirty rect with `offset` and `bytesPerRow` into the full buffer, `alphaMode: "opaque"`, `colorSpace: "srgb"`, preferred canvas format (`bgra8unorm` here). One page-wide `GPUDevice` shared by every instance; pipeline cached per device. |
| `backend-webgl2-layers.mjs` | F, GPU compositing. Layer cels in one `RGBA8UI` 2D array texture; the shader composites the stack per screen pixel with Aseprite's integer `blendNormal` (mode 0) or a float port of Pixiful's `blendOver` (mode 1), then paints it like C. A stroke uploads one layer's dirty rect; a frame switch uploads N layers. |
| `backend-webgpu-layers.mjs` | G, GPU compositing in a WebGPU render pass (`rgba8uint` array texture, integer `blendNormal`, WGSL `i32` division truncates like C++). |
| `harness.mjs` | Bench glue: workloads, per-frame sync, memory estimate, rAF pan. |
| `docs.mjs` | HD/4K test documents built with Pixiful's real `PixelDocument` from `/dist/core.js`: a full-coverage photographic-like opaque base layer and upper layers with about 40% coverage (half opaque, half translucent) and layer opacities 1, 0.8, 1, 0.6, 1, 0.9, 0.5, 1. Also the integer reference compositor. |
| `check.mjs` | Correctness, cross-backend, GPU-compositing exactness, instance and cold-init probes, driven by `bench/browser/render-check.mjs`. |

Tools: `bench/browser/render-suite.mjs` (the run matrix below), `render-check.mjs`, `render-bytes.mjs`, `render-summary.mjs` (condenses result JSON into the tables here). `run.mjs` gained a `--dpr` option.

Not prototyped: rulers, host overlays, floating overhang, mirror axes (all vector-layer work that is the same 2D code in every backend), context-loss fallback to 2D, the play cache, and the tiling fallback for small `MAX_TEXTURE_SIZE`.

## What each timing means

- **Frame latency (loop).** Each iteration runs one frame of the workload and then waits for it to finish (`sync2d`, `syncGl` or `syncGpu`). The sample is wall time per iteration, so it includes the backend's **synchronization floor** (table below). It is a stroke-to-pixel style number, not throughput.
- **rAF frame cost.** One frame per `requestAnimationFrame`, the way the editor runs. Sample = rAF callback start to synced work; the run also records rAF intervals, the share of dropped frames and the CPU submit time.
- **Submit ms** (in every table) is main-thread CPU time for the frame before the sync. For GPU backends it is the cost the editor actually pays per frame when it does not wait for the GPU.

### The synchronization floor, and a WebGPU artifact

| Backend | Sync-only floor, median ms [95% CI] | p95 |
| --- | --- | ---: |
| canvas2d-current | 0.45 [0.44, 0.46] | 0.54 |
| canvas2d-split (two canvases) | 0.89 [0.87, 0.91] | 1.00 |
| webgl2 (GL + vector canvas) | 0.67 [0.65, 0.68] | 0.76 |
| webgl1 | 0.68 [0.66, 0.69] | 0.76 |
| webgpu (GPU + vector canvas) | 0.59 [0.58, 0.60] | 0.66 |

Split backends sync two canvases, so their floor is higher; subtract the floor before reading small differences.

**WebGPU outside rAF resolves about 3 ms late.** In Edge 158, `device.queue.onSubmittedWorkDone()` after any submitted GPU work, even a bare clear of an offscreen texture, resolved in 3.00 ms (median of 40) when called from a task, against 0.10 ms with nothing submitted and 0.80 ms for the same clear inside a rAF callback. `mapAsync` behaves the same (3.0 ms). It is Chromium's completion polling, not GPU work: the CPU submit time for WebGPU frames was 0.08 to 0.3 ms. So **every back-to-back loop number for WebGPU below is inflated by about 3 ms** and the WebGPU "slower" verdicts in loop tables are a measurement artifact. The rAF tables are the fair comparison for WebGPU. (01 reported the same 3 ms and called it a promise round trip.)

## Small-document results (Edge 158, RTX 3070 Ti, CPU 1x)

Loop timing (one frame plus sync per iteration). Each cell is the median ms, then the ratio to `canvas2d-current` with its 95% CI and the rounds won. **Bold** = printed verdict "faster"; *italic* = printed verdict "slower". WebGPU cells carry the ~3 ms sync artifact. Full tables with p95 and MDE: `node bench/browser/render-summary.mjs <scenario> gpu`.

| Scenario | canvas2d-current | canvas2d-split | webgl2 | webgl1 | webgpu |
|---|---:|---:|---:|---:|---:|
| Present, 256 fit, dpr 2 | 1.24 | *1.39 (1.12 [1.05, 1.21], 1/8)* | **0.66 (0.53 [0.49, 0.58], 8/8)** | **0.67 (0.54, 8/8)** | *3.56 (2.87)* |
| Present, 256 x8, dpr 2 | 0.85 | *1.12 (1.32)* | **0.64 (0.76 [0.69, 0.86], 8/8)** | **0.62 (0.73, 8/8)** | *3.52* |
| Present, 2048 fit, dpr 2 | 1.73 | 1.94 (1.12, 2/8) | **0.88 (0.51 [0.46, 0.55], 8/8)** | **0.88 (0.51, 8/8)** | *3.96* |
| Present, 2048 x8, dpr 2 | 1.17 | *1.71 (1.46)* | 0.85 (0.72 [0.65, 0.87], 8/8) | 0.96 (0.82, 5/8) | *4.05* |
| Stroke 8x8, 256 x8 | 0.60 | *1.08 (1.78)* | 0.67 (1.11 [0.97, 1.36], 4/10) | 0.65 (1.08, 4/10) | *3.54* |
| Stroke 8x8, 256 fit | 0.75 | *1.15 (1.53)* | 0.65 (0.86 [0.65, 0.92], 10/10) | 0.67 (0.89, 8/10) | *3.52* |
| Stroke 8x8, 1024 x8 | 0.81 | *1.23 (1.53)* | 0.78 (0.97 [0.80, 1.18], 6/10) | 0.79 (0.98, 5/10) | *3.53* |
| Stroke 8x8, 1024 fit | 1.44 | 1.74 (1.21, 1/10) | **0.64 (0.45 [0.36, 0.50], 10/10)** | **0.67 (0.46, 10/10)** | *3.48* |
| Overlay only, 256 fit | 0.77 | **0.45 (0.59, 10/10)** | **0.48 (0.62 [0.54, 0.72], 10/10)** | **0.48 (0.63)** | **0.47 (0.62)** |
| Overlay only, 256 x8 | 0.75 | **0.56 (0.75, 9/10)** | **0.53 (0.71, 10/10)** | **0.52 (0.69)** | **0.57 (0.76)** |
| Overlay only, 1024 fit | 1.94 | **0.54 (0.28 [0.23, 0.35], 10/10)** | **0.56 (0.29 [0.27, 0.33], 10/10)** | **0.58 (0.30)** | **0.60 (0.31)** |
| Overlay only, 1024 x8 | 1.19 | **0.85 (0.71, 9/10)** | 0.79 (0.67, 9/10) | 0.83 (0.70, 9/10) | 0.82 (0.69, 10/10) |
| Full re-upload, 1024 fit | 3.56 | 4.09 (1.15, 3/10) | **2.19 (0.61 [0.53, 0.70], 10/10)** | **2.13 (0.60, 9/10)** | *5.08 (1.43)* |
| Full re-upload, 2048 fit | 9.83 | *11.7 (1.19)* | **6.19 (0.63 [0.57, 0.70], 9/10)** | 6.33 (0.64, 9/10) | 9.56 (0.97, 4/10) |
| Onion 0.35, 256 x8 | 0.96 | 1.58 (1.65, 1/8) | 1.11 (1.16 [0.94, 1.40], 2/8) | 1.19 (1.24, 1/8) | *2.52* |
| Onion 0.35, 1024 x8 | 1.30 | 2.30 (1.77, 0/8) | 1.38 (1.06 [0.87, 1.32], 4/8) | 1.39 (1.07, 5/8) | 2.82 (2.17, 1/8) |

Pan at 60 Hz (rAF, one frame per callback, synced, 256 and 2048 at fit and x8): every backend took 2.7 to 6.1 ms median per frame, nothing dropped frames, and **no comparison was significant** (MDEs ±14 to ±102%; for example 2048 fit canvas2d 4.82, webgl2 4.06 [ratio 0.84, CI 0.79 to 1.46], webgpu 4.35). The per-frame CPU submit time is the clearer signal: canvas2d 0.09 to 0.21 ms, webgl 0.06 to 0.075, webgpu 0.13 to 0.16.

N instances (all instances redrawn per tick, 256 fit): 1/4/8/20 instances cost canvas2d 1.30/5.39/10.9/15.6 ms and webgl2 1.43/6.58/9.41/20.1 ms (no significant differences); at 20 instances, 4 WebGL contexts were lost (see "Many instances").

Reading:

- **Full-frame present: WebGL 2 is about 2x faster than today's Canvas 2D at fit** (0.51 to 0.54x, 8/8 rounds), and about 0.72 to 0.76x at x8. Most of the Canvas 2D cost at fit is the `shadowBlur` artboard fill and the per-cell checker; WebGL 2 draws both in one pass. CPU submit time drops from 0.07 to 0.18 ms to 0.015 to 0.03 ms per frame.
- **Strokes:** at high zoom the 8x8 dirty upload is too small for any backend to differ; at fit on 1024 WebGL 2 is 0.45x (10/10).
- **Overlay-only ticks (marching ants, cursor):** any split design is 1.3 to 3.6x faster, because the pixel layer is not redrawn at all. That holds for split Canvas 2D too; it is the split, not the GPU.
- **Split Canvas 2D is slower on every pixel-layer frame** (1.1 to 1.8x), partly because it pays two canvas syncs (floor 0.89 vs 0.45 ms) and partly because it still draws the checker and shadow on the CPU-side 2D path.
- **WebGL 1 is indistinguishable from WebGL 2** everywhere it runs; it buys nothing that WebGL 2 does not.
- **Full re-upload** of a 2048 document is 0.63x on WebGL 2 (`texSubImage2D` of 16 MiB vs `putImageData` plus `drawImage`). WebGPU's `writeTexture` is level with Canvas 2D here even after subtracting the 3 ms artifact.

## Correctness

`node bench/browser/render-check.mjs` draws a 61x47 test document (40% opaque, 25% translucent with alpha 1..254, 35% transparent; grid, onion and overlays off) and compares every device pixel whose center lies on the artwork with the expected display: the document pixel `floor((device + 0.5 - pan) / zoom)` (the hit-testing formula, audit H6); opaque pixels must equal the composite bytes, transparent ones the checker color, translucent ones `round(checker + (color - checker) * a / 255)`. "Native" reads the backend back (`getImageData`, `readPixels`, `copyTextureToBuffer`); "screenshot" is a Playwright screenshot of the composited page, decoded with no color conversion. Zoom 8 and 3 are integer; 2.37, 5.6 (a typical fit) and 0.61 are fractional.

Edge 158, RTX 3070 Ti, dpr 1 (`bench/results/render-check-2026-12-06-19-35-58-gpu-correctness.md`):

| Backend | Zoom | Opaque exact (native) | Opaque exact (screenshot) | Translucent exact / within 1 | Transparent (checker) exact | Mismatches > 1 at pixel boundaries |
|---|---:|---:|---:|---:|---:|---:|
| canvas2d-current and -split | 8, 3 | 100% | 100% | 44.9% / 100% (max 1) | 100% | 0 |
| canvas2d-current and -split | 2.37 | 98.6% | 98.6% | 40.3% / 92.0% (max 186) | 89.3% | 921 |
| canvas2d-current and -split | 5.6 | 99.7% | 99.7% | 43.1% / 96.6% (max 37) | 96.5% | 2,003 |
| canvas2d-current and -split | 0.61 | 93.3% | 93.3% | 35.6% / 79.6% (max 184) | 82.3% | 152 |
| webgl2, webgl1, webgpu (identical) | 8, 3, 5.6 | **100%** | **100%** | 89.6% / 100% (max 1) | **100%** | 0 |
| webgl2, webgl1, webgpu | 2.37 | **100%** | **100%** | 89.8% / 100% (max 1) | **100%** | 0 |
| webgl2, webgl1, webgpu | 0.61 | **100%** | **100%** | 90.5% / 100% (max 1) | **100%** | 0 |

- **Every GPU backend shows opaque artwork byte-identical to the JS composite at every zoom, integer or fractional, natively and in the page screenshot**, on the NVIDIA GPU, on SwiftShader, in Firefox and in WebKit (same numbers in `render-check-*-swiftshader.md`, `-firefox.md`, `-webkit.md`; on SwiftShader even the translucent pixels are 100% exact). Straight-alpha RGBA8 upload, `texelFetch`/`textureLoad` or texel-center `NEAREST`, an opaque drawing buffer and `mix(base, art, 1.0)` are enough; nothing else was needed.
- **Canvas 2D is exact only at integer zoom.** At fractional zoom (the default `fit("exact")` view) `drawImage` chooses a different source pixel than hit testing for some device columns and rows (all mismatches above 1 sit on pixel boundaries), and `paintChecker`'s fractional cell edges are antialiased. So today the pixel under the pointer is not always the pixel painted there, by up to 1 device pixel at boundaries. Firefox is worse: at zoom 0.61 its `drawImage` downscale matched only 0.2% of opaque pixels and 8% of checker pixels (it filters even with smoothing off). The GPU backends fix this as a side effect, because the shader uses the hit-testing formula.
- Translucent pixels over the checker: GPU float blending is exact for 89.6% and within 1 for 100%; Chromium's premultiplied 8-bit `drawImage` is exact for 44.9% and within 1 for 100% (Firefox 30.5% / 98.9%, max 2). No test pins these (audit H5); the GPU is closer to the exact value.

**Whole-frame comparison with today's renderer** (grid, onion, shadow and edge on; `render-check-*-gpu-cross.md`): canvas2d-split is pixel-identical to canvas2d-current. The GPU backends differ by at most 1 (grid blending and the analytic shadow) at integer zoom, 2 with the onion skin, and up to 70 at zoom 5.6, where today's grid lines and edge hairline are antialiased across two device columns and the shader draws them crisp in one. The analytic erf shadow is within 1 of Skia's `shadowBlur` everywhere off the artwork (0.9% of pixels differ by 1).

### GPU compositing exactness

`layeredExactness` composites 8 translucent layers (no opaque base, random per-pixel alpha, layer opacities 1, 0.8, 1, 0.6, 1, 0.9, 0.5, 1) of a 512x512 document on the GPU, reads the raw composite back (RGB pass, alpha pass) and compares it with Pixiful's JS compositor (`doc.composite`, float `blendOver`) and with the integer Aseprite `blendNormal` reference (`src/core/blend.ts`). Same results on NVIDIA D3D11, SwiftShader, Firefox and WebKit:

| GPU shader math | vs Pixiful JS compositor (float `blendOver`): RGB / alpha mismatches of 262,144, max diff | vs integer `blendNormal` reference |
| --- | --- | --- |
| Integer `blendNormal` (WebGL 2 `RGBA8UI` array; WebGPU `rgba8uint` array) | 143,123 / 9,612, max 3 | **0 / 0** |
| Float port of `blendOver` (WebGL 2) | 1,851 / 662, max 1 (SwiftShader: 452 / 662) | 143,432 / 8,978, max 3 |

- The integer formulation is **bit-exact on every GPU and browser tested**, confirming 01. But Pixiful's normal layers use the float `blendOver`, and the two JS compositors disagree with each other on **144,864 of 262,144 pixels (55%), by up to 3** for this stack. Exact GPU compositing therefore requires changing the reference compositor (and exported bytes of translucent stacks) to integer math. That is an owner decision with export consequences, not a renderer detail.
- A float GPU port is within 1 everywhere but differs on 0.7% of pixels and differs between GPUs (452 on SwiftShader against 1,851 on NVIDIA). Usable for display only, never for exports.

## Init cost

Cold page (fresh page per sample, 256 document, Edge 158, CPU 1x): canvas2d 4.5 ms to synced (6.3 presented), split 5.4, webgl2 10.7 (context 4.6, program 6.3), webgl1 11.2, **webgpu 160 ms** (device 108, pipeline ready at 153, presented 172). At 4x CPU throttle: canvas2d 16.0, split 18.5, webgl2 31.0, webgl1 24.8, webgpu 137 (verdicts "slower" for all GPU backends). 4K documents: see (e) above; at 4x throttle 4K x1 opens in 168 ms on canvas2d, 153 on webgl2, 63 with webgl2-layers and 245 on webgpu, and 4K x8 in 2.4 s on every display backend (2.3 s of it JS compositing) vs 276 ms with webgl2-layers and 520 ms with webgpu-layers.

WebGL 2's extra 6 ms is shader compilation and can be hidden by creating the context while the document loads; WebGPU's 100+ ms device request cannot be made synchronous and shows up as a blank first frame unless a Canvas 2D frame is drawn first. A fresh-browser cold-init pass (`render-check.mjs --only cold`) was not run in this session.

## Many instances on one page

`render-check.mjs` creates N instances of one backend on one page (tiles of a 1440x900 stage, a 64² document each), draws each, waits two frames, redraws all and reports which contexts are lost (`bench/results/render-check-*-gpu-instances.md`, `-firefox.md`, `-webkit.md`, `-swiftshader.md`):

| Backend | Edge 158 (GPU) | WebKit 27.2 | Firefox 159 | SwiftShader |
| --- | --- | --- | --- | --- |
| canvas2d-current / -split | 32 of 32 fine | 32 fine | 32 fine | 32 fine |
| webgl2, webgl1 | **16 live max**: the 17th loses #0, 20 lose #0–3, 32 lose #0–15, with "WARNING: Too many active WebGL contexts. Oldest context will be lost." | Same cap of 16 ("There are too many active WebGL contexts on this page") | All 32 created and live at the end; Firefox logged "WebGL context was lost." warnings during creation and restored them (the backend calls `preventDefault`), and creation took 410 to 720 ms for 17 to 32 contexts | Cap of 16 |
| webgpu | 32 of 32 fine on **one shared `GPUDevice`**; creating 32 canvases took 70 ms after the first (57 ms, including the device) | no adapter | no adapter (blocklisted headless) | 32 fine (fallback adapter) |

The `render-instances` timing scenario (Edge, 256² documents, `bench/results/render-instances-*-gpu.md`) frames every instance and then syncs each: at N = 20 the WebGL variants report `lostContexts = 4` (their numbers then include four no-op instances), and per-iteration time grows linearly with N for every backend because each instance pays its own sync (1.3 to 3.8 ms at N = 1, 15.6 to 27.6 ms at N = 20; no backend separated from Canvas 2D at that noise level). The context cap is the real finding:

- The cap is per page and **shared with the host**. PixelDoll or any host with a three.js preview spends the same 16 slots, and the browser kills the oldest context, which may be the host's. A WebGL backend needs a page-wide registry that budgets contexts (for example 4 GPU editors per page, Canvas 2D for the rest and for off-screen editors) and releases them with `WEBGL_lose_context` on disconnect, as 01 proposed.
- WebGPU has no such cap: N canvases share one device. This is WebGPU's one structural advantage for Pixiful, and it only matters for hosts with many editors on one page.

## Bytes

`node bench/browser/render-bytes.mjs` (Rolldown minify, gzip level 9). "Alone" keeps `common.mjs` (and, for `webgpu-layers`, the shared-device module) external; "with shared" bundles them in.

| Module | Minified alone | Gzip alone | Minified with shared | Gzip with shared |
|---|---:|---:|---:|---:|
| backend-canvas2d.mjs | 2,304 | 1,109 | 2,619 | 1,235 |
| backend-webgl2.mjs | 4,441 | 2,095 | 5,574 | 2,612 |
| backend-webgl1.mjs | 4,716 | 2,298 | 5,849 | 2,817 |
| backend-webgpu.mjs | 4,477 | 2,211 | 5,610 | 2,708 |
| backend-webgl2-layers.mjs | 4,936 | 2,352 | 6,069 | 2,859 |
| backend-webgpu-layers.mjs | 4,762 | 2,401 | 6,088 | 2,984 |
| common.mjs (vector layer, plan, color parser) | 3,053 | 1,477 | 3,053 | 1,477 |

Each GPU backend costs about 2.1 to 2.4 KiB gzip on its own, about 1 KiB more than 01's blit-only prototypes because these also draw the shadow, checker, grid and edge in the shader. A production backend adds context-loss handling and a renderer probe, so plan on 2.5 to 3.5 KiB per GPU backend in its own lazy chunk. The editor chunk is already over its 65 KiB target (02), so a GPU backend should load lazily next to the editor chunk, and the Canvas 2D backend should stay in it as the fallback.

## Memory at 4K

Computed from buffer sizes (the harness records it per run as `cpuMiB` and `gpuMiB`; CDP's JS heap misses canvas and GPU memory). 3840x2160 RGBA is 31.6 MiB. Screen buffers are for a 1440x900 stage at dpr 1 (4.9 MiB each); at dpr 3 on a 1170x2532 phone each is 11.3 MiB.

| Document | Path | CPU (cels + JS composite) | GPU textures | GPU screen buffers (art double-buffered + vector) | Total |
| --- | --- | ---: | ---: | ---: | ---: |
| 4K, 1 layer | Canvas 2D today (one canvas) | 63.3 MiB | 31.6 (2D composite canvas) | 9.9 | 105 MiB |
| 4K, 1 layer | WebGL 2 / WebGPU display | 63.3 | 31.6 (composite texture) | 14.8 | 110 |
| 4K, 1 layer | GPU compositing | 31.6 | 31.6 (layer array) | 14.8 | 78 |
| 4K, 8 layers | Canvas 2D today | 284.8 | 31.6 | 9.9 | 326 |
| 4K, 8 layers | WebGL 2 / WebGPU display | 284.8 | 31.6 | 14.8 | 331 |
| 4K, 8 layers | GPU compositing | 253.1 | 253.1 | 14.8 | 521 |

The JS cels stay the source of truth in every design (exports, undo, thumbnails, the Canvas 2D fallback and context-loss recovery need them), so GPU compositing **doubles** the layer memory: 4K x 8 layers is about 253 MiB of GPU textures on top of 253 MiB of JS buffers. That is fine on a desktop GPU and a real risk on phones, where the browser's GPU process shares 3 to 8 GB of unified memory with everything else and iOS Safari kills tabs well before that (01, section 4). An onion skin adds one more document-size texture. Pixiful's own `DEFAULT_MAX_LIVE_BYTES` is 512 MiB for cels alone, so a 4K, 8-layer, 2-frame document is already at its limit before any GPU copy.

## Texture size limits

- `MAX_TEXTURE_SIZE` was 16384 on the RTX 3070 Ti, Firefox and WebKit, and 8192 on SwiftShader. WebGL 2 guarantees only 2048; WebGPU's default `maxTextureDimension2D` is 8192. Common phone GPUs report 4096 (older Mali, Adreno 3xx/4xx, PowerVR) to 8192 or 16384 (recent Adreno, Mali-G7xx, Apple).
- **Pixiful's own `MAX_SIZE` is 4096 per side** (`src/core/document.ts:99`), so any device with `MAX_TEXTURE_SIZE >= 4096` fits every document in one texture, including 3840x2160. Only devices at the WebGL 2 minimum of 2048 need a fallback.
- Fallback for small limits: either tile the composite into ≤limit textures (the shader picks the tile from the document pixel; dirty-rect uploads go to the one or two tiles they touch), or simply select the Canvas 2D backend when `MAX_TEXTURE_SIZE < max(doc.width, doc.height)`. Given how rare 2048-limit devices that also run WebGL 2 are, **selecting Canvas 2D is the right first implementation**; tiling is not worth its code until a real device needs it.
- GPU compositing also needs `MAX_ARRAY_TEXTURE_LAYERS` (at least 256 in WebGL 2) ≥ layer count and enough memory for the array (above); beyond a byte budget it should fall back to JS compositing.

## Mobile: what CPU throttling does and does not model

Playwright's CPU throttle (CDP `Emulation.setCPUThrottlingRate`) slows only the renderer main thread. It does not slow the GPU process, texture upload bandwidth, the compositor or memory, so it models a phone's JavaScript, not its GPU. Results at 4x (6x was still running when this report was written; see "Not run"):

| Scenario | canvas2d-current | webgl2 | webgpu | webgl2-layers |
|---|---:|---:|---:|---:|
| Stroke, 1024 fit | 2.56 | **1.28 (0.50, 10/10)** | 2.80 | |
| Stroke, 256 x8 | 1.65 | 1.41 (0.86) | 3.53 | |
| Overlay only, 1024 fit | 2.65 | **0.78 (0.29, 10/10)** | **0.80** | |
| 4K x1 stroke | 5.76 (p95 15.5, submit 1.38) | 3.72 (0.65, 7/8; p95 10.9, submit 0.24) | 7.37 | 4.31 (0.75) |
| 4K x8 stroke | 4.00 (p95 6.66, submit 1.22) | 1.89 (0.47, 7/8; submit 0.40) | 6.68 | **1.85 (0.46, 8/8)** |
| 4K x8 overlay, fit / 1x | 3.14 / 4.86 | 1.13 / 0.94 (0.36 / 0.19, 6/6) | 1.63 / 1.37 | 1.31 / 1.04 |
| 4K x8 pan rAF, fit | 6.17 | 3.46 (0.56, 6/6) | 5.51 | 3.80 |
| 4K x1 / x8 init | 168 / 2,408 | 153 / 2,393 | 245 / 2,503 | 63 / 276 |

(The 4K re-upload run at 4x hung in its last round and was killed; extrapolating the 1x numbers, the 4K x8 JS recomposite would be about 2.3-2.6 s, matching the init row.)

Reading for phones:

- Throttling widens the gap in WebGL 2's favor because its per-frame CPU cost is 3 to 6x lower (submit 0.24-0.40 ms vs 1.2-1.4 ms for Canvas 2D at 4K). That is the part throttling models well.
- **Upload bandwidth is not modeled.** A full 4K composite is 31.6 MiB. At an effective 2 to 5 GB/s for `texSubImage2D` on a phone (unified memory, but with a copy through the GPU process and often a swizzle), that is about 7 to 15 ms per full upload, so a frame switch on a phone costs the JS recomposite plus one more frame. GPU compositing uploads N cels on a frame switch: 4K x8 is 253 MiB, about 50 to 130 ms, so on phones its 7x advantage shrinks to roughly 3 to 5x and is bounded by bandwidth, not JS. Strokes upload only dirty rects (KiB) and are unaffected.
- **Memory is the binding constraint**, not speed: see "Memory at 4K". On phones the GPU textures come out of the same 3 to 8 GB as the JS heap, and iOS kills tabs well before that. GPU compositing's doubling (4K x8: about 520 MiB) is a real risk there; a single composite texture (WebGL 2 display) adds only 32 MiB at 4K.
- **Texture limits:** every document Pixiful allows (4096 per side) fits in one texture on any device with `MAX_TEXTURE_SIZE >= 4096`, which covers essentially all WebGL 2 phones; select Canvas 2D below that.
- Real-device runs (a mid-range Android Chrome and an iPhone Safari) are still needed to confirm upload cost and the context-loss rate under memory pressure.

## A/A checks

Eight A/A runs (the same variant entered twice, run in the same interleaved design) all printed "no significant difference": present (canvas2d and webgl2), stroke (canvas2d), overlay (webgl2), pan (canvas2d), init (webgl2), 4K stroke (webgl2) and 4K re-upload (webgl2-layers). The harness therefore did not invent effects. But the A/A ratios were wide: the canvas2d present A/A point estimate was 1.46 [0.98, 1.70], and A/A MDEs ranged from ±19% to ±96%. **On this loaded machine, single-run ratios within about ±40% of 1 are not evidence of a difference** unless the rounds won are lopsided (8/8 or 10/10) and the CI excludes 1, which is how the reading in this report treats them.

## Other browsers and the no-GPU fallback

Correctness and instance probes ran in all four engines (see "Correctness" and "Many instances"): every GPU backend was 100% byte-exact on opaque pixels in SwiftShader, Firefox and WebKit as well as Edge, and WebGPU had no adapter in Firefox or WebKit headless (WebGPU is shipping in Firefox 141+ on Windows and Safari 26, but not in these headless builds). `MAX_TEXTURE_SIZE` was 16384 in Firefox and WebKit and 8192 in SwiftShader.

The timing groups for SwiftShader (software rendering, the "no GPU" case), Firefox and WebKit were queued behind the 6x throttle group and **had not finished when this report was written**, so this report has no timing data from them. What correctness runs showed is that WebGL 2 on SwiftShader works and is exact; a software WebGL 2 is still a GPU-API path that runs on the CPU, so a production probe should prefer Canvas 2D when `WEBGL_debug_renderer_info` reports SwiftShader or another software renderer, as 01 recommended.

## Recommendation in detail

1. **Introduce the display seam from 03 and split the vector layer onto its own 2D canvas first.** That alone makes overlay ticks 2 to 4x cheaper (and removes the pixel redraw from every ants tick) with no GPU risk, and every later backend reuses it. The split Canvas 2D backend is also the fallback.
2. **Add WebGL 2 as the default pixel-layer backend**, lazily loaded next to the editor chunk (about 2.1 KiB gzip alone, 2.5 to 3.5 KiB in production). Keep its invariants from this prototype: RGBA8 `texStorage2D`, `UNPACK_PREMULTIPLY_ALPHA_WEBGL` false, no color-space conversion, `texelFetch`, `alpha: false`, dirty uploads with `UNPACK_ROW_LENGTH`, checker, shadow, grid and edge in the shader, and the `floor((device + 0.5 - pan) / zoom)` hit-test formula shared with pointer input. Opaque pixels are then byte-exact at every zoom, which today's Canvas 2D is not at fractional zoom.
3. **Fallback chain: WebGL 2 -> split Canvas 2D.** Select Canvas 2D when WebGL 2 is missing, the renderer is software, `MAX_TEXTURE_SIZE < max(doc.width, doc.height)`, the context is lost and not restored within a frame or two, or a page-wide context registry is at its budget (keep it at 8 to 12 to stay under Chromium's and WebKit's 16; the 17th context silently evicts the oldest). Tiling for small texture limits is not worth building yet.
4. **No WebGL 1.** It was never measurably different from WebGL 2 and costs more bytes; Canvas 2D is the better second path.
5. **No WebGPU now.** Reconsider for hosts embedding many editors on one page, where one shared device and no context cap matter, once Firefox and Safari ship it broadly; its init (100+ ms) would need a Canvas 2D first frame.
6. **For 4K and many layers, attack compositing, not display:** implement ADR-0003's cached below/above composites so strokes and single-layer edits never recomposite the stack, and incremental frame-switch caching. GPU compositing (7x on frame switch, 2x on open at 4K x8) is worth a separate decision: it needs the owner to accept either the integer Aseprite blend (exact vs Aseprite, differs from today's output on 55% of pixels by up to 3) or a float shader that is within 1 of today's output on 0.7% of pixels, plus a memory budget (it doubles layer memory) and a JS fallback.
7. Before shipping: real-device runs on a mid-range Android and an iPhone, and a context-loss and eviction test in the e2e suite.

**Not run, or not finished, in this session:** the 6x throttle group, SwiftShader, Firefox and WebKit timing groups, the rAF-mode tables (`render-raf`, `render-hd-raf`, WebGPU rAF A/A), the unthrottled 4K pan run, the 4K re-upload at 4x (hung and killed), the dpr 1 present rerun and the fresh-browser cold-init pass. The suite was left running (`render-suite.mjs`, log in the session scratchpad); its JSON lands in `bench/results/` and `render-summary.mjs` turns it into tables.

## Reproducing

```sh
npm run build:lib                                   # docs.mjs imports the real compositor from /dist/core.js
node bench/browser/render-suite.mjs --list          # groups: gpu, aa, extra, throttle4, throttle6, swiftshader, firefox, webkit
node bench/browser/render-suite.mjs gpu aa          # runs sequentially; never run two benchmark processes at once
node bench/browser/render-check.mjs --gpu hardware --channel msedge --label gpu   # correctness, exactness, instances, cold init
node bench/browser/render-check.mjs --browser firefox --only correctness,cross,layers,instances --label firefox
node bench/browser/render-bytes.mjs
node bench/browser/render-summary.mjs render-hd-reupload gpu                      # condensed tables from bench/results/*.json
```

Rerun before quoting externally. Single workstation, headless only, no phones.

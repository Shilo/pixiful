# WebGPU backend in the real editor

6 December 2026. This compares the WebGPU display backend ([ADR-0009](../../architecture/adr/0009-render-backends.md)) with WebGL 2 ([11](11-webgl2-backend.md)) and Canvas 2D ([10](10-render-seam.md)) inside the real editor, on HD and 4K documents, and decides whether WebGPU should ever go first in `auto` by the criteria in [08](08-decision.md) (revisions after the round-2 challenge) and [14](14-challenge-round2.md).

## Summary

- **Verdict: WebGPU stays behind WebGL 2 in `auto`.** It is not faster per frame (overlay, pan and zoom within noise of WebGL 2), strokes cost 8–14% more main-thread time, frame switch and open are bound by the JS composite on every backend, and a cold device makes the first WebGPU frame about 5× later than WebGL 2's. None of the 08 conditions for going first holds: no phone was measured, CI cannot create a device (Playwright's Chromium on Windows, headless Firefox and WebKit), and Safari's WebGPU has no release history here.
- **What WebGPU is for:** pages past the WebGL budget. Its one shared `GPUDevice` has no context cap, so `auto` uses it for editors that WebGL 2 refuses (budget spent, software rendering, texture size) when the adapter is a hardware one; with 6 editors and a budget of 2 the page draws with 2 WebGL 2 and 4 WebGPU editors, all exact. An explicit `renderer: "webgpu"` keeps a host that needs its own WebGL contexts free of Pixiful's.
- **Exact like WebGL 2.** The same shader in WGSL, the same uniforms and device-pixel lookup (`gpu-shared.ts`): every opaque device pixel matches the hit-testing mapping at fractional and integer zoom at DPR 1, 1.5 and 2, and the whole screen (art, shadow, checker, onion, grid, edge) is within 1 of WebGL 2's (e2e, Edge 158).

## Design

- **Lazy chunk.** `src/ui/render/webgpu.ts` is imported only when an editor wants WebGPU: `chunks/webgpu-*.js`, 4.19 KiB gzip, reported by `npm run size`. Selection, swap, loss and resume stay in the editor chunk (about 0.7 KiB; [performance-budget.md](../../performance/performance-budget.md)).
- **One device per page.** A registry at `globalThis[Symbol.for("pixiful.webgpu-device")]`, shared by every copy of Pixiful, holds one adapter and device request and the editors using it. The adapter is requested with `powerPreference: "low-power"`; `auto` refuses a fallback adapter (`isFallbackAdapter`, or a software renderer name such as SwiftShader or WARP). The device asks for the adapter's `maxTextureDimension2D`. It is released at once when the page is hidden and no editor uses it, and after 10 s otherwise; a lost or failed request is forgotten, so the next editor asks again.
- **Canvas and texture.** The canvas sits in the same closed-shadow-root layer as WebGL 2's under the top canvas, configured `alphaMode: "opaque"` with the preferred format (`bgra8unorm` on Windows). The artwork is `rgba8unorm` (not sRGB: the bytes reach the screen unconverted, so opaque pixels are byte-exact) and the lookup an `r32sint` 2-row texture; the shader uses `textureLoad` only.
- **Uploads.** `writeTexture` of the dirty rectangles. `writeTexture` copies whole rows of its source, so a narrow rectangle in a wide document was first sent as the full-width rows it spans; it is now packed into a scratch buffer (at most 4 MiB) and only its own bytes are copied. Whole rows go straight from the composite.
- **Frame path.** A `writeBuffer` of the uniforms, one render pass, one `submit`. Nothing waits for the GPU (`onSubmittedWorkDone` and `mapAsync` are absent; 05's 3 ms artifact came from waiting). Unchanged frames are skipped. Playback frames are kept as textures copied from the artwork with `copyTextureToTexture`, and shown by copying the kept texture back into the artwork texture (as WebGL 2 and Canvas 2D do), so a later dirty-rectangle upload lands on the frame shown. Readback for tests (`Symbol.for("pixiful.readScreen")`) draws offscreen and maps a buffer, so it answers with a promise; with its `presented` argument it draws to the canvas and reads the canvas itself back in the same task (through the canvas format, alpha mode and color space), which the exactness e2e checks once per zoom.
- **Selection and swap.** An explicit `webgpu` falls back `webgpu → webgl2 → canvas2d`; `auto` stays `webgl2 → webgpu → canvas2d` and uses WebGPU only when WebGL 2 was refused. Device creation is asynchronous, so the editor draws at once with the next backend of its chain; when the device and pipeline are ready, WebGPU is installed and draws in that same task (no blank frame) and the stand-in is freed, including its WebGL context. A `PendingBackend` ticket voids a backend that arrives after the page was hidden, the editor removed or a newer start.
- **Lifecycle,** to the same rules as WebGL 2's review fixes: a lost device, or an error no error scope caught (`uncapturederror`: watched once per device and reported once; the shared device is then destroyed, so it is a device loss), demotes every editor on it to the next backend at once and each asks for a new device at most twice (`LossPolicy`); a creation failure releases everything it made and the device use, and counts as a loss when it came after a device was obtained (lost meanwhile, out of memory in an error scope), so only no adapter, a refused software adapter or a validation error give WebGPU up for good (then WebGL 2 takes over where the chain allows); a document or screen larger than `maxTextureDimension2D` (per side) leaves WebGPU standing by or refused; a hidden page, a stage without size and a removed editor release it; an editor that drew with WebGPU gets WebGPU back on show or re-insert and takes no WebGL context on the way (Canvas 2D stands in until the device is ready).

## Method

- **Harness.** `bench/browser` ([04](04-benchmark-methodology.md)), scenario `ui-vp-backend`, variants `ui/vp-backend?renderer=canvas2d|webgl2|webgpu`. The WebGPU variant waits until the editor reports `data-renderer="webgpu"` (after the swap) and fails otherwise.
- **Browser and machine.** Edge 158 (`--channel msedge`, `--gpu hardware`; Playwright's Chromium cannot create a WebGPU device on Windows), RTX 3070 Ti, viewport 1440 × 900 at DPR 1, CPU throttle 1× and 4×, five interleaved rounds with a fresh page per variant run. The machine was shared and busy (26–95% host CPU, including the browser under test); one benchmark process ran at a time.
- **Cases.** As in 11: stroke, overlay, pan and zoom are the main-thread work of one animation frame (900 samples per variant); frame switch and open (4 layers, 2 frames) are the wall time until the recomposite is done and one more frame was presented.
- **Init.** `op=init` drops the page's WebGPU device, then mounts a new editor on an HD document. A sample is the time from mount to the first frame drawn by the asked backend (for WebGPU: after the device, the pipeline and the swap); "first" is the time to the first frame of any backend (for WebGPU: its stand-in). Six trials.
- **Verdicts.** Holm-adjusted Mann-Whitney and a bootstrap CI of the median ratio, as in 04. Ratios are to Canvas 2D (below 1 is faster); "gpu/gl" is WebGPU / WebGL 2.

Raw results: `bench/results/ui-vp-backend-2026-12-06-*-webgpu-*`.

## Results

Median ms per sample: canvas2d / webgl2 / webgpu, then WebGPU's ratio to Canvas 2D with its 95% CI and rounds won, and gpu/gl.

### Per-frame main-thread work, CPU 1×

| Case | canvas2d | webgl2 | webgpu | webgpu / canvas2d | gpu/gl |
| --- | --- | --- | --- | --- | --- |
| HD stroke | 0.340 | 0.340 | 0.440 | 1.29 [1.23, 1.37], 0/5 | 1.29 |
| HD overlay | 0.190 | 0.165 | 0.175 | 0.92 [0.87, 0.95], 5/5 | 1.06 |
| HD pan | 0.200 | 0.185 | 0.185 | 0.93 [0.88, 1.00], 4/5 | 1.00 |
| HD zoom | 0.785 | 0.700 | 0.645 | 0.82 [0.53, 1.32], 4/5 | 0.92 |
| 4K stroke | 0.418 | 0.375 | 0.545 | 1.31 [1.14, 1.43], 0/5 | 1.45 |
| 4K overlay | 0.215 | 0.190 | 0.195 | 0.91 [0.89, 0.95], 4/5 | 1.03 |
| 4K pan | 0.220 | 0.195 | 0.195 | 0.89 [0.86, 0.93], 5/5 | 1.00 |
| 4K zoom | 0.925 | 0.795 | 0.840 | 0.91 [0.83, 1.03], 3/5 | 1.06 |

### Per-frame main-thread work, CPU 4×

| Case | canvas2d | webgl2 | webgpu | webgpu / canvas2d | gpu/gl |
| --- | --- | --- | --- | --- | --- |
| HD stroke | 2.06 | 1.79 | 2.22 | 1.08 [0.89, 1.28], 1/5 | 1.24 |
| HD overlay | 0.822 | 0.838 | 0.822 | 1.00 [0.89, 1.21], 2/5 | 0.98 |
| HD pan | 0.825 | 0.840 | 0.820 | 0.99 [0.77, 1.12], 3/5 | 0.98 |
| HD zoom | 3.97 | 3.66 | 4.04 | 1.02 [0.85, 1.15], 2/5 | 1.10 |
| 4K stroke | 2.02 | 1.78 | 2.24 | 1.11 [0.99, 1.29], 0/5 | 1.26 |
| 4K overlay | 1.04 | 1.05 | 1.07 | 1.03 [0.88, 1.31], 2/5 | 1.02 |
| 4K pan | 1.23 | 1.03 | 1.21 | 0.98 [0.86, 1.01], 4/5 | 1.17 |
| 4K zoom | 4.07 | 3.89 | 3.80 | 0.93 [0.79, 0.98], 5/5 | 0.97 |

No comparison was significant after Holm correction. Overlay, pan and zoom cost the same on both GPU backends (gpu/gl 0.92–1.17, mostly within noise). Strokes cost WebGPU 24–45% more main-thread time than WebGL 2 in these runs; they were measured before the upload packing (below).

### Strokes after packing the uploads

Re-measured after narrow dirty rectangles were packed before `writeTexture` (commit `perf(render): pack narrow dirty rectangles before WebGPU uploads`), in a separate run (so Canvas 2D and WebGL 2 moved too; compare within the row). The 4K run at 4× was repeated alone after the first one's WebGPU page timed out loading.

| Case | canvas2d | webgl2 | webgpu | webgpu / canvas2d | gpu/gl |
| --- | --- | --- | --- | --- | --- |
| HD stroke, 1× | 0.490 | 0.395 | 0.440 | 0.90 [0.77, 1.07], 2/5 | 1.11 |
| 4K stroke, 1× | 0.605 | 0.500 | 0.570 | 0.94 [0.79, 1.21], 3/5 | 1.14 |
| HD stroke, 4× | 2.01 | 2.01 | 2.17 | 1.08 [0.98, 1.20], 2/5 | 1.08 |
| 4K stroke, 4× | 2.41 | 2.21 | 2.41 | 1.00 [0.81, 1.10], 2/5 | 1.09 |

Packing took WebGPU's stroke cost from 24–45% above WebGL 2 to 8–14% above it (WebGL 2 won 4 or 5 of 5 rounds in each case; not significant after Holm). Before packing, a pencil segment a few pixels wide in a 3840-pixel-wide document sent every full row it touched. The remaining gap was not isolated; the likely cause is the per-frame `writeTexture` and `writeBuffer` validation and staging on the main thread.

### Frame switch and open (4 layers, 2 frames)

| Case | CPU 1×: canvas2d / webgl2 / webgpu | CPU 4×: canvas2d / webgl2 / webgpu |
| --- | --- | --- |
| HD frame switch | 116.6 / 100.0 / 110.0 (gpu/gl 1.10) | 333.3 / 300.4 / 301.1 (1.00) |
| HD open | 116.6 / 116.6 / 116.5 (1.00) | 501.4 / 495.3 / 497.1 (1.00) |
| 4K frame switch | 299.9 / 300.0 / 299.9 (1.00) | 1325 / 1347 / 1377 (1.02) |
| 4K open | 300.0 / 299.0 / 299.9 (1.00) | 1335 / 1210 / 1326 (1.10) |

The JS composite sets these times on every backend, as 11 found; no difference was significant. The 4K open at 4× was noisy on every variant.

### Init and swap (HD document, cold device)

| | CPU 1× | CPU 4× |
| --- | --- | --- |
| canvas2d: first frame / shown | 9.0 / 15.8 | 49.2 / 51.9 |
| webgl2: first frame / shown | 14.7 / 15.2 | 54.1 / 56.6 |
| webgpu: stand-in's first frame / WebGPU shown | 19.9 / 82.4 (5.22× Canvas 2D [4.15, 5.34], 0/5; 5.41× WebGL 2) | 63.6 / 149.7 (2.89× [2.82, 3.15], 0/5; 2.64× WebGL 2) |

The user sees a frame as early with WebGPU as with the other backends (the stand-in draws at mount), and WebGPU replaces it about 60 ms later at 1× and 85 ms later at 4×: adapter, device, shader module and pipeline creation, then one install and draw. A second WebGPU editor on the same page reuses the device and the cached pipeline; that warm case was not benchmarked, but the e2e swap test sees it within a few frames.

## Not measured here

- **GPU time per frame.** As in 11, samples are main-thread work; the editor never waits for the GPU. 05 measured the synced present cost of the isolated prototypes.
- **Phones, integrated GPUs, other browsers.** Only Edge on Windows with a desktop GPU could create a device. Firefox and WebKit run the e2e suite without an adapter (the WebGPU tests skip there), and no Safari WebGPU was available.
- **Device loss in the wild.** Loss was simulated with `GPUDevice.destroy()`; driver resets and memory-pressure losses were not.

## Verdict on `auto`

08's revisions put WebGPU first only when it is at least 20% faster than WebGL 2 on two real phones, runs in CI, and has two consecutive clean Safari releases. On this desktop it is not faster on any per-frame case (gpu/gl 0.92–1.17 with packed uploads, no significant win), its cold start is 2.6–5.4× WebGL 2's, CI cannot run it, and there is no Safari evidence. **Keep `auto` as `webgl2 → webgpu → canvas2d`.** WebGPU earns its place as the second choice: pages with more editors than the WebGL budget, and hosts that want Pixiful off WebGL. Revisit with phone measurements once a CI runner can create a WebGPU device.

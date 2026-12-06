# ADR-0009: Render backends: WebGL 2 by default, Canvas 2D fallback

Status: accepted, 2026-12-06. Supersedes the display parts of [ADR-0003](0003-canvas2d-rendering.md); its JS compositor, integer device-pixel zoom levels and exact export bytes stand.

**Problem.** HD and 4K documents and overlay-heavy hosts made the single Canvas 2D canvas the per-frame cost: every hover, ant tick and stroke repainted the whole stage. At fractional zoom (the default fit), Canvas 2D's scaled `drawImage` also paints some device pixels with a neighbouring document pixel, so the pixel under the pointer is not always the pixel shown there.

**Alternatives.** (a) Canvas 2D only, with a cached underlay; (b) a WebGL 2 display backend over the same JS composite; (c) WebGPU; (d) GPU layer compositing; (e) WebGL 1. Research, benchmarks and two red-team rounds: [docs/research/stack-refactor/](../../research/stack-refactor/) (decision: [08](../../research/stack-refactor/08-decision.md), round-2 changes: [14](../../research/stack-refactor/14-challenge-round2.md), backend results: [11](../../research/stack-refactor/11-webgl2-backend.md)).

**Evidence.**

- Every GPU prototype matched 100% of opaque screen pixels against the hit-testing mapping `floor((device + 0.5 - pan) / zoom)` at integer and fractional zoom in Chromium (hardware and SwiftShader), Firefox and WebKit; Canvas 2D matched 98.6% at 2.37× and 93.3% at 0.61× (05).
- Full-frame present at fit was about 2× faster with WebGL 2 (8/8 rounds), and CPU submit per frame fell from 0.07–0.38 ms to 0.015–0.16 ms (05). Real-editor numbers: 11.
- WebGPU showed no per-frame advantage for one quad, adds 120–180 ms to the first frame, makes creation async and has no adapter in Playwright's headless browsers (05). WebGL 1 had no advantage. GPU compositing is not exact against the float JS compositor and doubles layer memory (05, 14).

**Decision.** (a) as the fallback and (b) as the default, behind one `RenderBackend` seam (`src/ui/render/backend.ts`).

- The JS composite stays the source of truth for every pixel: display, export, thumbnails, `sampleDisplay`, the eyedropper and context-loss recovery. Backends only receive straight-alpha bytes.
- `webgl2` is created synchronously at mount (about 10 ms; no Canvas 2D first frame, no visible swap) and ships in the editor chunk. Its canvas sits under the top `.stage canvas`, in a closed shadow root of an `aria-hidden`, `pointer-events: none` layer, so the top canvas stays the only `.stage canvas`: the input, focus, `role="application"` and `data-view` element. The top canvas becomes a transparent vector layer, cleared and redrawn every frame. Straight RGBA8 texture, no premultiplication or color conversion, `texelFetch` through a per-frame lookup of the hit-testing mapping, opaque drawing buffer; bed, analytic shadow, checker, onion, grid and edge in one shader; `texSubImage2D` dirty uploads; kept playback frames copied on the GPU. Overlay-only frames do not touch the GPU canvas.
- `auto` tries `webgl2 → webgpu → canvas2d` (WebGPU is a hook for now); an explicit `renderer` falls back down `webgpu → webgl2 → canvas2d`. `auto` refuses a major performance caveat (software rendering); an explicit `webgl2` accepts it (tests, support). Any value refuses a document larger than `MAX_TEXTURE_SIZE` (rechecked on every new document: demote, free, promote) and a spent page budget.
- A page-wide registry on `globalThis[Symbol.for("pixiful.webgl-contexts")]` (shared by every copy of Pixiful on the page) allows **2** live contexts by default; hosts may change `budget`. Hidden (page hidden) and disconnected editors release theirs. A context loss Pixiful did not cause demotes that editor to Canvas 2D at once and backs the registry off, so editors mounted later use Canvas 2D; a restore while the page is visible promotes it back, at most twice.
- On `visibilitychange` to hidden every editor releases its backend (GPU context, Canvas 2D caches) and the playback cache; showing the page rebuilds them from the JS composite and draws at once. Time-sliced recomposites spend 60% of the measured frame interval (5 ms at 120 Hz, 10 ms at 60 Hz), at most 12 ms. `powerPreference: "low-power"`, no `desynchronized`, and no GPU waits in the frame path.

**Trade-offs accepted.**

- About 4.7 KiB gzip more in the editor chunk (WebGL 2 backend, selection and lifecycle), recorded in [performance-budget.md](../../performance/performance-budget.md).
- Two canvases when a GPU backend is active. Host overlays draw on the transparent top canvas, so reading artwork pixels from it or compositing against the art with `globalCompositeOperation` does not work there ([host-controller.md](../host-controller.md)). PixelDoll's overlays only stroke and fill.
- Canvas 2D (fallback, and the e2e reference in headless browsers without a GPU) stays inexact at fractional zoom by up to one device pixel at document pixel boundaries.
- A WebGL canvas reads back blank through `toDataURL` or `drawImage` outside the frame that drew it, so screenshot and session-replay tools of a host may see only the overlay layer. Pixiful's own exports are unaffected. Tests read the screen through the `Symbol.for("pixiful.readScreen")` hook on the top canvas.

**Revisit when** WebGPU is at least 20% faster than WebGL 2 on two real phones, runs in CI and has two clean Safari releases (then it goes first in `auto`); or when dense 4K many-layer documents become a primary phone use case (then build the exact-display GPU preview in 14 §3).

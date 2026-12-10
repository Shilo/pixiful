# Stack decision: rendering and UI updates

6 December 2026. Coordinator's decision after the research ([01](01-render-backends.md), [02](02-ui-update-model.md), [03](03-render-coupling-audit.md)), the method and harness ([04](04-benchmark-methodology.md)), the measurements ([05](05-render-benchmarks.md), [06](06-ui-benchmarks.md)), the red-team critique ([07](07-challenge.md)), and the first implementation round ([09](09-ui-signals-proposal.md), [10](10-render-seam.md), [compositor](../../performance/compositor.md)). It is provisional where it says so: the final defaults are set by the head-to-head benchmark of the real backends in round 2.

## What the measurements said

| Question | Finding | Source |
| --- | --- | --- |
| Where does large-document time go? | Full JS recomposites on open, frame switch, visibility and opacity changes: about 660 ms for a 4K, 8-layer frame before this work, the same on every display backend. Strokes are dirty-rect and cost 0.05 ms of compositing even at 4K. | 05 (b), 06 §6 |
| Does a GPU display backend help strokes? | Every backend presents a 4K stroke frame in 2–6 ms including GPU sync. WebGL 2 wins most rounds (0.62–0.96x) and submits 2–3x less CPU work per frame; few comparisons resolve at this noise level. | 05 (a) |
| Overlay ticks (ants, hover)? | Any design that stops repainting the art on overlay-only changes is 2–4x faster (6/6 rounds). | 05 (d), 10 |
| GPU layer compositing? | Cuts a 4K, 8-layer frame switch from ~690 to ~100 ms, but float GPU math is not exact, integer GPU math is exact only against an integer reference that differs from today's compositor on 55% of translucent pixels (so exported bytes would change), and it doubles layer memory (about 520 MiB for 4K x 8). | 05 (b), (f), exactness |
| WebGPU? | No per-frame advantage for one quad; adds 120–180 ms to the first frame and makes creation async; no adapter in headless Firefox/WebKit or Playwright's Chromium without the branded channel. Its one structural advantage: many canvases share one device, so it has no 16-context cap. | 01, 05 init, instances |
| WebGL 1? | No measurable advantage over WebGL 2, lacks features the shader path uses, and every browser that runs Pixiful's container queries has WebGL 2. | 01, 05 |
| Context cap | 16 live WebGL contexts per page, shared with the host; the browser evicts the oldest, which may be the host's (PixelDoll keeps a WebGL 2 stage alive and never recovers from eviction). | 05 instances, 07 |
| UI update cost | `layoutChrome()` was 53–71% of per-event script time; a reactive core's own speed is irrelevant (under 1% of an event), and the in-house prototype was the slowest candidate. | 06, 09 |

## Decisions

### D1. Rendering: one backend seam, three backends, data-driven auto order

- Keep the JS compositor as the single source of truth for every pixel (display, export, thumbnails, `sampleDisplay`, eyedropper, context-loss recovery). Backends only receive straight-alpha bytes.
- `RenderBackend` (src/ui/render/backend.ts) with three implementations:
  - `canvas2d`: in the editor chunk, always available, single canvas, cached underlay (10). It is the fallback and the test reference.
  - `webgl2`: lazy chunk; art on a GPU canvas under the top 2D canvas (which stays the input, focus, `role="application"`, `data-view` and host-overlay canvas). Straight-alpha RGBA8 texture, no premultiply or color conversion, NEAREST sampling with the same formula as hit testing, checker and grid in the shader, `texSubImage2D` dirty uploads.
  - `webgpu`: lazy chunk; same contract, one shared `GPUDevice` per page for every editor.
  - WebGL 1: dropped.
- Selection (`chooseBackend`):
  - `renderer: "canvas2d" | "webgl2" | "webgpu"` asks for that backend and falls back down the chain `webgpu → webgl2 → canvas2d` when it is unavailable.
  - `auto` (default) tries the GPU backends in the order the round-2 head-to-head benchmark supports, provisionally `webgl2`, then `webgpu` when the page's WebGL budget is spent (WebGPU's shared device has no context cap), then `canvas2d`.
  - A GPU backend is refused (falls through) when: it reports a major performance caveat (software rendering: SwiftShader, WARP, llvmpipe; `failIfMajorPerformanceCaveat` for WebGL, `adapter.info.isFallbackAdapter` for WebGPU), the document exceeds its maximum texture size, or the page budget is spent.
  - Creation never blocks the first frame: the editor draws with Canvas 2D at once and swaps to the GPU backend when it is ready (WebGPU's device takes 80–130 ms).
- Stability: a page-wide registry (one per page, keyed on a global symbol so separate bundles share it) budgets live WebGL contexts at 4 by default; editors release their context when disconnected. On context loss the backend demotes to Canvas 2D at once; it retries the GPU backend only after a restore while the page is visible, at most twice per session.
- No rendering library (PixiJS, three.js, regl or similar). This follows from the zero-runtime-dependency rule and the embedding requirement, not from a benchmark: none was measured. A scene-graph renderer would add tens of KiB gzip and its own context and texture management, while what Pixiful needs from the GPU is one textured quad with a nearest-neighbor lookup, a checker and a grid (about 4 KiB per backend here).
- GPU layer compositing: **not now**. It changes exported bytes or loses exactness, and doubles memory on phones. The frame source's `layerStack()` hook for it was removed (7 December 2026) until this trigger is met. Revisit when 4K, many-layer documents become a primary use case on desktop and the owner accepts integer compositing for exports.

### D2. Large documents: exact, faster JS compositing, time-sliced

Landed in round 1: exact inlined kernels, tile summaries, below-active cache, and time-sliced full recomposites that never show a torn frame (compositor.md). 4K x 8 mixed content: 354 → 54 ms full composite on desktop; the page no longer freezes.

### D3. UI: vanilla custom element, no framework, no reactive library yet

- No Lit, Preact, Solid, Svelte or signals library: none addresses the measured cost (layout), and each adds bytes and a second update model.
- Landed in round 1: workspace split into modules, layout only when a layout key changes (one coalescing scheduler), tooltips set once, keyed layer and frame rows, editor setters that skip no-op `state` events.
- Next (round 2): write-only-when-changed DOM helpers and `render()` split by event kind (09 option C). Adopt signals only if that step misses 02's thresholds; if adopted, vendor `@preact/signals-core` behind `src/ui/reactive.ts` (09 option B).

### D4. Bundle size

Performance outranks bundle size (owner, 6 December 2026). GPU backends load lazily so they never delay first interaction; the size check must count lazy renderer chunks as their own line so bytes cannot hide (07 R8). Raise the soft targets deliberately in performance-budget.md with the measured numbers.

## Revisions after the round-2 challenge

[14](14-challenge-round2.md) attacked every decision above. Accepted, and these override the text above where they differ:

- **Auto order is `webgl2 → webgpu → canvas2d`** (the code's `AUTO_CHAIN` had WebGPU first; fixed with the WebGL 2 backend). WebGPU goes first only when all of these hold: at least 20% faster than WebGL 2 on two real phones, runnable in CI, and two consecutive clean Safari releases. First phone (Pixel 8 Pro, 7 December 2026): not met. WebGPU did 11–12% more main-thread work per stroke frame than WebGL 2, the same per pan frame, and drew its first frame 4.3× later ([18](18-before-after.md#real-device-pixel-8-pro)). On the same phone WebGL 2 keeps the default narrowly: 13% less work than Canvas 2D per 4K stroke frame and exact at every zoom, but 57–72% more per pan frame (about 0.45 ms of an 8.3 ms frame).
- **WebGL 2 is created synchronously at mount** (about 10 ms; superseded: since `ec25589` a mount without a spare context draws its first frame with Canvas 2D and promotes WebGL 2 after it; on the Pixel 8 Pro the first context costs 80–100 ms, so this made the cold mount 17% faster) and ships in the editor chunk, so there is no visible swap from the Canvas 2D frame, which is inexact at fractional zoom. Only WebGPU loads lazily and swaps in when ready. The Canvas 2D backend's caches are freed after a swap.
- **WebGL context budget: 2 visible editors per page**, counted page-wide. Hidden or disconnected editors release their context. After an eviction the registry backs off to Canvas 2D for new editors. On a real phone (Pixel 8 Pro, Chrome 158) the browser's own limit is 8 contexts per page, so the budget leaves 6 to the host ([18](18-before-after.md#stress-tests-on-the-phone)).
- **Mobile lifecycle:** release the GPU context and render caches when the page is hidden; recreate on show. Request `powerPreference: "low-power"` and `failIfMajorPerformanceCaveat`. Never wait for the GPU inside the frame path. Size the time-sliced recomposite budget to the measured frame interval, so 120 Hz displays don't drop frames.
- **GPU layer compositing stays "not now", for an updated reason.** On desktop the new JS compositor already opens a 4K × 8 document (about 109 ms) and switches frames (54–78 ms) faster than GPU compositing measured. The GPU only wins on throttled CPUs and dense translucent content, exactly where its extra 253 MiB hurts phones most. A float GPU preview later replaced by the exact JS composite is the design to build if a trigger is met. The trigger is 4K, many-layer documents becoming a primary phone use case.
- **Idle prefetch:** composite the previous and next frames into the playback cache during idle time (exact, no extra GPU memory).
- **Canvas 2D at fractional zoom** stays as it is: 93–99% of screen pixels map exactly, against 100% for GPU backends. An exact strip-drawing method is deferred.
- **`auto` no longer uses WebGPU** (9 December 2026, owner's decision after a fresh review): `auto` is `webgl2 → canvas2d`, and WebGPU runs only for an explicit `renderer: "webgpu"`. It failed the first-phone criterion above, CI cannot run it, and `auto` reached it only past the page budget or after losses. It goes back into `auto` when the criteria above are met ([18](18-before-after.md#webgpu-out-of-auto-deferred-return-to-webgl-2-shadow-cut-off)).
- **`desynchronized` is not used.** Safari and Firefox don't support it on WebGL, and it conflicts with the two-canvas design. Predicted pointer events may move the brush cursor later, never painted pixels.

## Round 2 work

1. WebGL 2 backend, the split-canvas branch in the façade, async create and swap, loss demotion, the page registry, a backend-neutral pixel readback for the screen-probe tests, and the size-check rule.
2. WebGPU backend on the same seam with one shared device.
3. UI write-if-changed helpers and per-event-kind renders.
4. Head-to-head benchmarks of the real backends in the real editor (HD and 4K, strokes over an existing image, overlay ticks, pan and zoom, open, frame switch, many instances, CPU throttle 1x/4x/6x as the mobile proxy), then set the `auto` order from the data.
5. Full review, challenge and fix round; full three-browser e2e; before/after report for loading, drawing, image loading and mobile simulation.

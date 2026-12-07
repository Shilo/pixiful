# Render lifecycle: off-screen release, losses mid-stroke, cache release, idle prefetch, exact Canvas 2D, cursor prediction

7 December 2026. Follow-up to the render backends ([ADR-0009](../../architecture/adr/0009-render-backends.md), [11](11-webgl2-backend.md), [15](15-webgpu-backend.md)). The work covers what an editor does with its GPU backend and its caches when it is out of view, hidden or losing its context, and what it computes while the user is idle. It also covers Canvas 2D exactness and the brush cursor latency, plus fixes from an adversarial review of the WebGPU backend.

## Summary

- **Off-screen release.** An editor scrolled fully out of view releases its GPU backend after 3 s and draws with Canvas 2D, so it shows no blank frame when it returns. A WebGL editor keeps a reservation for its slot, so other editors cannot take it. It gets the backend back on return. A quick scroll past releases nothing.
- **Losses mid-stroke.** A loss demotes the editor at once, and the Canvas 2D stand-in keeps drawing the stroke, so no input is lost and no frame tears. Promotions (a restore, a return on screen, a WebGPU device arriving) wait for `pointerup`.
- **Cache release.** A hidden page, or a stage with no size, frees the compositor's below-active cache and the prefetched frames, along with the backend and the playback cache. They are rebuilt lazily.
- **Idle prefetch.** Frame step with 4 layers and 400 ms of idle time: **79 → 10 ms at HD and 298 → 15 ms at 4K** (WebGL 2, CPU 1×). Canvas 2D: 104 → 9 ms and 295 → 9 ms. At CPU 4×, HD drops 425 → 14 ms. At 4K and CPU 4× a frame takes about 1.4 s to composite, so 400 ms of idle is not enough and the result is unchanged. Without idle time the step costs the same as before.
- **Exact Canvas 2D.** At fractional zoom of at least 1, Canvas 2D draws exact strips while at most 256 columns plus rows are visible (a fitted document up to 128 × 128), at no measurable cost. Larger views keep the inexact scaled `drawImage`, because strips cost 3–14 ms more per full redraw there, against a 1.5 ms budget.
- **Cursor prediction.** The brush cursor and footprint preview are drawn at `PointerEvent.getPredictedEvents()` positions. Painted pixels and the hover never use them. The latency gain was not measured (see below).
- **WebGL 2 after the first frame.** Without a spare context, Canvas 2D draws the mount's first frame and WebGL 2 is promoted in idle time after it: the cold mount is 34% faster in Firefox and 18% in WebKit, with no change in Chromium or to the warm first input ([below](#webgl-2-promoted-after-the-first-frame)).
- **No regressions** in per-frame main-thread work for stroke, overlay, pan and zoom, at HD and 4K, CPU 1× and 4× (WebGL 2): no comparison was significant.

## Method

- Machine: i7-13700K, RTX 3070 Ti, Windows 11, Chromium 159 headless with the `hardware` GPU preset, from `node bench/browser/run.mjs --scenario ui-vp-backend --gpu hardware`.
- Comparison: the frozen build of `a3eb461` (`bench/browser/builds/base`) against this branch, interleaved over 5 rounds, one benchmark process at a time, at CPU 1× and 4×.
- New `ui/vp-backend` parameters:
  - `zoom`: a set zoom after the fit.
  - `gap`: idle milliseconds before each frame step.
  - `op=present`: Canvas 2D only. One full synchronous redraw after a 7 px pan, flushed by a 1-pixel `getImageData`. The per-frame ops measure only main-thread recording, while Canvas 2D raster runs on the GPU process. The readback adds a fixed floor of about 16–20 ms, so the difference between variants is the cost.

## Off-screen release

- `Viewport` observes its stage with an `IntersectionObserver` (200 px margin) and reports it to its `BackendLifecycle` (`src/ui/render/lifecycle.ts`), which holds the whole lifecycle in this note.
- When the stage leaves the viewport, a timer of `offscreenMs` (`contextRegistry().offscreenMs`, default 3000) starts. When it fires, the editor parks:
  - It installs Canvas 2D, which draws the current picture at once.
  - It releases the GPU backend through its `GpuProvider` for `park`. The WebGL 2 provider first adds the editor's key to the registry's `reserved` set, then frees the context without keeping it spare; so does an editor whose backend stands by (lost awaiting a restore, or a too-large screen). A lost context released this way, or by a hidden page, counts as restored, so the editor takes a new one on return or show (one of its retries).
  - It stops prefetch.
- `acquireContext` counts other editors' reservations against the budget only for editors out of view. Editors in view win: one that needs a slot takes over the oldest reservation, and that editor competes again when it returns. The budget of 2 live contexts holds.
- An editor refused for the budget registers with `waitForContext` and tries again (in a microtask) whenever a slot or reservation is freed.
- Coming back into view cancels the timer, or unparks the editor, which retries its GPU backend. An editor that left the view while the page was hidden, or was mounted there, starts the timer when the page shows.
- `destroy` and a resume drop the reservation.
- e2e `render-lifecycle.spec.ts`: park after 150 ms, opaque stand-in, return to WebGL 2, a quick scroll past releasing nothing; a newcomer in view taking the reservation and the returning editor getting a slot once one frees; parking after a hidden page; a lost editor getting WebGL 2 back after parking.

## Losses mid-stroke and deferred swaps

- `ViewportInput.busy` is true during a stroke, host gesture, pan or pinch. `onIdle` fires when the last pointer ends.
- A loss still demotes at once. The stroke continues on Canvas 2D from the same JS composite, so every pointer event is painted.
- `tryGpu`, an arriving WebGPU backend (`adoptWebGPU` holds it) and an unpark all wait for `onIdle` (`BackendLifecycle.gestureEnded`).
- e2e: a WebGL context is lost mid-stroke and restored mid-stroke. Every pixel of the stroke is painted, Canvas 2D shows the stroke so far without a blank frame, and WebGL 2 returns only after `pointerup`.

## Cache release

`FrameSource.releaseCaches()` runs on suspend (hidden page, or a stage with no size). It frees:

- the compositor's below-active cache (`Compositor.releaseBelow`, 33 MiB at 4K)
- the prefetched frames
- an onion in flight

The below-active cache is rebuilt tile by tile by the next composite. A disconnected editor drops all of it with its viewport. e2e: the hidden page frees both caches, and they return after the next edit.

## Idle prefetch

- Once the shown frame is complete and current, with nothing else pending, not stroking and not playing, `FrameSource` composites the next and previous frames into `ahead`. It follows the active clip's occurrences, or the document's frame order, and wraps like `Editor.stepFrame`. With the onion skin on, each step also needs its frame's onion neighbours, so whole groups are cached (the next frame with its neighbours, then the previous one) and a group that does not fit the cache is skipped.
- It runs in idle time, in 8 ms slices of bands sized from the measured cost per row, through `Compositor.compositeAside`. That path uses the tile summaries but leaves the shown frame's below-active cache alone.
- The cache holds at most the playback cache's 64 MiB: two 4K frames, or one when a frame is larger.
- A step to a cached frame swaps the buffer in without recompositing. The frame it leaves is kept, if it is complete and current, so stepping back is instant too.
- Invalidation:
  - Pixel changes drop the frames they touch.
  - Any structural change drops everything.
  - Playback, a host picture and a new document drop the cache.
  - A version counter keeps a stale composite from ever being kept.
- `browserIdle` uses `requestIdleCallback`, or a 50 ms timeout with a 6 ms budget where there is none.
- An early version gave no gain at 4K: one slice per idle period, and a long idle period is 50 ms. Slices now continue in new tasks of the same period while it has time left, and input still goes first between tasks.

Frame step to the next frame, wall time until fully shown (median ms, 4 layers, 3 frames):

| Backend | CPU | Document | Base, 400 ms idle | New, 400 ms idle | Base, no idle | New, no idle |
|---|---|---|---:|---:|---:|---:|
| WebGL 2 | 1× | HD | 79.3 | **9.7** | 117.1 | 100.1 |
| WebGL 2 | 1× | 4K | 298.4 | **14.8** | 299.6 | 299.9 |
| Canvas 2D | 1× | HD | 104.3 | **9.1** | 116.6 | 116.1 |
| Canvas 2D | 1× | 4K | 295.3 | **9.1** | 299.4 | 299.7 |
| WebGL 2 | 4× | HD | 425.2 | **14.4** | 299.1 | 299.7 |
| WebGL 2 | 4× | 4K | 1524.7 | 1538.2 | 1343.8 | 1231.0 |
| Canvas 2D | 4× | HD | 417.6 | **15.5** | 301.4 | 301.4 |
| Canvas 2D | 4× | 4K | 1380.0 | 1452.4 | 1718.4 | 1573.6 |

Bold results are significant (Holm-adjusted). All the others are equivalent or not significantly different. Each cell has n = 15, so tails are wide. At 4K and CPU 4× the composite needs more idle time than 400 ms.

## Exact Canvas 2D at fractional zoom

**Problem.** A scaled `drawImage` can paint a device pixel whose center falls on a texel edge with the neighboring texel. Canvas 2D matched 98.6% of opaque pixels at 2.37× ([05](05-render-benchmarks.md)).

**Approach.** `StripMap` computes, for each visible document column and row, the device run the hit-testing formula `floor((device + 0.5 - pan) / zoom)` gives it. The drawing is then in two passes:

1. Each column, one texel wide, is stretched to its run in an intermediate canvas.
2. Each row of that canvas is stretched to its device rows.

A one-texel source scaled to whole device pixels has no edge to round. The grid lines and the edge hairline move to the same device boundaries; the hairline at the fractional edge had blended into the last column.

**Caching.** The result is cached in a screen-sized canvas. It is redrawn fully on a view change, and otherwise only where the artwork changed.

**Tests.**

- e2e: `render-backends.spec.ts` pixel mapping now includes `canvas2d`, with 0 wrong opaque pixels at fractional and integer zoom, at DPR 1, 1.5 and 2, in Chromium, Firefox and WebKit.
- Unit: the strip map matches the formula for 200 random views.

**Cost.** Flushed full redraw at an HD screen, HD document, CPU 1× (base → new, median ms):

| Zoom | Strips (columns + rows) | Base | New, uncapped | New, capped at 256 |
|---|---:|---:|---:|---:|
| 1.07 | about 2000 | 35.2 | 49.3 (+14) | falls back |
| 1.5 | 2002 | 30.6 | 36.1 (+5.6) | 23.5 vs 24.9: no difference |
| 2.5 | 1200 | 21.6 | 25.6 (+4.0) | falls back |
| 6.5 | 465 | 19.3 | 22.6 (+3.3, capped at 512) | falls back |
| 12.5 | 243 | 19.1 | — | 19.1 (ratio 0.996) |
| 4 (integer) | — | 20.5 | 19.9 | 19.9 |

- At CPU 4×, zoom 12.5 measured 39.4 → 41.9 ms (ratio 1.06 [0.96, 1.14], not significant).
- Each strip costs about 5–7 µs of raster, and the target is under about 1.5 ms per full present at HD at CPU 1×. So strips are used only while at most `STRIP_MAX_RUNS` = 256 columns plus rows are visible (`useStrips`). That covers a fitted document up to 128 × 128, the common pixel-art case.
- Larger views keep the scaled `drawImage` and its known inexactness. WebGL 2, the default, is exact everywhere.
- The main-thread cost of pan, overlay and stroke at those zooms (`op=pan|overlay|stroke`) showed no significant difference. Raster runs off the main thread, which is why `op=present` was added.

## Brush cursor prediction

- `ViewportInput` reads the last of `getPredictedEvents()` on mouse and pen moves while hovering or drawing. It hands the predicted document cell to `VectorPass.predicted`, which only the brush cursor and footprint preview draw.
- `editor.hover` (status bar, rulers), painted pixels and coalesced stroke input use real events only.
- The prediction is cleared on pointer up, cancel, leave, wheel, pans, pinches and host gestures. It is also dropped when the hover changes by anything but the event that made it (the keyboard crosshair, a refreshed hover) or the view changes (keyboard zoom, pan).
- It is dated: the cursor uses it for at most `PREDICTION_TTL_MS` (24 ms, about a frame), and a redraw follows, so the cursor settles on the real position once the pointer stops.
- e2e: a synthetic move with a prediction draws the cursor at the predicted cell while the hover stays put, and a stroke never paints the predicted cell. A second e2e covers the stop, the keyboard crosshair and a keyboard zoom.

**Latency not measured.** Perceived latency is input-to-photon time, and that needs a high-speed camera or a hardware latency rig. Playwright's synthetic input comes from no real device, and a headless browser presents to no display. Pixiful only chooses where the cursor is drawn, so what the change can gain is bounded by the browser's prediction horizon. Where a browser returns no predicted events, nothing changes.

## WebGPU review fixes

1. **Losses during creation.** A device lost, or any failure after a device was obtained, during creation is a loss with retries (`LossPolicy`), not a permanent give-up. Validation errors alone (error scopes around creation) mean unsupported. Each failure or loss is counted once, when it happens; adopting the backend a retry brings counts nothing. A backend whose device is lost while it waits for a stroke's end is dropped, never adopted dead, and a new one is asked for.
2. **Failure after a page show.** It falls back to WebGL 2, not straight to Canvas 2D.
3. **Re-insert.** A re-inserted WebGPU editor takes no WebGL stand-in slot. It is remembered by `contextKey` in the registry's `webgpu` set. e2e: the peak WebGL count is 0 and the renderers shown never include `webgl2`.
4. **Giving up.** Giving up WebGPU clears `gpuAllowed` when the WebGL refusal is a caveat or unsupported, so `auto` asks for no more contexts.
5. **WebGL 2 retries exhausted.** The editor moves to WebGPU.
6. **Screen checks.** `screenResized` (then `checkGpuScreen`) also requires `gpu.fits(doc)`. There is no e2e: documents stop at 4096, and every test browser's texture limit is at least 4096.
7. **Errors and uploads.**
   - `uncapturederror` is watched once per device, not per editor: an error cannot be traced to the editor that caused it, so it is logged once per page and the shared device is destroyed once. Every editor on it then takes the device-loss path.
   - The two creation error scopes are popped in the task that pushed them (no await in between), so concurrent creations on the shared device do not nest.
   - Onion textures are reused.
   - Rectangles at least 75% of the width upload whole rows.
   - Packed uploads go in chunks of at most 4 MiB.
8. **Readback.** A presented-canvas readback (`readPresented`) is checked in the pixel-mapping e2e for WebGL 2 and WebGPU. [15](15-webgpu-backend.md) now describes `copyTextureToTexture` correctly.

## Round-2 review fixes and the lifecycle extraction

- **Blank editor from a hidden spare.** A WebGL 2 context standing by hidden (a screen larger than the texture limit) was kept spare on removal with its layer still `display: none`; the next editor adopted it and showed nothing. A hidden layer keeps no spare, an adopted spare is shown, and the mount path shows its GPU backend as `install` does. e2e: `render-backends.spec.ts`, unit: `webgl2.test.ts`.
- **Below-active cache rebuilt after release.** A full recomposite chose its split once; a release between its bands was undone by the remaining bands and never re-armed. Releasing now clears the split of the job in flight. Unit: `frame-source.test.ts`.
- **Ink drawn between frames.** The vector layer over a GPU canvas is cleared when the last frame or anything since (a host overlay drawing late) left ink. e2e: `render-backends.spec.ts`.
- **Stuck on Canvas 2D after a loss and a hidden page.** Suspending now treats a lost context awaiting its restore as released, as parking does, so the editor gets a context again on show. e2e: `render-lifecycle.spec.ts`.
- **Spares.** A page-level `visibilitychange` listener (registered once in `webgl2.ts`) loses the spare when the page hides, whichever editors remain; an editor moving to WebGPU or suspended releases only its own context, never another editor's spare.
- **Extraction.** The lifecycle moved out of `Viewport` into `BackendLifecycle` (`lifecycle.ts`) behind a narrow `LifecycleHost`, and the GPU-kind branches into one `GpuProvider` per kind; the WebGL 2 provider owns the spare and reservation policy, so a parked editor's reservation no longer depends on being made before `destroy()`. Behavior is unchanged: the e2e suites above pass as before, and `render-lifecycle.test.ts` covers the state machine in Node with fake backends.

## WebGL 2 promoted after the first frame

Creating the first WebGL 2 context of a page sat on the mount's critical path: in headed Firefox it took the cold mount from about 50 to about 80 ms, and in WebKit it was most of the 46 ms the mount gained ([18](18-before-after.md#firefox-and-webkit-cold-mount)). Chromium's context costs about 4 ms.

- **Rule (all engines).** An editor mounting while a removed editor's context is spare (`contextRegistry().spares`) adopts it at once, as before: adopting costs about 1 ms. Otherwise Canvas 2D draws the first frame, and WebGL 2 is promoted in idle time after that frame is painted (a frame callback, then `browserIdle`: `requestIdleCallback`, or 50 ms later in Safari, which has none). It reuses `tryGpu` and the swap, so WebGL 2 draws in the swap's own task and no blank frame shows.
- **Results** (headed Firefox, headless WebKit and Chromium with `--gpu hardware`, `ca0823c`/r2/new interleaved, 10 rounds; [18](18-before-after.md#firefox-and-webkit-cold-mount)): the cold mount to first pencil input is 34% faster than r2 in Firefox (as fast as before the refactor) and 18% faster in WebKit; Chromium shows no difference. The warm first input is unchanged in all three. The WebGL 2 frame comes 11 ms later in Firefox, 8 ms in Chromium (loopback) and about 100 ms later in WebKit (the 50 ms fallback and its 30 ms frames), while the first frame comes 27 ms earlier in Firefox, 42 ms in WebKit and 5 ms in Chromium.
- **Tried, not kept.**
  - Deferring every mount, the spare too: in WebKit the warm first input became 1.76× slower, because r2's Canvas 2D backend spends 8–50 ms there on its first two `drawImage` calls into a fresh screen-sized canvas (r2 forced to Canvas 2D: ready 49 ms against 19 ms with the spare). The spare rule keeps the warm mount as it was.
  - A timer task right after the frame instead of idle time: the promotion then ran before the tasks that follow the first frame (in the benchmark, the end of the first input's frame), and Firefox's cold mount gained nothing (1.48× before against 1.53× for r2).
- **Lifecycle.** The promotion waits for a gesture's end (it is asked for again a frame later), and it is dropped by an editor that parks, hides or is removed first: no context for an editor that never shows. A parked editor whose promotion was dropped takes WebGL 2 when it returns; a hidden page creates it on show, as before. While it is pending, `auto` starts no WebGPU and a new document does not promote early. Refused for the budget, the editor now waits for a slot (before, a mount-time refusal without WebGPU kept an opaque top canvas and never asked again); refused for software rendering or no WebGL 2, it never asks again.
- **Stand-in.** The top canvas is taken transparent whenever WebGL 2 may run, and Canvas 2D paints an opaque bed on it (as for an editor mounted asleep or parked). The stand-in frame is exact for fitted documents up to 128 × 128 (strips); larger views at fractional zoom may differ by one device pixel at document pixel boundaries until the swap.
- **WebGPU.** With `renderer: "webgpu"`, Canvas 2D now stands in until the device is ready: the promotion takes no WebGL context while WebGPU is on its way.
- **Tests.** Unit (`render-lifecycle.test.ts`): Canvas 2D first and WebGL 2 after the promotion, the spare taken at mount, a gesture, a park, a hidden page and a removal before the promotion, no WebGPU in `auto` while it is pending, the budget wait and the software-rendering refusal. e2e (`render-backends.spec.ts`): a mounted editor reaches WebGL 2 within a second, the swap's task already shows the final pixel, and the artwork is exact; the e2e helpers wait for the promotion (`afterPromotion`) where a test needs the backend settled.

## Not done

- Phone measurements: no real devices.
- Off-screen release on a real long scrolling host page.
- Cursor prediction latency.

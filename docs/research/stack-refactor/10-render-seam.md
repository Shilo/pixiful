# Render seam and the Canvas 2D backend

6 December 2026. This records what the render refactor did, the choices measured along the way and what a GPU backend plugs into. It follows [03](03-render-coupling-audit.md) (inventory and invariants), [01](01-render-backends.md) and [07](07-challenge.md).

## The seam

`Viewport` (`src/ui/viewport.ts`) keeps its API for the workspace, the host controller and tests. It wires focused modules in `src/ui/render/`:

| Module | Owns | DOM |
| --- | --- | --- |
| `view-model.ts` | zoom, unrounded origin, rounded pan, DPR, backing size, fit, refit, centre, zoom steps, view save and restore | none |
| `plan.ts` | `FramePlan`: the pixel layer as data (size, transform, checker cell, grid, onion, shadow, edge, theme strings), `samePixels` | none |
| `frame-source.ts` | the JS composite (`Compositor`, dirty rectangles, time-sliced full recomposites that keep the old picture), host display pictures and `sampleDisplay`, playback cache policy, onion neighbours, and `layerStack()` for later GPU compositing (since removed until GPU compositing's trigger is met, [08](08-decision.md)) | none |
| `backend.ts` | `RenderBackend`, `backendChain` / `chooseBackend`, the `renderer` preference and `?pixiful-renderer=` | none |
| `canvas2d.ts` | the Canvas 2D backend | lazy (offscreen canvases made through an injectable factory) |
| `vector.ts` | the shared vector pass: overhang, ants, mirror axes, host overlays (isolation unchanged), cursor, rulers | draws on a given context |
| `input.ts` | pointer, wheel and pinch routing, host interaction lifecycle | listens on the top canvas |

Every module loads in Node; the unit tests construct the view model, plans, the frame source (with a recording backend) and the Canvas 2D backend (with recording fake canvases).

`RenderBackend`: `kind`, `sharesTopCanvas`, `onLost` / `onRestored`, `resize(w, h)`, `setArt(bytes, w, h)` (binds the straight-alpha composite buffer), `uploadArt(rect | null)`, `setOnion(layers | null)`, optional `keepFrame` / `showFrame` / `dropFrames` (playback cache), `drawPixels(plan)`, `vectorContext()`, `destroy()`. A GPU backend sets `sharesTopCanvas = false`, inserts its canvas after the top one with `pointer-events: none` and `aria-hidden`, and the façade then clears the top canvas before the vector pass (that branch is the one piece still to write with the first GPU backend). Creation is synchronous for Canvas 2D; the façade's `createBackend` is the place to add an async GPU create that starts on Canvas 2D under the top canvas and swaps when ready (07 §2).

## Canvas 2D: what was measured and kept

Harness: `bench/browser` ([04](04-benchmark-methodology.md)), new variant `ui/vp-frame`: a full-coverage HD or 4K document, one change per frame, a synchronous viewport draw, then `sync2d` so the time includes the canvas's GPU work. Chromium 159 headless with the hardware GPU (RTX 3070 Ti), 1440 × 900 viewport, interleaved rounds. The machine was shared with other benchmarks (host CPU 80–100% busy), so only ratios with confidence intervals are reported.

Three strategies, all checked byte-exact against the previous renderer by comparing whole screen canvases after strokes, hover and grid at fractional and integer zoom, DPR 1, 1.5 and 2:

- **K1: cache the whole pixel layer** (bed through edge) and repaint only the dirty screen rectangle of it. Not exact at fractional zoom: Chromium crops a clipped, scaled `drawImage` geometrically, so a device pixel whose centre falls exactly on a texel edge (common at fit zoom, e.g. 0.48125) samples the neighbour. Exact only at integer zoom, so fractional zoom fell back to full repaints, and strokes at fit zoom got 1.10× slower (HD) or no better (4K).
- **K2: cache only what lies under the artwork** (bed, shadow, checker, onion) and draw the artwork, grid and edge every frame. Exact everywhere. **Kept.**
- Partial repaint: dropped (see K1).

Medians, refactored renderer without the cache → K2 (1 layer, 1× CPU), ratio with 95% CI:

| Scenario | HD fit | HD 2× | 4K fit | 4K 2× |
| --- | --- | --- | --- | --- |
| hover (cursor moves) | 0.21 [0.17, 0.29] | 0.35 [0.31, 0.37] | 0.27 [0.20, 0.33] | 0.42 [0.38, 0.48] |
| stroke segment | 0.27 [0.23, 0.30] | 0.53 [0.38, 0.60] | 0.19 [0.16, 0.25] | 0.40 [0.35, 0.46] |
| pan 7 px | 1.01 [0.92, 1.13] | 1.00 [0.97, 1.08] | 1.05 [1.00, 1.13] | 1.14 [1.00, 1.33] |

Pan, zoom, resize and theme changes repaint the base, so they cost what they did (no significant difference). The base costs one extra screen-sized canvas per editor (about 4 bytes per device pixel; 5 MB at 1440 × 900, 20 MB at 2880 × 1800).

Final build against the refactored renderer without the cache, 8 layers, frame time median in ms (direct → final, ratio with 95% CI). The machine was shared and loaded, so wide intervals are noise.

| Scenario | 1× CPU | 4× CPU |
| --- | --- | --- |
| HD hover | 6.02 → 2.81 (0.47 [0.35, 0.67]) faster | 6.61 → 2.81 (0.43 [0.40, 0.47]) faster |
| HD overlay (select-all ants) | 27.3 → 6.53 (0.24 [0.23, 0.25]) faster | 84.3 → 8.72 (0.10 [0.08, 0.55]) faster |
| HD stroke | 5.62 → 2.63 (0.47 [0.43, 0.49]) faster | 9.43 → 4.13 (0.44 [0.30, 0.55]) faster |
| HD pan | 3.12 → 4.00 (1.28 [1.08, 1.84]) slower, 0/4 rounds agree | 44.0 → 44.9 (1.02 [0.20, 4.55]) no difference |
| 4K hover | 27.9 → 23.0 (0.83 [0.76, 0.89]) faster | 112 → 82.2 (0.74 [0.66, 0.95]) no significant difference |
| 4K overlay | 113 → 31.6 (0.28 [0.25, 0.30]) faster | 472 → 99.2 (0.21 [0.18, 0.24]) faster |
| 4K stroke | 26.2 → 22.4 (0.85 [0.71, 0.99]) faster | 79.0 → 74.2 (0.94 [0.89, 0.98]) faster |
| 4K pan | 22.4 → 22.6 (1.01 [1.00, 1.02]) equivalent | 79.2 → 77.8 (0.98 [0.95, 1.02]) no difference |

Pan repaints the base every frame, so the cache is pure overhead there (one extra full-canvas copy). The HD 1× pan regression was not reproduced at 4× CPU or at 4K and its interval is wide; it should be rechecked on a quiet machine. Overlay gains include the cached selection outline.

## Other changes

- Theme tokens are still read once per frame; the base is repainted only when a value string changes, so host overrides apply on the next frame.
- 2D `contextlost` / `contextrestored`: the backend forgets every cached canvas and the façade re-binds and re-uploads from the composite, revealing band by band.
- A selection's outline (`Selection.edges()`, an O(area) scan) is computed once per selection object; it ran on every ants tick, about 18 ms at HD for a select-all.
- `data-view` is written only when it changes; the dead `stage.dataset.cursor` is gone; the ants comment says 240 ms.
- `renderer` option and `?pixiful-renderer=`: see public-api.md. Only Canvas 2D exists, so every value draws with it.

## Left for the GPU backends

- The split-canvas branch in the façade (clear the transparent top canvas, skip `drawPixels` when the plan and uploads are unchanged).
- A backend-neutral pixel readback for the screen probes in canvas-view, host and iteration6 specs (03 §7.3).
- Async create, loss demotion, the context budget (07 R7) and the size-check rule for preloaded chunks (07 R8).

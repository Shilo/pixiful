# Rendering, UI and performance rules

Read this before you change `src/ui/viewport.ts`, `src/ui/render/`, the compositor, the workspace's update path, what loads at startup, or before you claim something is faster. Each rule comes from a measured regression or win; the details are in [architecture](../architecture/architecture.md#rendering-srcuiviewportts-and-srcuirender) and [18](../research/stack-refactor/18-before-after.md).

## Rendering

- Draw through the `RenderBackend` seam and its `FramePlan`; keep backend-specific code out of the viewport and workspace. Changes to which backend draws, and when, go through `BackendLifecycle` with a unit test on fake providers (`test/unit/render-lifecycle.test.ts`).
- Never create a GPU context on the mount path, or in the task that shows a hidden page or returns an editor scrolled out of view. The first frame draws on Canvas 2D and WebGL 2 is promoted after it (`BackendLifecycle.promoteLater`), because a context costs a long task: a page's first in Firefox and WebKit, 80–100 ms on a phone. Only a spare context is adopted at once.
- `auto` never uses WebGPU; it runs only for an explicit `renderer: "webgpu"` (ADR-0009). Promotions wait for the end of a gesture; demotions do not.
- Take WebGL contexts only through the page-wide registry (budget 2), and release backends when the page is hidden, the stage has no size, or the editor is removed. Request no frame after `destroy`.
- Draw only when something changed (`request()`). Hot paths (pointer move, frame draw) allocate nothing per event and read no layout or computed style; the theme is read once per frame.
- The `FrameSource` composite is the source of truth. Recomposite only dirty rectangles, and split work longer than a frame into budgeted slices (idle work at most 8 ms).
- Paint and draw the brush cursor from real and coalesced pointer events only. Predicted events (`getPredictedEvents`) made the cell-snapped cursor jump ahead and back at every speed, so they are not used.

## UI and startup

- Plain DOM through `h()`, with no framework (ADR-0002). Panels re-render only when their input key changes; name what changed in the `state` event.
- Load rare UI on demand or in idle time (see `src/ui/lazy-dialogs.ts`). Run `npm run size` after changing what loads at startup. The targets are soft: raise one only with a measured reason recorded in [the budget](performance-budget.md).
- The public `snapshot()` returns a deep copy. Copy-on-write sharing stays internal and is released explicitly.

## Safari and iOS

There is no device to test on, so follow the known patterns: pinch through `gesturestart`/`gesturechange`; build a `ClipboardItem` from a promise inside the user gesture; keep canvases under 4096² (PNGs encode and decode without a canvas, `src/io/png.ts`); free scratch canvases by setting their size to 0; and keep text fields at 16 px or larger. Record anything unverified in [known issues](../project/known-issues.md).

## Measuring

- Claim a speedup only from an interleaved A/B run of `npm run bench:browser` against the old build as a variant, with confidence intervals and an A/A check ([methodology](../research/stack-refactor/04-benchmark-methodology.md)). Report "no significant difference" as that, not as a win.
- Measure render and startup changes in Chromium, Firefox and WebKit. Cover every backend in e2e tests with `PE_RENDERER=canvas2d|webgl2` (and `webgpu` where available).
- Run one benchmark at a time per machine and per phone; a concurrent run invalidates both. Record results in [18](../research/stack-refactor/18-before-after.md).

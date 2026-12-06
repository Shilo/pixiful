# Round 2: full review, benchmark and fix pass on the new stack

Deferred by the owner on 6 December 2026. Round 1 decided the stack ([08](08-decision.md)) and landed it: the module split and update layer for the UI ([09](09-ui-signals-proposal.md), [12](12-ui-update-layer.md)), the fast exact compositor ([compositor](../../performance/compositor.md)), the render seam ([10](10-render-seam.md)), the WebGL 2 and WebGPU backends ([11](11-webgl2-backend.md), [15](15-webgpu-backend.md)) and the load paths ([13](13-load-paths.md)). Round 2 repeats the whole cycle on the result, from beginning to end, with fresh reviewers who did not write the code.

## 1. Review and challenge (fresh agents, no authors reviewing their own work)

- Re-challenge every decision in 08 against the shipped code and the round-1 numbers: auto order, WebGL 1 dropped, the context budget of 2, GPU layer compositing "not now", no signals and no Lit.
- Check the abstraction:
  - `RenderBackend` must stay the only seam a backend needs.
  - No backend-specific branches should leak into `Viewport`, the frame source or the workspace.
  - Workspace modules should stay cohesive, with no module reaching into another's internals.
- Run an adversarial pass on the newest code, which has had the least review:
  - the WebGPU backend and its swap state machine;
  - the codec worker pool, including CSP `worker-src` when the editor is embedded;
  - the typed `state` payloads and the event-to-render mapping;
  - the time-sliced recomposite under backend swaps.

## 2. Before/after benchmark campaign on a quiet machine

Frozen builds: `ca0823c` (before) and the round-1 tip (after), run interleaved with the [04](04-benchmark-methodology.md) harness. Stop other heavy work while it runs, and include A/A checks.

- **Startup:** app cold start and embedded mount to first pencil input, at the reference network.
- **Drawing:** strokes over an existing HD and 4K image (1, 4 and 8 layers), overlay ticks, pan, zoom, frame switch, layer visibility and opacity changes.
- **Loading images:** PNG, JPEG, WebP and GIF at 256², HD and 4K; a 4K paste; Aseprite open and save; project load and save; autosave.
- **UI events:** tool switch, color change, layer select or toggle with 32 layers, frame step with 64 frames, host status update, and the mount/unmount leak loop.
- **Mobile simulation:** CPU throttle 1x, 4x and 6x, a 390×844 viewport at DPR 3, touch input, and backgrounding with resume.
- **Every backend:** Canvas 2D, WebGL 2 and WebGPU (Edge channel), plus SwiftShader as the no-GPU case.
- **Browser timing runs:** Firefox and WebKit, which round 1 only checked for correctness.
- **Real devices** (needs hardware): an iPhone on iOS 26 Safari, a mid-range and a low-end Android phone on Chrome, an Intel i5-8250U-class laptop and an Apple Silicon Mac. These runs decide 08's WebGPU-first criteria: at least 20% faster on two real phones, runnable in CI, and two clean Safari releases.

Report every metric before and after, with medians, p95, confidence intervals and verdicts.

## 3. Known leftovers from round 1 to fix or decide

- Autosave's conflict check reads the whole stored record (about 100 ms at 4K). A metadata record or Blob storage fixes it, but needs an owner decision about older app versions in other tabs.
- Aseprite save still compresses one cel at a time on the main thread; route it through the codec pool.
- Release the GPU context when the editor is scrolled off-screen or hidden with `display: none`. After a context loss mid-stroke, wait for pointer-up before demoting.
- Release the compositor's below-active cache when the page is hidden. Add a host persistence hook on `pagehide`/`freeze`.
- Idle prefetch of neighboring frames into the playback cache (08 revisions).
- Remaining tool-switch cost: the layout pass clears and restores docking state, and zen mode restyles the whole chrome on each pass.
- The `.panel-resize` `aria-valuenow` race in the accessibility tests, which is more frequent on the hardware GPU.
- Exact strip drawing for Canvas 2D at fractional zoom. A brush cursor that follows predicted pointer events.
- The design for GPU float-preview compositing, built only if its trigger is met (08 revisions).
- Confirm or revise the raised bundle soft targets in performance-budget.md.

## 4. Fix, re-verify and close

Fix valid findings at their root cause with regression tests. Then run the full three-browser e2e suite, the device suite, integration and size. Update the ADRs, architecture.md and this folder with the results.

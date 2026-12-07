# Round 2: full review, benchmark and fix pass on the new stack

Deferred by the owner on 6 December 2026. Round 1 decided the stack ([08](08-decision.md)) and landed it: the module split and update layer for the UI ([09](09-ui-signals-proposal.md), [12](12-ui-update-layer.md)), the fast exact compositor ([compositor](../../performance/compositor.md)), the render seam ([10](10-render-seam.md)), the WebGL 2 and WebGPU backends ([11](11-webgl2-backend.md), [15](15-webgpu-backend.md)), the load paths ([13](13-load-paths.md)) and the render lifecycle ([17](17-render-lifecycle.md)). Round 1 also fixed its own leftovers and measured itself before and after ([18](18-before-after.md)). Round 2 repeats the whole cycle on the result, from beginning to end, with fresh reviewers who did not write the code, on a quiet machine and on real devices.

## 1. Review and challenge (fresh agents, no authors reviewing their own work)

- Re-challenge every decision in 08 against the shipped code and the round-1 numbers: auto order, WebGL 1 dropped, the context budget of 2 (now with editors in view taking slots from parked ones), GPU layer compositing "not now", no signals and no Lit.
- Check the abstraction:
  - `RenderBackend` must stay the only seam a backend needs.
  - No backend-specific branches should leak into `Viewport`, the frame source or the workspace. `viewport.ts` grew with the lifecycle work (park, hold during a stroke, WebGPU swap and retry); decide whether that state machine belongs in its own module.
  - Workspace modules should stay cohesive, with no module reaching into another's internals.
- Run a fresh adversarial pass over the whole stack. Round 1 reviewed each piece once, right after it landed, by reviewers who knew the plan.

## 2. Before/after benchmark campaign on a quiet machine and real devices

Round 1's campaign ([18](18-before-after.md)) ran in headless Chromium on the shared development machine, with mobile simulated by CPU throttling and a phone-sized viewport. Repeat it where round 1 could not:

- **Done (quiet machine).** 7 December 2026: `ca0823c`, the round-1 tip and the round-2 tip three-way interleaved, with A/A checks, on the same workstation with no other benchmark or build work running (host 13–22% busy before each phase). See [18](18-before-after.md#round-2-campaign-quiet-machine). It decided the rows round 1 left too wide: the desktop pan, the tool switch, the 4K PNG open (the 4K GIF open again showed no difference), and the backends' pan and stroke. It confirmed the WebGL 2 mount, phone stroke and phone pan dispatch fixes. Still open: pointer-move dispatch (about 10 µs per move over the before build), the phone pan's work per frame (MDE ±24–55% at 4×, +19% at 6× on 4K), and 3% slower cold paths than the round-1 tip from the bundle growth. The machine is shared, not dedicated: a dedicated machine would only narrow the phone pan further.
- **Done (Firefox and WebKit timing).** In Playwright's Firefox 159 and WebKit 27.2 (no CPU throttling, network emulation or GPU flags there): Firefox has the same split as Chromium (dispatch per move +26–36%, the work after it much lower). The cold mount is 3× slower in Firefox and 1.37× in WebKit, mostly the first WebGL 2 context (all of it in Firefox, about 30 of 46 ms in WebKit). Forced to Canvas 2D, Firefox mounts as fast as before. WebKit's frame-based samples are bound to its roughly 30 ms frames on Windows, so only its dispatch timings count. A headed Firefox on the real GPU pays it too (cold mount 1.5–1.8× before). **Done:** without a spare context the context is now created after the first frame, which Canvas 2D draws: the cold mount is as fast as before in Firefox and 18% faster than r2 in WebKit (still 1.23× before), with Chromium and the warm first input unchanged ([18](18-before-after.md#firefox-and-webkit-cold-mount)). Safari on real hardware is still unmeasured.
- **Real devices** (needs hardware): an iPhone on iOS 26 Safari, a mid-range and a low-end Android phone on Chrome, an Intel i5-8250U-class laptop and an Apple Silicon Mac. These runs decide 08's WebGPU-first criteria: at least 20% faster on two real phones, runnable in CI, and two clean Safari releases. Still needed: none of these ran, so the WebGPU-first criteria, real phone pan cost, real memory pressure and GPU time remain unmeasured.
- **What round 1 could not measure headless:** input-to-photon latency of the predicted brush cursor, and GPU release and return on a long, really scrolling host page with several editors (PixelDoll). Not measured in round 2 either.

Report every metric before and after, with medians, p95, confidence intervals and verdicts.

## 3. Open items carried from round 1

Regressions measured in [18](18-before-after.md), to profile and fix or accept:

- Pointer-move dispatch is 10–25 µs longer on desktop and up to 0.18 ms longer at CPU 4× (the work per frame is lower). First suspect: the input layer's coalesced and predicted event handling.
- Panning on the simulated phone (390 × 844 at DPR 3, CPU 4×) costs 21–27% more main-thread work per frame; desktop pan is not slower.
- A warm mount with WebGL 2 is about 4 ms slower (context and program creation); with Canvas 2D it is faster than before. A cold mount without a spare context no longer creates the context before its first frame ([18](18-before-after.md#firefox-and-webkit-cold-mount)).
- The first 4K zoom on a page costs about 15 ms once; opening a 4K GIF leans slower (1.11, not significant).
- On desktop, the default WebGL 2 backend's main-thread cost per frame is not measurably different from the after build's Canvas 2D, while it holds 35–59 MiB more video memory at 4K. Its measured advantages are exactness at every zoom and the GPU-side present; round 2 should confirm on real phones that WebGL 2 earns its default place.
- Memory is 19–23% higher with WebGL 2 and 11% with Canvas 2D at HD and 4K (the below-active cache, prefetched frames and the art texture). Measure the hidden-page release and decide whether the prefetch should skip 4K documents on low-memory devices (`navigator.deviceMemory`).

Other items:

- **Done.** A 4K Aseprite save still has one long frame of about 85 ms: `doc.snapshot()` in `src/ui/file-io.ts` copies the document before encoding. Snapshots are now copy-on-write, and the compression pool builds job inputs in separate tasks past 8 ms (the larger part of that frame); the longest gap fell 68 → 43 ms, with no long animation frames left ([18](18-before-after.md#round-2-carried-save-and-recovery-items)).
- **Done (read-back); kept (first write).** After each autosave the app reads the previous record back to refresh the Document menu, a full read when another drawing is stored there. The write now reports what it moved there. The first autosave after startup or recovery copies the project text to the worker (about 8 ms), and the worker keeps the last text it wrote; that copy stays, for the reasons in [18](18-before-after.md#autosave-read-back-of-previous).
- **Accepted.** Exact Canvas 2D strips are capped at 256 visible columns plus rows (`STRIP_MAX_RUNS`); larger views at fractional zoom keep the inexact `drawImage` path. GPU backends are exact everywhere. Canvas 2D is the fallback for browsers without WebGL 2, and the difference (a neighboring pixel at document pixel boundaries) is already documented in [public-api.md](../../architecture/public-api.md); lifting the cap would trade exactness for strip work that grows with the view.
- **Tried, not kept.** The layout pass still clears and restores docking on the rail, Colors and side panels to measure them (about 8 records per pass that changes layout). Tried and not kept: switching the docking rules off in a per-editor stylesheet removed the 8 records with identical layout in all three engines, but it made the forced pass 1.4× slower in Chromium and about 5× slower in Firefox and WebKit, where a stylesheet change restyles the whole shadow tree ([18](18-before-after.md#layout-pass-docking-tried-not-kept)). The attribute toggles are the cheapest way to measure; keep them.
- **Done.** A host persistence hook on `pagehide`/`freeze` (the standalone app flushes its autosave there; hosts have no hook). The element's `persistrequest` event ([public-api.md](../../architecture/public-api.md#events)).
- **Done.** `checkGpuScreen` requiring `fits(doc)` is covered by a unit test (`test/unit/render-lifecycle.test.ts`, fake backends with a small texture limit); an e2e is impossible because every test browser's texture limit is at least 4096, the document maximum.
- **Not built.** The design for GPU float-preview compositing, built only if its trigger is met (08 revisions). Its trigger was not met in round 2, and the unused `layerStack()` hook was removed until it is.
- **Confirmed.** Confirm or revise the raised bundle soft targets (106 KiB and 129 KiB) in performance-budget.md. After round 2 the editor chunk is 105.54 KiB and first interaction 128.91 KiB, inside both; the targets stay ([performance-budget.md](../../performance/performance-budget.md)).

## 4. Fix, re-verify and close

Fix valid findings at their root cause with regression tests. Then run the full three-browser e2e suite, the device suite, integration and size. Update the ADRs, architecture.md and this folder with the results.

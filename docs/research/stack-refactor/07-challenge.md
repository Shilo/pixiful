# Challenge: red-team review of the proposed render and UI stack

6 December 2026. This is an adversarial review of the emerging consensus in [01](01-render-backends.md), [02](02-ui-update-model.md), [03](03-render-coupling-audit.md) and [04](04-benchmark-methodology.md), checked against ADR-0001 to ADR-0003 and the source at `ca0823c`. No source was changed, and no browser benchmark was run, because two benchmark sessions were active on this machine. The evidence comes from code reading, the existing `dist/` build of `ca0823c` (gzip sizes only, through `node scripts/size-check.mjs`), PixelDoll source fetched with `gh api`, and public size data.

Labels: **verified** means checked in code or with a deterministic tool for this review. **Cited** means taken from a linked source. **Unverified** means reasoning that still needs a measurement.

## Bottom line

1. **The size baseline in 01 is wrong.** The editor chunk is **83.14 KiB gzip, not 62.0 KiB**. 01 copied a figure from 3 December, and 88 commits have landed since then. Every "it fits in the budget" argument in 01 is void. Nothing on this plan is affordable until the owner sets a new budget.
2. **A WebGL 2 backend sits in a dead zone.** If the display path is the problem, a Canvas 2D underlay cache probably fixes it with zero new contexts. If GPU compositing is the goal, 01 itself says WebGPU compute is the right home. WebGL 2 is justified only if a device benchmark shows that the cached Canvas 2D path still misses budget. That benchmark has not been run. Gate it.
3. **One premise in 02 is false.** A picker drag does **not** emit `state` for an unchanged color: `Editor.pick` returns early when the color is the same (`src/editor/editor.ts:1063`). Pain point 6 and benchmark B3 overstate the problem.
4. **The UI plan carries more risk than the measured problem.** A 15-module split plus a home-grown reactive core is a large rewrite, justified by a hypothesis (02 §1.7) that nobody has measured. A focused patch of about 150 lines, adding no bytes, captures most of the expected gain. Do that first, measure, and only then decide on signals.
5. **PixelDoll is safe with two canvases, but its own WebGL context is not.** Its overlay code uses only path strokes (details in §3). Its world stage, though, holds a **live WebGL 2 context underneath the editor sheet**. That context only shows a warning when it is lost, and it never recovers from eviction.

## Verdict table

| # | Claim | Attack | Evidence | Verdict |
|---|---|---|---|---|
| 1 | Add a `RenderBackend` with WebGL 2 as the default | Canvas 2D is already GPU-composited. 01 measured the 2D blit at 0.3–0.6 ms. The costs 01 attributes to 2D are **self-inflicted**: `shadowBlur` repainted on every frame, one `fillRect` per checker cell, one per grid line, and a full redraw on every hover and ant tick. Three changes remove all of them inside Canvas 2D: a cached underlay bitmap, `createPattern` for the checker and grid, and a split of "pixels changed" from "overlays changed". For PixelDoll, the first-party host, strokes are dominated by `display.render()` of the whole document on every `pixels` event (03 §2.1), which no backend fixes. WebGL 2 also costs a cold first context of 140–230 ms in Firefox and 43 ms in WebKit (01's own table), against 5 ms for Canvas 2D. That cost lands on the time-to-interactive budget, and 01 waved it away only for WebGPU. | 01 §2, §3 and the counterargument in 01; 03 §1.4 steps 4, 5 and 8; `viewport.ts:777` | **Revise.** Build the abstraction only as a by-product of step 1 (the Canvas 2D cache and overlay split). Make WebGL 2 conditional on the settling benchmark below. |
| 2 | WebGPU should not come first | Steelman for WebGPU first: the fallback is Canvas 2D in **both** plans, so "fewer users reach it" only moves people onto the fallback, which already exists. One shared `GPUDevice` removes the context-cap problem, which is real for PixelDoll (row 4). Compute is the only route to exact GPU compositing, which is the one GPU win that matters (48–111 ms recomposites). A split-canvas design also removes the async-construction objection, because the GPU canvas sits under the input canvas, so you can start on 2D and promote later without touching focus or input. What still kills it today: Playwright cannot run it (no DXC in Chromium on Windows, no adapter on Linux CI), there is an open iOS 26.2 flicker bug, device loss needs a full 100+ ms re-initialization, and the API is still changing. | 01 §1, §3, §4 and §7; WebKit bug 301627 | **Holds for now, with a sharper trigger.** WebGPU becomes the right call when **all** of the following are true: (a) the owner approves integer-math compositing and GPU compositing is on the board; (b) a GPU-backed CI runner (branded Edge or Chrome, or real devices) exists; (c) iOS WebGPU is stable on two consecutive Safari releases. If (a) holds, skip WebGL 2 entirely and go Canvas 2D → WebGPU. |
| 3a | Two stacked canvases: compositor cost | One extra transparent full-stage layer on every frame that changes. That is about 12 MiB on a 1170×2532 phone (01 §4). On tiled mobile GPUs, a full-screen alpha blend is not free. | 01 §4 (unverified on devices) | **Revise.** The Canvas 2D path should stay **single-canvas**, with the cached underlay plus overlays redrawn on top. That costs one blit of about 0.3 ms per overlay frame and needs no second layer. Use two canvases only when a GPU backend is active. |
| 3b | `desynchronized` interaction | Pixiful does **not** use `desynchronized` today (`grep` finds no hits in `src/`). Chrome's low-latency path depends on promoting the canvas to a hardware overlay, which requires an opaque context. A transparent 2D canvas stacked above it is likely to block that promotion. So the split design and low latency pull against each other. | `src/ui/viewport.ts:189`; [Chrome desynchronized](https://developer.chrome.com/blog/desynchronized) | **Revise.** Treat low latency as a separate decision. The larger lever, as 01 says, is painting the dirty rectangle in the `pointermove` task. |
| 3c | DPR and subpixel alignment between the two canvases | Both canvases must use **one** backing-size function. If one later adopts `devicePixelContentBoxSize` (03 §4.2) and the other does not, the cursor and ants misregister by 1 device pixel at DPR 2.5 and 2.625, the profiles `devices.spec` already covers. | 03 §4.2, H7; `devices.spec.ts:34–36` | **Holds if** a single `resize()` sizes both canvases in the same `ResizeObserver` callback and draws both synchronously. Add a device-profile e2e check. |
| 3d | Resize flicker | Resizing a WebGL canvas clears it. Under `preserveDrawingBuffer: false` a frame missed after a resize flashes, and the overlay canvas must also repaint in the same callback, or the ants lag one frame. | 03 H7; Chrome blog (WebGL flicker) | **Holds, with that requirement** written into the interface (`resize` then synchronous `drawPixels` and `drawVector`). |
| 3e | Host overlays that use `globalCompositeOperation`, `getImageData` or `ctx.canvas` | **PixelDoll does none of these** (details in §3). The risk exists only for third-party hosts, and the public type allows it. | `gh api` of PixelDoll `UnifiedImageEditor.svelte` and `unified-joints.ts` | **Holds for PixelDoll.** Document the behavior change in `host-controller.md`. With a single-canvas Canvas 2D path (3a), hosts see no change on the fallback, but then overlay semantics differ by backend. Pick one (see required change R6). |
| 4a | Context loss and mid-session fallback | The 3-second restore timeout misfires when the app is in the background, because iOS and Android freeze timers, so the timer fires on resume and demotes needlessly. Run the timeout only while `visibilityState === "visible"`. Canvas 2D can also lose its context: Chrome fires `contextlost` and `contextrestored` on 2D canvases. Today Pixiful ignores this, and the detached `compCanvas` holding the composite would come back blank while only dirty rectangles get re-uploaded. | 01 §4; `viewport.ts` (no `contextlost` handler, `grep` verified); Chrome behavior on Android background **unverified** | **Revise.** Add 2D `contextrestored` → full `invalidate(null)` now; this is a bug fix independent of any backend. Start loss timeouts only while the page is visible. |
| 4b | A registry caps GPU editors at 4 and demotes the rest | The registry cannot see host contexts. When the cap is hit, the browser evicts the **oldest** context, which is usually the host's. PixelDoll's `Experience` (always mounted, `Studio.svelte:593`) owns a WebGL 2 ground (`experience/ground.ts`) that sits under the lazily loaded editor sheet. Its `contextlost` handler only sets a warning, and an evicted context gets no restore event. Four Pixiful contexts plus host contexts against a reported Android cap of 8 is a real risk. | PixelDoll `ground.ts:116–140`, `Studio.svelte:121, 593`; 01 §4 (Android cap unverified) | **Revise.** Default the budget to **1** GPU editor per page. Release the context when the editor is hidden or off screen. Never re-acquire after a loss with no restore. Expose the budget to hosts. |
| 5a | A home-grown signals core of about 1.2 KB | `@preact/signals-core` 1.14.5 is **2,168 B gzip** (Bundlephobia, fetched today), so the saving is about 1 KB. In exchange the project owns the scheduling, the glitch-freedom guarantee and the equality cut-off that the prototype does not yet have (02 §3.2). Vendoring MIT source keeps `package.json` free of runtime dependencies, and the build already keeps legal comments (`legalComments: "eof"`). | Bundlephobia API; 02 §2 and §3.8 | **Revise.** If signals are adopted, **vendor signals-core** (pinned, with a license header) and add `Scope` and the bindings on top. Do not write a new propagation algorithm. |
| 5b | Lit's lit-html alone would be smaller than claimed | lit-html 3.3.3 is **3,214 B gzip**, which confirms 02's "about 3 KB". It would also need a Trusted Types policy named `lit-html` under a host's `trusted-types` directive. | Bundlephobia API | **Holds** (lit-html rejected). |
| 5c | A 15-module split plus signals is lower risk than a focused fix | The measured hot spots have cheap fixes (listed after this table). 02's own decision rule says to do the layout scheduler first if `layoutChrome` takes 60% or more of the time, and nobody has measured that. The picker premise is false (`editor.ts:1063`). A 15-module move of about 70 private fields, with two update models running during migration, is the riskiest path for 238 e2e tests. | `workspace.ts:1707–1717, 1796–1804`; 02 §1.7 and §4.3 | **Rejected as the first step.** Do the minimum change, measure, and then split by pure moves. Signals only if the thresholds in 02 §4.3 are still missed. |
| 6 | 02: editor chunk is 83.14 KiB. 01: it is 62.0 KiB | `node scripts/size-check.mjs` on the existing `dist/` (built from `ca0823c`; `dist/version.js` names that commit) prints **editor chunk 83.14 KiB (+18.14) and first interaction 103.71 KiB (+19.71)**. 62.0 KiB comes from commit `33fa76b` (3 December), whose entry in `performance-budget.md` says "That cut the editor chunk to 62.0 KiB". The budget targets are soft (`OVER` does not fail the build without `--strict`). `workspace.ts` alone is 257 KB of source in the chunk. | `scripts/size-check.mjs`; `git log --follow docs/performance/performance-budget.md` | **02 is right; 01 is stale.** Fix 01 §3. The aggregate gate also has a loophole: a lazy GPU chunk that is `modulepreload`ed at mount is first-interaction code, but `size-check` counts only the static graph of `mount-*.js`. |
| 7 | Nothing important was missed | See §7. The gaps are print and capture of WebGL canvases, Trusted Types (`innerHTML` icon writes), CSP for WASM and workers, color management, CSS containment as a cheap layout lever, and handling of 2D context loss. | §7 | **Revise.** |

## 1. Canvas 2D only: the case and the benchmark that settles it

**The case.** 01's justification for WebGL 2 is "removing the per-frame `shadowBlur`, checker and grid rectangle work and the 2D state machine" (01, counterarguments). Each of those has a Canvas 2D fix:

- **Underlay cache.** Render the bed, the artboard shadow and the checker once per (view, theme, size) into an `OffscreenCanvas` or detached canvas. Each frame then costs one `drawImage`.
- **Checker and grid by pattern.** A 2×2-cell pattern under `setTransform` draws the checker in one call, anchored to the document origin. The grid becomes one `fill()` of a path or a pattern, not (W/z + H/z) `fillRect` calls.
- **Split overlays from pixels.** Keep a cached "art frame" (underlay + onion + artwork + grid + edge). Hover, ant ticks and `invalidateOverlays()` then cost one blit of that frame plus the vector drawing on **the same single canvas**. This needs no DOM change, no `aria`, focus or test changes, and leaves host overlay semantics unchanged.

This approach keeps every invariant in 03 §6.2 by construction, adds no GPU context to the host's page, and has a cold start of 5 ms against WebGL 2's 43–230 ms in WebKit and Firefox.

**What it cannot do.** It still pays one full-stage blit per overlay frame (about 0.3–0.6 ms, measured in 01 on desktop) and one full-stage blit per pan frame. If those blits are what miss budget on a low-end phone at DPR 3, only a GPU path helps.

**The settling benchmark** (04 harness, real GPU, headed, 1× and 4× throttle, plus at least one mid-range Android and one iPhone):

| Variant | Description |
|---|---|
| A | Current `draw()` |
| B | Canvas 2D, cached underlay + pattern grid + overlay-only redraws on one canvas |
| C | WebGL 2 underlay + transparent 2D overlay canvas |

Scenarios: `pan-zoom` and `selection-ants`, plus hover movement at 120 Hz, on a 1440p stage at DPR 2 and on a phone stage at DPR 3, with a 256² document, the grid on, and zoom levels fit, 8× and 32×. Metrics: rAF interval p95, dropped-frame share, and LoAF blocking time.

**Decision rule** (set before running, per 04):

- If B has no dropped frames in pan-zoom on the i5-8250U reference and on the mid-range Android, and C's p95 is not at least 25% better than B's on any target device, **ship B and drop the GPU backend**.
- If C beats B by 25% or more on the phone and B drops frames there, **build C**, behind the registry.

## 2. WebGPU first: what would make it right

These are the strongest pro arguments: the fallback population is served by Canvas 2D either way; a shared device ends the context-cap fight with hosts; compute enables exact integer compositing, which is the real 48–111 ms win; and the split canvas makes async start harmless, because the editor can start on 2D and promote the bottom canvas. Two GPU backends (WebGL 2 now, WebGPU later) means two shader dialects, two loss models and two test lanes. That is worse than one.

It becomes the right call when (a), (b) and (c) in row 2 of the table all hold. Until then, the honest plan is **Canvas 2D only**, with the backend seam kept as an internal interface. The seam costs nothing in bytes beyond the 2D implementation.

## 3. Two canvases and PixelDoll's actual overlay code

Fetched with `gh api repos/Shilo/PixelDoll/contents/...`:

- `app/src/lib/frames/unified-joints.ts:588–593` defines a `PassiveOverlay`. Its `render` returns early while `context.playing` or when the target differs from `controller.getState().target`. Otherwise it calls the host's render callback.
- `app/src/studio/UnifiedImageEditor.svelte:356–403` (`drawJoints`) does the drawing:
  - It calls `getComputedStyle(host)` on every frame and reads `--pixiful-surface-solid`, `--pixiful-label` and `--pixiful-accent`.
  - It draws the bones with `save`, `beginPath`, `moveTo`/`lineTo` through `documentToCanvas`, `lineCap = 'round'`, `lineWidth = 2.5*dpr` and `1*dpr`, `globalAlpha = 0.75`, two `stroke()` calls, then `restore`.
  - It draws the joints with `arc` and two strokes per joint, setting `lineWidth` and `strokeStyle` **outside** its own `save`, so it relies on Pixiful's outer save and restore.
  - It never uses `getImageData`, `globalCompositeOperation`, `filter` or `ctx.canvas`.
- Hit testing (`unified-joints.ts:513`) uses `context.documentToClient`, which does not depend on the renderer.
- `setDisplay(...)` is followed by `invalidateOverlays()` (`UnifiedImageEditor.svelte:755–759`). With a split, that call must still redraw the overlay layer after the display upload (03 H8).

**Conclusion:** the split is safe for PixelDoll's overlays. The PixelDoll risk is the context cap (row 4b), not overlay semantics.

## 4. Context loss and registry fairness

- **Mobile backgrounding.** Loss and restore are fine in principle, because the `PixelBuffer` is the source of truth (01 §4). The defects are in the policy:
  - The restore timer must not run while the page is hidden.
  - A demotion must not happen during an active stroke. Defer it to `pointerup`, or cancel the gesture explicitly.
  - The replacement canvas must be sized by the same `resize()`.
- **Canvas 2D is not immune.** Add `contextlost` and `contextrestored` listeners to the screen canvas and invalidate fully on restore. Whether Chrome also drops the detached `compCanvas` is **unverified**. Treat it as lost.
- **Fairness.** Pixiful cannot count the host's contexts, and eviction targets the oldest context, which is usually the host's. A Pixiful default of 4 GPU editors is unfair to hosts. Use a default of 1, a host-settable budget, release on hide, and no re-acquire after an unrestored loss, so Pixiful never causes a ping-pong of evictions with the host.

## 5. The minimum UI change

These are measured or verified hot spots, each with a local fix and no new runtime code:

1. **Equality guards at the emitters.** `setPrimary`, `setSecondary`, `setTool`, `updateSettings` and the other 27 `emit("state")` sites in `editor.ts` should emit only when the value changes. `pick()` already does this (`editor.ts:1063`); the setters themselves do not (`editor.ts:533–541`). This is about 20 lines.
2. **Gate `layoutChrome`.** In `render()` (`workspace.ts:1712–1717`), compute a cheap `layoutKey` from the inputs that actually move chrome: options-bar content key, Save label, panel visibility, focus mode, host chrome key and breakpoint. Queue `layoutChrome` only when the key changes. Observers still trigger it as they do today. This is the single change 02 itself expects to matter most.
3. **Delete the `describeTips` scan.** Add one `setTip(el, tip)` helper that writes `data-tip` and `aria-description` together. Then remove the per-render `querySelectorAll("[data-tip]")` pass (`workspace.ts:1796–1804`).
4. **Keyed rows for layers and frames.** Reuse the `Map` reconciler pattern already in `host-chrome.ts:98–118` (about 40 lines). This addresses the focus and blank-thumbnail cluster without a reactive core.
5. **Pure-move extraction** of popovers, dialogs, IO and keys, as in 02 step 1. This is reviewable, behavior-free, and may *shrink* the bundle, because module-level functions mangle better than class members (**unverified**; measure it).

Then run benchmarks B1, B4, B5 and B6. Adopt signals (vendored signals-core) only if the 02 §4.3 thresholds are still missed after these five changes.

## 6. Bundle budget

| Figure | Source | Status |
|---|---|---|
| Editor chunk 83.14 KiB (85,139 B), target 65 | `size-check` on `dist/` at `ca0823c` | **Verified** |
| First interaction 103.71 KiB, target 84 | same | **Verified** |
| Editor chunk 62.0 KiB | `performance-budget.md`, commit `33fa76b`, 3 December | **Stale** by about 21 KiB |

Consequences:

- `docs/performance/performance-budget.md` is itself stale. The owner must either re-baseline or schedule a size-reduction task before any feature bytes land. Candidates: lazy dialogs (about 3–4 KiB per the budget doc) and `workspace.ts` dead code.
- `size-check` must count any chunk that is preloaded at mount (for example a GPU backend) in the first-interaction aggregate. Otherwise the gate can be passed by moving bytes into a lazy chunk.

## 7. What the team missed

- **Print, screenshot and session-replay tools.** A WebGL canvas with `preserveDrawingBuffer: false` reads back blank through `toDataURL` or `drawImage(canvas)` outside the frame that drew it. A split canvas gives such tools only the overlay. That breaks host bug-report and replay tools and `window.print()` captures of the editor. Pixiful's own exports are unaffected (they use `doc.composite`). Document this, or render a 2D snapshot on `beforeprint`.
- **Trusted Types.** Icon writes use `innerHTML` (`workspace.ts:1989, 2291, 2298, 2768, 2808, 4839`, `host-chrome.ts:85`, and `dom.ts:24` through the `html` prop). Under `require-trusted-types-for 'script'` these throw. The UI refactor is the right moment to build icons with `createElementNS` or by cloning a parsed `<template>`. WebGL and WGSL shader strings are not Trusted Types sinks and are not governed by CSP.
- **CSP.** Shaders need nothing. **WASM** (ADR-0003 option e) needs `'wasm-unsafe-eval'`. Worker or `OffscreenCanvas` rendering needs `worker-src blob:` with the current inline-worker build (`gif-encode.ts:7`; `known-issues.md:21`). The strict-CSP e2e test (iteration 5, B1) must also cover any GPU path.
- **Worker rendering.** `transferControlToOffscreen` would isolate presentation from main-thread layout jank. Input, the compositor and the overlay `ctx` contract (03 H4) stay on the main thread, though, and sharing the `PixelBuffer` needs `SharedArrayBuffer`, which requires cross-origin isolation that an embedded component cannot impose on its host. Not worth it now.
- **Color management.** Set `colorSpace: "srgb"` on 2D contexts and `drawingBufferColorSpace = "srgb"` on WebGL explicitly. Tokens such as `color(display-p3 …)` must resolve through the same 2D parser (03 §4.1). Leave HDR out of scope: no float16 drawing buffers and no tone mapping.
- **CSS containment as a layout lever.** `contain: layout paint` exists only once in `styles.ts:23`. Containing the bars and panels could cut the cost of each forced layout in `layoutChrome` at near-zero byte cost. Measure it with B1.
- **Accessibility.** The split keeps `role="application"` on the top canvas (03 H1), which is fine. Separately, the ants read `prefers-reduced-motion` only on `state` events (`viewport.ts:1114`), with no change listener. Fix this while touching that code.

## Required changes to the plan

- **R1. Fix 01 §3's size figure** (62.0 → 83.14 KiB) and the conclusion that depends on it. Get an owner decision on the budget before any feature bytes land.
- **R2. Reorder the render work.**
  1. Single-canvas Canvas 2D underlay cache, pattern checker and grid, overlay-only redraws, and 2D `contextrestored` handling.
  2. Run the settling benchmark in §1 on real devices.
  3. Only if it fails, add WebGL 2 with the split canvas.
- **R3. Correct 02:** picker drags do not emit `state` for an unchanged color (`editor.ts:1063`). Rescope pain point 6 and B3 to the setter paths.
- **R4. Replace the UI first step** with the five-item minimum change in §5. Defer the 15-module split to pure moves and signals to a measured decision.
- **R5. If signals are adopted, vendor `@preact/signals-core`** (2,168 B gzip, MIT) rather than writing a new propagation core. Add `Scope` and the bindings in-house.
- **R6. Keep one overlay model per backend and document it.** Canvas 2D stays single-canvas, so host semantics are unchanged on the fallback. GPU mode stacks a transparent layer, and `host-controller.md` must state that overlays may draw on a separate layer.
- **R7. Change the registry defaults:** budget 1, release on hide, no re-acquire after an unrestored loss, a host-settable budget, and loss timers that run only while the page is visible. Add a PixelDoll integration check with the world stage's WebGL context live.
- **R8. Make `size-check` count preloaded lazy chunks** in the first-interaction aggregate.
- **R9. Write the WebGPU trigger down as (a), (b) and (c)** in row 2. If (a) is ever approved, go Canvas 2D → WebGPU and skip WebGL 2.
- **R10. Add the missed items to the refactor checklist:** print and capture behavior, Trusted Types-safe icons, explicit sRGB color spaces, CSP coverage of any GPU or worker path, CSS containment as a measured experiment, and a reduced-motion change listener.

## Sources

- [Chrome: low-latency rendering with the desynchronized hint](https://developer.chrome.com/blog/desynchronized)
- Bundlephobia size API: `https://bundlephobia.com/api/size?package=@preact/signals-core` (1.14.5: 5,888 B minified, 2,168 B gzip); `…?package=lit-html` (3.3.3: 7,286 B minified, 3,214 B gzip). Both fetched 6 December 2026.
- PixelDoll: `app/src/studio/UnifiedImageEditor.svelte`, `app/src/lib/frames/unified-joints.ts`, `app/src/studio/experience/ground.ts` and `app/src/studio/Studio.svelte`, read through `gh api repos/Shilo/PixelDoll/contents/...` on 6 December 2026.

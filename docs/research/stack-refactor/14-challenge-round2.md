# Challenge, round 2: red-team review of the stack decision

6 December 2026. This is an adversarial review of [08-decision.md](08-decision.md), checked against the evidence in [05](05-render-benchmarks.md), [06](06-ui-benchmarks.md), [07](07-challenge.md), [09](09-ui-signals-proposal.md), [10](10-render-seam.md) and [compositor.md](../../performance/compositor.md), and against the code in `src/ui/render/*`, `src/core/compositor.ts` and `src/core/composite.ts` at `7d9fd83`. Nothing in `src/` changed and no browser benchmark ran, because three teammates were benchmarking on this machine. The evidence comes from reading code and docs, plus web research done today.

Labels: **verified** means checked in code or in a linked document for this review. **Cited** means taken from a linked external source. **Unverified** means reasoning that still needs a measurement.

## Bottom line

1. **The code contradicts D1.** `AUTO_CHAIN` in `src/ui/render/backend.ts` is `["webgpu", "webgl2", "canvas2d"]`, so `auto` would try WebGPU first, the opposite of 08's provisional order (**verified**). Fix it before the GPU backends join `AVAILABLE_BACKENDS`. Otherwise the first GPU backend to land silently becomes the default.
2. **WebGL 2 first holds,** even with swap-on-ready. Swap-on-ready hides WebGPU's 120–180 ms initialization, but it also guarantees a visible swap from the inexact Canvas 2D frame to the exact GPU frame. WebGL 2 can be created synchronously in about 10 ms and needs no swap at all. Every per-frame benchmark either ties WebGPU or favors WebGL 2. WebGPU is available on 83% of reporting browsers against about 98% for WebGL 2, and CI cannot run WebGPU at all.
3. **"Not now" for GPU compositing holds, but for a different reason than 08 gives.** The 7x figure in 05 compares against the **old** compositor. Against the round-1 compositor, a desktop 4K x8 open is now faster in JS (about 110 ms cold mixed, against 258 ms for GPU compositing). GPU compositing still wins under CPU throttling (about 850 ms against 276 ms at 4x), which is exactly where its +253 MiB of memory is least affordable. An exact alternative for frame switches exists: prefetch neighboring frame composites while idle.
4. **The context budget should be 2, not 4 or 1,** with release on hide and back-off on eviction.
5. **08 is missing a mobile memory and lifecycle plan.** Pixiful budgets only cels (512 MiB). Derived buffers (the composite, the below-active cache, the 2D composite canvas, the onion, the play cache, GPU textures) and history (256 MiB) are not counted. Nothing reacts to `visibilitychange` or `pagehide` (**verified**: `grep` finds no hits in `src/`). Those are the levers that decide whether iOS kills the tab.

## Verdict table

| # | Decision in 08 | Attack | Evidence | Verdict |
|---|---|---|---|---|
| 1 | `auto` = webgl2, then webgpu when the WebGL budget is spent, then canvas2d | The owner suggested WebGPU first, and swap-on-ready already hides its initialization. | See §1. Per frame: WebGPU is level with or worse than WebGL 2 in the rAF tables (05 (c): 4K x8 pan at 4x, 5.51 against 3.46 ms; submit 0.16–0.31 against 0.06–0.16 ms). Initialization: 120–180 ms against 10 ms. Support: WebGPU 83.2% of reports (Android 72%, Firefox 61%) against WebGL 2 at about 98% (web3dsurvey). CI: Playwright's Chromium cannot create a WebGPU device on Windows (05 Setup). The code's `AUTO_CHAIN` puts WebGPU first. | **Holds** for the order. **Revise** the code (`AUTO_CHAIN`) and add a pre-registered rule for when WebGPU may move first. |
| 2 | Drop WebGL 1 | A small population may have WebGL 1 but not WebGL 2. | web3dsurvey reports WebGL 98.1% and WebGL 2 98.3%: the gap is within survey noise, so it is 0 to about 1.7% at most (**cited**). Every browser with container queries (Safari 16, Chrome 105, Firefox 110) ships WebGL 2. The remaining WebGL 1-only cases are GPU blocklists, which also tend to fail `failIfMajorPerformanceCaveat`. 05 found WebGL 1 indistinguishable from WebGL 2 in speed, about 0.2 KiB larger, and needing a JS row gather for dirty rectangles. | **Holds.** |
| 3 | GPU layer compositing: not now | 05 reports 4K x8 open 580 → 258 ms and frame switch 690 → 100 ms. | Those baselines are the pre-round-1 compositor (536–662 ms of JS). Round-1 JS (compositor.md) for 4K x8 mixed: cold about 109 ms, warm tiles 78 ms, tiles + below 54 ms on desktop; 636 / 476 ms at 4x. Dense noise: 776 / 397 ms on desktop. So on desktop the JS path now beats GPU compositing for mixed content, and only noise-like content or throttled CPUs lose. The memory cost (+253 MiB at 4K x8) lands on phones, the same place the speed gain is. | **Holds**, with reasons rewritten and an exact alternative added (§3). |
| 3b | (implicit) No hybrid display | GPU float composite as an instant preview, replaced by the exact JS composite when ready. | The float port differs from JS on 0.7% of pixels by at most 1 (05 exactness). That is acceptable for a preview lasting a fraction of a second. But it needs every cel resident on the GPU (memory doubles), or a 253 MiB upload per switch (estimated 50–130 ms on phones, 05 Mobile). During the preview, `sampleDisplay` and the eyedropper would disagree with the screen. | **Revise:** a valid design. Specify it now (§3), but build it only behind the trigger in R4. |
| 4 | WebGL context budget 4 | 05 suggested 8–12, 07 suggested 1. | Cap of 16 per page in Chromium and WebKit, shared with the host. The browser evicts the **oldest** context, usually the host's. PixelDoll's world stage never recovers from eviction (07 §4). Android Chrome is reported to cap at 8 (01, **unverified**). With WebGPU as overflow (08), editors beyond the budget still get a GPU. | **Revise to 2** (§4). |
| 5 | Canvas 2D fallback is inexact at fractional zoom | Fix it with snapping or an integer pre-scale. | Snapping the fit to whole pixels would make the view depend on the backend. An integer pre-scale followed by a fractional `drawImage` is still nearest sampling at a fractional scale, so it fixes nothing. Strip drawing with integer device edges is exact by construction, at visible-columns + visible-rows `drawImage` calls (§5). | **Holds** (accept it), with a cheap exact mode for zoom ≥ 1 as a Later card, and a requirement that the bootstrap frame not shift at the swap. |
| 6 | UI: no signals and no Lit yet | Is the evidence sufficient? | 06: `layoutChrome` was 53–71% of event script time; reactive-core speed is under 1% of an event. 09: after Phase 1, the no-op path is gone (3 records) and layouts fell 40–75%. What remains is attribute rewrites, which a write-if-changed helper removes. The gap: Phase 1 numbers are 1x only and from a harness that was not committed. | **Holds.** **Revise** the measurement: rerun B1/Bc/B4/B5 at 4x with the committed harness before deciding against signals. |
| 7a | Memory (not in 08) | 4K x8 is about 330 MiB before any GPU copy. | Cel budget `DEFAULT_MAX_LIVE_BYTES` = 512 MiB (`document.ts:103`). History `maxBytes` = 256 MiB (`history.ts:78`). Neither counts the JS composite (32 MiB at 4K), the below-active cache (33), the 2D composite canvas (32), the onion (32 each), the play cache (64), GPU textures (32+) or the bootstrap 2D backend left alive after a swap. Historically, iOS Safari capped total canvas memory at 224–384 MiB (**cited**, older iOS). | **Revise** (R6). |
| 7b | Backgrounding and iOS tab kills (not in 08) | iOS kills background tabs by memory footprint. | No `visibilitychange`, `pagehide` or `freeze` handling anywhere in `src/` (**verified**). Recovery is host-provided (`RecoveryProvider`, `types.ts:144`). | **Revise** (R7). |
| 7c | Thermal and 120 Hz (not in 08) | A fixed 12 ms slice is wrong on ProMotion. | `RECOMPOSITE_BUDGET_MS = 12` (`frame-source.ts:57`): at 120 Hz (8.3 ms frames) every slice drops a frame. Idle cost is already zero (frames run on invalidation only). | **Revise** (R8). |
| 7d | `powerPreference` (not in 08) | A dual-GPU laptop may wake its discrete GPU for one quad. | 01 §power already recommends `"low-power"`, and Chrome's WebGPU picks the discrete GPU on AC power unless asked otherwise (01, cited). 08 dropped this. | **Revise** (R9). |
| 7e | `desynchronized` and pointer prediction (not in 08) | These lower perceived stroke latency. | `desynchronized` is unsupported on WebGL canvases in Safari and on any canvas in Firefox (**cited**, caniuse and web-features). Chrome needs an opaque canvas promoted to an overlay, and the split stacks a transparent 2D canvas on top, so the two conflict (07 3b). `getPredictedEvents` ships in Chrome, Firefox 89+ and Safari 18.2+ (**cited**, MDN). `getCoalescedEvents` is already used for strokes and host gestures (`input.ts:360, 374`, **verified**). | **Holds** (no `desynchronized`). Add predicted events for the **brush cursor only** as a Later card (R10). |
| 7f | Round-2 head-to-head sets `auto` from data | Desktop headless data cannot set a mobile default. | 05 and 06 both state that CDP throttling models neither GPU, upload bandwidth nor memory. No phone run exists. | **Revise:** mark the mobile half "Needs device:" and pre-register the decision rule (R2). |

## 1. WebGPU first: is there any scenario where it wins?

**What swap-on-ready changes.** With a Canvas 2D first frame, WebGPU's 120–180 ms device and pipeline creation no longer blanks the screen, so its initialization cost mostly stops mattering for time to first frame. It still matters in four ways:

- **It forces a visible swap.** At the default fractional fit, Canvas 2D shows 93–99.7% of opaque pixels exactly, and its grid and edge differ by up to 70 at zoom 5.6 (05 "Whole-frame comparison"). The swap to an exact GPU frame therefore shifts boundary columns and sharpens the grid about 150 ms after the document appears. WebGL 2 is created synchronously in about 10 ms (4.6 ms context, 6.3 ms program; 31 ms at 4x), so the editor can draw its **first** frame on WebGL 2 and never swap. That is a stability and polish argument for WebGL 2 first that 08 does not state.
- **Two backends are alive during the swap,** so the 4K composite exists as a 2D canvas (32 MiB) and a GPU texture (32 MiB) at once, at the moment of peak allocation (opening a document).
- **Device loss costs a full 100+ ms reinitialization** (07 row 2), during which the editor shows Canvas 2D.
- **Input during the first 150 ms** targets the Canvas 2D frame, whose boundary pixels differ from hit testing.

**Per-frame data.** No scenario in 05 shows WebGPU ahead of WebGL 2 once its 3 ms artifact is removed. In the rAF tables, which are the fair comparison: 4K x8 pan at fit and 4x, WebGPU 5.51 ms (0.89) against WebGL 2 3.46 ms (0.56, 6/6). Overlay ticks are a tie, because they are vector-only. CPU submit: WebGPU 0.13–0.31 ms, WebGL 2 0.015–0.16 ms. Full re-upload: WebGPU's `writeTexture` is level with Canvas 2D, and WebGL 2 is 0.63x.

**The 3 ms `onSubmittedWorkDone` artifact.** This is Chromium's completion polling outside rAF, not GPU work. It does not affect users as long as the production frame path never awaits GPU completion. It **does** affect any path that reads pixels back with `mapAsync` (the screen-probe readback planned in round 2, and any future "copy what I see"). Those paths each pay about 3 ms extra on WebGPU. Requirement: no `await` of GPU completion in the frame path, and tests must not use WebGPU readback timings as frame cost.

**Where WebGPU does win:**

- **Many editors on one page.** One shared device and no 16-context cap. 08 already covers this with overflow to WebGPU when the budget is spent.
- **Hosts that already spend most of their WebGL contexts** (three.js scenes, maps). A host can say so with `renderer: "webgpu"`. Recommend documenting that use in `host-controller.md`.
- **Future GPU compositing.** WebGPU compute or render passes. 05 shows the render-pass version (`webgpu-layers`) was slower than WebGL 2's (open 396 against 258 ms), so even this is not a WebGPU-only win today.

**Platform status (late 2026).**

- **iOS and macOS Safari 26:** WebGPU on by default. The canvas flicker 07 cited (WebKit 301627) was confirmed fixed in Safari 26.4 on 26 March 2026. A separate report says WebGPU rendering in one app (Rerun) broke in 26.4 on iOS while 26.3 was fine, and an April 2026 bug reports limits on submitted compute command buffers on iOS (**cited**). 07's trigger (c), "stable on two consecutive Safari releases", is therefore not demonstrably met.
- **WKWebView:** Apple forum reports say WebGPU may be unavailable in WKWebView even when Safari has it (**cited, unverified for iOS 26.x**), which matters for hosts that package Pixiful in an iOS app.
- **Android Chrome:** core WebGPU needs Vulkan 1.1 on Android 12+. Compatibility mode on OpenGL ES 3.1 ships in Chrome 146, but it is **opt-in** for pages, so Pixiful would have to request it. About 23% of Android users lack Vulkan 1.1 (blink-dev intent, undated). web3dsurvey: Android 72.0%, Samsung Internet 74.7%.
- **Firefox:** 61% of reports have an adapter. No WebGPU on Linux or Android by default.

**Power and thermal.** No measurement exists, and none is needed for the order. Both APIs draw one full-screen quad per changed frame, and idle cost is zero for both. The real power levers are `powerPreference` (R9) and not redrawing when nothing changes, which the request-on-invalidate loop already does.

**Verdict:** WebGL 2 first. WebGPU moves first in `auto` only under the pre-registered rule in R2.

## 2. WebGL 1

Confirmed dropped. The only population it would serve is devices with WebGL but not WebGL 2, about 0–1.7% by web3dsurvey's own inconsistent totals. Canvas 2D serves them correctly. It is slower but within budget at the stroke and overlay sizes those devices can open (05 small-document tables). Supporting WebGL 1 means a third shader dialect, a third test lane and the JS row gather for dirty rectangles. That buys nothing measurable.

## 3. GPU layer compositing

**Re-baselined numbers** (desktop 1x; 4x throttle in parentheses):

| 4K x8 | Old JS (05) | Round-1 JS (compositor.md) | GPU compositing (05) |
| --- | ---: | ---: | ---: |
| Open, mixed | 536 ms composite / 580 ms total (2,408) | about 109 cold (848–1,089 cold, 636 tiles) | 258 (276) |
| Frame switch, mixed | 662 (about 2,300) | 78 tiles, 54 tiles + below (636 / 476) | 97–107 (estimated 3–5x slower on phone upload bandwidth) |
| Frame switch, dense noise | — | 776 / 397 | about 100 |
| Extra memory | — | +33 MiB below-active cache | +253 MiB of GPU cels |

(05's documents and compositor.md's "mixed" are similar but not identical. Compare orders of magnitude, not ratios.)

**Reading:**

- On desktop, mixed content: round-1 JS is now **as fast or faster** than GPU compositing, and exact.
- On a throttled CPU: GPU compositing still wins 2–3x.
- On dense translucent content: GPU compositing still wins 4–8x everywhere.

Time slicing already keeps input responsive. What remains is latency to the new picture: about 0.6–0.9 s of wall time on a 4x CPU for a 4K x8 switch, because only 12 ms of each 16.7 ms frame is spent compositing.

**The memory gate inverts the benefit.** GPU compositing helps most on the largest documents, and those are the documents a memory gate would exclude on phones. A gate such as "GPU cels ≤ 25% of a device budget" would enable it for HD x8 (63 MiB), where JS is already 28–42 ms on desktop and 109–177 ms at 4x. It would disable it for 4K x8 on phones, the only case where it matters. So a gate yields a modest benefit (HD on mid-range phones) and no rescue for 4K on phones.

**Exact-display preview design** (specify now, build behind R4):

1. On a frame switch or open, if the cels are already resident on the GPU (desktop under a GPU memory budget, or HD-class documents), draw the float-shader composite (within 1 of JS on 0.7% of pixels) at once.
2. Run the exact time-sliced JS composite as today. When it completes, upload it and show it. The swap changes at most 0.7% of pixels by 1.
3. While the preview is shown, `sampleDisplay`, the eyedropper and exports must not read the preview. The eyedropper computes the single pixel exactly in JS (one fold of N layers, microseconds). Exports already use `doc.composite`.
4. The GPU cels are a cache. Evict them under memory pressure, on `visibilitychange` to hidden, and on context loss, and never count them as a source of truth.

**An exact alternative that needs no GPU memory.** Prefetch the composites of the previous and next frames while idle, using `requestIdleCallback`, or `setTimeout` slices in Safari, which has no `requestIdleCallback`. Store them in the existing play cache (`PLAY_CACHE_BYTES` = 64 MiB, two 4K frames). A frame step then shows a ready, exact composite at once. This costs 32 MiB per frame at 4K against GPU compositing's 253 MiB, keeps exported and displayed bytes identical, and works on every backend.

Two more exact levers:

- **WASM SIMD (`f64x2`)** reproduces the same IEEE operations in the same order. That is ADR-0003 option (e), and it needs `'wasm-unsafe-eval'` in the host's CSP (07 §7).
- **Worker bands.** Without `SharedArrayBuffer`, which needs cross-origin isolation that an embed cannot impose, cels must be copied to the workers, so this is not attractive.

**Verdict:** "not now" holds. Replace 08's rationale with the re-baselined table, and do idle prefetch first (R5).

## 4. Context budget: 2

- **Against 1:** a host that shows two editors (compare, or a reference beside an edit) would show one exact GPU editor and one inexact Canvas 2D editor whose boundary pixels differ. With WebGPU overflow in place, the second editor would instead pay 120–180 ms and a swap on Chromium and Safari. One is also unnecessarily conservative: Pixiful's own contexts are the newest, so with a budget of 2 Pixiful causes host eviction only if the host already holds 15 contexts (Chromium, WebKit), or 7 under the reported Android cap of 8 (unverified).
- **Against 4 and 8–12:** each extra slot is taken directly from the host. 05's suggestion of 8–12 ignored PixelDoll's non-recovering stage.
- **What makes 2 safe:**
  - Count only **visible** editors: release on `disconnectedCallback`, on `visibilitychange` to hidden, and when an `IntersectionObserver` reports the stage off screen for more than a few seconds.
  - Expose a host-settable budget (`gpuContexts`, 0 to disable).
  - Back off: when a Pixiful context is lost with no `contextrestored` within a visible second (an eviction signal), lower the page budget to the live count and do not re-acquire for the session (07 R7).

**Pick: 2.**

## 5. Canvas 2D exactness

The fallback is reached by about 2% of users (no WebGL 2, software renderer, or texture size), after context loss, and, if 08's swap-on-ready is kept for WebGL 2, on the first frame. Options:

- **Snap the fit to exact values.** No. The view would then depend on the backend, which breaks the backend-neutral view model, view save and restore, and tests. `fitMode: "whole-pixels"` already exists for users who want it.
- **Integer pre-scale.** No. Drawing at `ceil(z)` and then scaling by `z / ceil(z)` is still nearest sampling at a fractional scale, so it has the same tie-breaking problem.
- **Strip drawing (exact by construction).** For each visible document column, draw a 1-texel-wide source strip into an intermediate canvas with integer device edges from the hit-test formula. Then do the same for each row. Calls = visible columns + visible rows: about 130 at fit for a 64² sprite, about 500 at zoom 5.6 on a 1440-wide stage. Cost is an estimated 0.5–1.5 ms per full art draw (**unverified**), plus one screen-size canvas (5 MiB at 1440 × 900, 11 MiB at DPR 3). At zoom < 1 the count becomes device columns + rows (about 2,300 to 3,700) and costs too much per pan frame. Below 1x a device pixel shows one of several document pixels anyway, and no tool targets single pixels at that zoom, so leave it.

**Verdict:** accept the inexact fallback now. Add a Later card for strip drawing at fractional zoom ≥ 1 on the Canvas 2D backend, gated on a benchmark that shows pan at fit stays within 1 ms of today. In any case, create WebGL 2 synchronously, so the common path never shows a Canvas 2D bootstrap frame (R1).

## 6. UI

The evidence is sufficient for "no Lit, no framework". Lit adds a second rendering model and about 3 KiB, plus a Trusted Types policy requirement (07 5b), to fix a cost that layout gating and write-if-changed already address. It is **not yet** sufficient to rule out signals for good, because:

- the Phase 1 numbers in 09 are 1x only, from a harness that is not committed;
- per-event script at 4x was 27–35 ms in 06 (phone-class), and nobody has measured that after Phase 1.

Keep 08 D3 as written. Commit the Phase 1 harness, rerun B1, Bc, B4 and B5 at 1x and 4x after option C, and apply 09's thresholds to both.

## 7. Mobile stability: what 08 misses

- **Memory accounting.** Make one page-level memory ledger that counts derived buffers next to cels: the composite, the below-active cache, the 2D composite canvas, the onion, the play cache, kept frames, GPU textures, and the bootstrap backend until it is destroyed. Give it a device-aware default:
  - `navigator.deviceMemory` exists only in Chromium. On iOS, or with a coarse pointer and no `deviceMemory`, use a lower default.
  - Proposal: cels 384 MiB and history 128 MiB on phones. **Needs device:** confirm on an iPhone with 4–6 GB.

  Derived caches are dropped first under pressure. A 4K x8 document on the WebGL 2 path holds about 360 MiB of steady-state buffers before history.
- **Destroy the bootstrap Canvas 2D backend after a GPU swap.** Its composite canvas (32 MiB at 4K) and base canvas (5–11 MiB) are otherwise dead weight.
- **Lifecycle.**
  - On `visibilitychange` to hidden: release the GPU context (`WEBGL_lose_context`), drop the play cache, onion canvases and below-active cache, and pause time-sliced work.
  - On `pagehide` and `freeze`: emit a host event so a `RecoveryProvider` can persist the work. iOS kills background tabs by footprint, and a smaller footprint survives longer.
  - On return: rebuild from the JS composite, as context restore already does.
- **Loss during a stroke.** Defer demotion to `pointerup` (07 §4), and allocate the replacement 2D canvases lazily. A loss caused by memory pressure followed by an immediate 32 MiB allocation is a common way to get the tab killed.
- **Frame-rate-aware slicing.** Measure the rAF interval and spend about half of it, for example 4 ms at 120 Hz and 8 ms at 60 Hz, instead of a fixed 12 ms. Keep the "finish in one frame after it already ran once" rule.
- **`powerPreference: "low-power"`** for `getContext("webgl2")` and `requestAdapter`. It is free, it avoids waking a discrete GPU on dual-GPU laptops, and the work is one quad.
- **Low latency.** Skip `desynchronized`: it is unsupported on WebGL in Safari and Firefox, and it conflicts with the split canvas. Strokes are already coalesced (`input.ts:374`). A later, cheap win is drawing the **brush cursor** at the predicted position from `getPredictedEvents()` (Chrome, Firefox 89+, Safari 18.2+). Never paint predicted **pixels** in pixel art, because a wrong prediction would show pixels that never get committed.
- **Texture limits.** Check `MAX_TEXTURE_SIZE ≥ max(doc.width, doc.height)` before choosing WebGL 2 (08 has this). Also check the onion and kept-frame textures against the GPU-memory ledger.

## Required changes

- **R1. Fix `AUTO_CHAIN` in `src/ui/render/backend.ts`** to `["webgl2", "webgpu", "canvas2d"]`. Make the "webgpu only when the WebGL budget is spent" rule explicit in `chooseBackend` (a budget input, not array order). Create WebGL 2 synchronously at mount, so the first frame is the final backend. Keep swap-on-ready only for WebGPU.
- **R2. Pre-register the round-2 `auto` rule.** WebGPU moves ahead of WebGL 2 only if **all** of the following hold:
  - it beats WebGL 2 by at least 20% in the rAF frame cost or submit time on at least two real devices (one iPhone, one mid-range Android) with no regression elsewhere;
  - CI can run it, with a branded Chrome or Edge, or a GPU runner;
  - the last two Safari releases have no open WebGPU rendering regression.

  Mark the device half of round-2 item 4 "Needs device:".
- **R3. Keep WebGL 1 dropped.** Cite web3dsurvey's WebGL against WebGL 2 shares in 08.
- **R4. Rewrite D1's GPU-compositing rationale** with the re-baselined table in §3. Revisit when: dense translucent 4K documents are a primary use case, **or** a phone measurement shows the exact JS frame switch above 500 ms for HD x8 after R5. When revisited, build the preview design in §3, not GPU compositing as the source of truth.
- **R5. Add idle prefetch of neighboring frame composites** into the play cache (exact, no GPU memory) as the next large-document step.
- **R6. Add a memory ledger** that covers derived buffers and GPU textures, with device-aware defaults (Needs device to confirm). Destroy the bootstrap Canvas 2D backend after a swap.
- **R7. Add lifecycle handling:** shed caches and GPU contexts on hidden, offer a host persistence hook on `pagehide` and `freeze`, defer demotion to `pointerup`, and allocate the fallback lazily.
- **R8. Make the recomposite slice frame-rate aware** (about half of the measured rAF interval) instead of a fixed 12 ms.
- **R9. Request `powerPreference: "low-power"`** on WebGL 2 and WebGPU, and `failIfMajorPerformanceCaveat` on WebGL 2 (01 had both; 08 lost the first).
- **R10. Set the context budget to 2.** Count visible editors only, make it host-settable, back off on eviction, and document `renderer: "webgpu"` for hosts that use many WebGL contexts.
- **R11. Put no GPU-completion awaits in the frame path.** Readback-based test probes must not be read as frame cost on WebGPU (about 3 ms polling artifact).
- **R12. Later cards (tracking only):** Canvas 2D strip drawing for exact fractional zoom ≥ 1 (§5); a predicted brush cursor via `getPredictedEvents`; rerunning the UI thresholds at 4x with a committed harness (§6).

## Sources

- [web3dsurvey: WebGL 2](https://web3dsurvey.com/webgl2), [WebGL](https://web3dsurvey.com/webgl) and [WebGPU](https://web3dsurvey.com/webgpu) support shares, fetched 6 December 2026 (WebGPU 83.24% overall: Windows 88.2, macOS 90.4, Android 72.0, iOS 88.7; Firefox 61.1, Safari 83.5, Samsung 74.7).
- [WebKit bug 301627](https://bugs.webkit.org/show_bug.cgi?id=301627): iOS 26 WebGPU canvas flicker, confirmed fixed in Safari 26.4 (comment of 26 March 2026); duplicate of [302711](https://bugs.webkit.org/show_bug.cgi?id=302711). Other iOS WebGPU reports from 2026 surfaced in the same search ([315186](https://bugs.webkit.org/show_bug.cgi?id=315186), [311598](https://bugs.webkit.org/show_bug.cgi?id=311598)); not individually read.
- [Apple forums: WebGPU in WKWebView](https://developer.apple.com/forums/thread/770862).
- [Chrome: New in WebGPU 146](https://developer.chrome.com/blog/new-in-webgpu-146) and [Intent to Ship: WebGPU compatibility mode](https://groups.google.com/a/chromium.org/g/blink-dev/c/N3RlLGCOTJ4) (opt-in, OpenGL ES 3.1, Android 146; 23% of Android without Vulkan 1.1).
- [caniuse: desynchronized 2D canvas](https://caniuse.com/wf-canvas-2d-desynchronized), [desynchronized WebGL 2](https://caniuse.com/wf-webgl2-desynchronized); [MDN: getPredictedEvents](https://developer.mozilla.org/en-US/docs/Web/API/PointerEvent/getPredictedEvents).
- [pqina: total canvas memory limit on iOS Safari](https://www.pqina.nl/blog/total-canvas-memory-use-exceeds-the-maximum-limit/) and [WebKit bug 195325](https://bugs.webkit.org/show_bug.cgi?id=195325) (224–384 MiB caps on older iOS; current value unverified).
- Code at `7d9fd83`: `src/ui/render/backend.ts` (`AUTO_CHAIN`), `src/ui/render/frame-source.ts:45, 57` (`PLAY_CACHE_BYTES`, `RECOMPOSITE_BUDGET_MS`), `src/ui/render/input.ts:360, 374` (coalesced events), `src/core/document.ts:103`, `src/core/history.ts:78`, `src/types.ts:144`.

# Iteration 3 — QA and devices (Claude)

Date: 2026-11-22. Build: `dist-app/` and `dist/` (built 11:24–11:27, after the last `src/ui` change), served by `node test/e2e/serve.mjs 4404`.
Method: `/impeccable audit src/ui/workspace.ts` and `/impeccable adapt src/ui/workspace.ts` in analysis mode (no source edits), plus throwaway Playwright scripts in `research-cache/qa/`:

| Script | Covers |
|---|---|
| `matrix.mjs [engine] [filter]` | 44 profiles (phones portrait and landscape, foldables, iPad mini/Air/Pro both orientations plus Split View and Slide Over, laptops, 1080p/1440p/4K at 1×/1.5×/2×, 21:9, 32:9, portrait monitors, short and wide windows, browser zoom 200% and 400%, touch laptop). Each profile runs a real workflow (draw → pick colour → add layer → Animate and add frame → Export and download) and measures 6 states (base, colours, layers, animate, 2 frames, export dialog). |
| `embed.mjs` | `<pixel-editor>` from `/lib/` in host boxes of 480×400, 320×320 (mouse and touch), 600×300, 300×800, 800×200, 640×480 and 1000×260. Also resizes the host at runtime and checks `theme="auto"` under a light scheme. |
| `inputs.mjs` | Tab order and focus rings, shortcuts, accessibility tree, forced colours (dark and light), `prefers-contrast: more`, reduced motion, CDP touch (pinch, two-finger pan, stroke), CDP pen (hover, stroke, barrel button), ctrl+wheel and mouse wheel, rotating portrait to landscape mid-session, a runtime DPR change, and text-only 200%. |
| `dpr.mjs`, `thumb.mjs` | Follow-ups: DPR 1→2, and layer and frame thumbnail contents. |

Raw output is in `research-cache/qa/out/` (`matrix-chromium.json` and `.log`, `embed-chromium.json`, `inputs.json`, about 300 screenshots). I copied 32 curated screenshots to `shots/qa/` and looked at each one.

Engines: the full matrix ran on Chromium. A subset (iPhone 16, iPad Air landscape, laptop 1280×720) also ran on Playwright WebKit and Firefox, and every finding reproduced the same way, within 1 px.

**Honest limits:** touch and pen came from CDP synthesis in Chromium, not hardware. iOS Safari and its safe areas, iPadOS pointer behaviour and the real browser-zoom chrome were not exercised. Browser zoom was modelled as viewport ÷ zoom at DPR × zoom. No NVDA or VoiceOver session was run; screen-reader semantics come from the accessibility tree.

## What works (keep it)

- **The core workflow passes on all 44 profiles in Chromium.** Drawing hits the canvas, the colour changes, layer and frame counts go up, and Export downloads. The only exceptions are #4 (New frame hidden under the zoom capsule on iPhone SE landscape and foldable-open portrait) and the 400% zoom case (colour well hidden, #3).
- **No page overflow on any profile.** Every floating group stays inside the box at every standalone size (container-sized embeds are the exception, #1).
- **Pinch and pan are clean.** A two-finger pinch cancels the first finger's stroke without leaving a stray pixel or an undo step. Two-finger pan, a one-finger stroke, a pen stroke with hover coordinates, the pen barrel button (paints the secondary colour), trackpad ctrl+wheel pinch, trackpad pan and mouse-wheel zoom all behave.
- **Reduced motion and increased contrast work.** Reduced motion sets every animation to `0s`. `prefers-contrast: more` makes surfaces opaque with stronger borders.
- **Keyboard basics are sound.** The colour popover takes focus on open and returns it to the well on Escape. Tool shortcuts B, E, G, I, U, M and V work, and `?` opens the shortcuts sheet. Focus rings are 2 px accent outlines on every control.
- **The accessibility tree is tidy.** There are named toolbars, a `switch` with checked state and pressed tool buttons.

## Audit health score (Impeccable audit)

| # | Dimension | Score | Key finding |
|---|---|---|---|
| 1 | Accessibility | 2 | Forced-colours mode erases every colour control and every selected state (#5); several touch targets are under 44 px and some under 24 px (#11) |
| 2 | Performance | 3 | Not the focus here; no jank seen; the canvas backing store kept the old DPR in emulation (#17) |
| 3 | Theming | 2 | `theme="auto"` in light mode keeps dark-only tokens (#7) |
| 4 | Responsive | 2 | Rail, dock and options clip behind hidden scrollbars; timeline collides with zoom; embeds grow past the host; tiny artwork fits (#1–#4, #8) |
| 5 | Implementation integrity | 3 | Detector: only advisory radius and colour drift (hue-gradient stops, which are false positives); layer and frame thumbnails go blank after `open()` (#6) |
| **Total** | | **12/20** | **Acceptable: significant work needed on the device edges** |

The common root of #2, #3, #4, #8 and #19 is that **the chrome is laid out with fixed CSS reserves (`220px`, `--pe-ctl * 2 + …`), and `scrollbar-width: none` hides whatever does not fit**. `layoutChrome()` already measures lead against trail. Extending that measured approach to the rail, dock, timeline, zoom and fit insets fixes most of the list.

---

## Ranked findings

### 1. MUST: the embedded editor grows past its host box (`:host` min-size 320×320)

- **Repro:** run `embed.mjs`. Host `#box` is 600×300 / 1000×260 / 800×200 / 300×800, with `pixel-editor { height: 100% }`.
- **Evidence:**
  - The element measures 600×**320**, 1000×**320**, 800×**320** and **320**×800 respectively.
  - In a 1000×260 box the zoom capsule renders 60 px below the host's dashed outline, over the host's own content (`shots/qa/20-embed-1000x260-overflows-host.png`).
  - In 600×300 the tool dock hangs below the box (`21-…`).
  - In 300×800 the editor is 20 px wider than its column (`25-…`).
  - PRODUCT.md calls the editor "a guest in someone else's app", so it must never paint outside the box it is given.
- **Fix** (`src/ui/styles.ts` `:host`):
  - Remove `min-width: 320px; min-height: 320px`, or use `min-width: 0; min-height: 0`.
  - Document 320×320 as the smallest *supported* box in the embed docs, and below it let the container queries degrade (#2, #3).
  - Add a devices test that sets a host smaller than 320 and asserts `host.getBoundingClientRect()` equals the box.

### 2. MUST: the tool rail hides tools behind an invisible scrollbar on every short viewport

- **Repro:** iPhone 16 landscape 852×393 @3 touch, iPhone SE landscape 667×375, Galaxy landscape 780×360, iPhone 16 Pro Max landscape 956×440, window 1920×400, window 1600×500, embed 1000×260. Load the app and look at the left rail.
- **Evidence** (rail `scrollHeight − clientHeight`):

  | Profile | Hidden |
  |---|---|
  | 852×393 | 183 px |
  | 667×375 | 201 px |
  | 780×360 | 216 px |
  | 956×440 | 136 px |
  | 1920×400 | 120 px |
  | 1600×500 | 20 px |
  | Embeds ≤ 320 tall | 200 px |

  - On iPhone SE landscape only Pencil, Eraser, Fill and Eyedropper show. Shapes, Select, Move **and the colour well** are unreachable unless the user guesses to scroll a capsule with no scroll cue (`06-iphone-se-landscape-rail-clipped.png`, `08-rotate-portrait-to-landscape-layers.png`).
  - After scrolling, Pencil disappears instead (`07-…`, `14-…`).
  - Cause: `.rail { max-height: calc(100% - 2*(ctl+12px) - 4*gap); overflow-y: auto; scrollbar-width: none }`.
- **Fix:**
  - Treat a short box like a narrow one. Add `@container pe (max-height: 560px) { /* same rules as the max-width: 640px dock block */ }`, so tools become the horizontal bottom dock. 9 × 44 = 396 px fits every landscape phone width (≥ 667), and the zoom capsule moves to the top right.
  - Where a scroller must remain, add an edge fade (`mask-image: linear-gradient(...)`) and `scroll-snap-type: y mandatory` so the overflow is visible.
  - Never hide the colour well. Pin it outside the scroller: `.rail .well { position: sticky; bottom: 0 }`, or move it out of the `nav`.

### 3. MUST: the compact dock and the tool-options bar clip their last control at ≤ 375 px wide

- **Repro:** 360×640 @3 touch (Android small), 344×882 (Galaxy Fold cover), 375×667 (iPhone SE), 393×852 (iPhone 16), embed 320×320, browser zoom 400% on 1280×1024.
- **Evidence:**
  - The options bar overflows by 14–63 px. On the iPhone 16 the Pixel-perfect switch is cut off at the capsule edge; at 360 only a green sliver shows (`04-…`, `01-…`, `02-…`).
  - The dock overflows by 14 px (360), 30 px (344) and 38 px (320). The colour well is half visible at 360 and fully off-screen at 320 and at zoom 400% (`22-embed-320x320-well-clipped.png`).
  - In the zoom-400 profile, clicking the well timed out.
- **Fix** (`styles.ts`, `@container pe (max-width: 640px)`):
  - Dock: `.rail { overflow: visible } .rail button { flex: 1 1 0; width: auto; min-width: 36px; max-width: 44px }`. At 320 px that gives (320 − 24 − 12)/8 = 35.5, so also drop the Move tool into a long-press on Select or the Document menu below 340 px.
  - Options bar: at `max-width: 440px` hide `.bar.ctx .tool-name` and the `.sep`s, because the dock already marks the tool. Also collapse "Pixel-perfect" to an icon switch with `aria-label` only.
  - Add a measured guard in `layoutChrome()`: if `ctx.scrollWidth > ctx.clientWidth`, add `.ctx-compact`.

### 4. MUST: the open timeline slides under the zoom capsule (frames, New frame, Delete and Duration covered)

- **Repro:** iPad Air 820×1180 @2 touch, iPad mini both orientations, iPad Pro 13 portrait, foldables, 960×540 @2 (1080p at 200%), every landscape phone. Open Animate and add a frame.
- **Evidence:**
  - iPad Air: the timeline spans x 122–698 and the zoom capsule x 526–808 at the same y, so 172 px overlap. Delete frame and the duration field sit under the zoom capsule (`10-ipad-air-timeline-under-zoom.png`).
  - On iPhone SE landscape, New frame cannot be tapped: Playwright `tap` timed out after 3 s, so a workflow step failed (`07-…`).
  - Cause: `.timeline { max-width: calc(100% - 2*gap - 220px) }` is centred, so it needs a reserve on both sides. The touch zoom capsule is 282 px wide, not 220.
- **Fix:**
  - Lay the timeline out against measured neighbours instead of centring it: `.timeline { left: calc(var(--pe-gap) * 2 + var(--pe-rail-w)); right: calc(var(--pe-gap) * 2 + var(--pe-zoom-w)); transform: none; max-width: none }`.
  - Set `--pe-rail-w` and `--pe-zoom-w` from `getBoundingClientRect()` in `layoutChrome()`, which is already observed.
  - Alternative: while frames are open, lift the zoom capsule above the timeline: `.app.frames-open .zoombar { bottom: calc(var(--pe-gap) * 2 + 76px) }`.
  - Extend `devices.spec.ts` to measure the animate state.

### 5. MUST: forced colours (Windows High Contrast / Contrast themes) erases every colour control and every selected state

- **Repro:** `page.emulateMedia({ forcedColors: "active", colorScheme: "dark" | "light" })`. Open Layers and the colour popover.
- **Evidence:**
  - Palette swatches, the colour well, Primary and Secondary targets, the saturation/brightness area, the hue and alpha bars and layer thumbnails all render as empty black. Only the three knob rings and the hex text remain (`27-forced-colors-dark.png`, `28-forced-colors-light.png`).
  - The selected tool's computed background is `rgb(0,0,0)`, identical to the other tools on the black surface, so the active tool cannot be told apart.
  - The selected layer is the same. The selected swatch ring (a box-shadow) is removed. The switch track (`::before` background) disappears, so on and off look the same.
  - This fails WCAG 2.2 1.4.11 / 1.3.1 for users of Contrast themes, and it breaks the core task: you cannot see or pick a colour.
- **Fix** (append to `styles.ts`):
  ```css
  @media (forced-colors: active) {
    .swatch, .well .a, .well .b, .colors .target, .sv, .hue, .alpha, .thumb, .frame canvas, .timeline .preview, .preview-chip, .checks { forced-color-adjust: none; }
    .swatch, .colors .target, .well .a, .well .b { border: 1px solid CanvasText; }
    .rail button[aria-pressed="true"], .seg button[aria-checked="true"], .layer.selected, .frame.frame-current { background: Highlight; color: HighlightText; forced-color-adjust: none; }
    .swatch[aria-selected="true"], .colors .target[aria-checked="true"] { outline: 3px solid Highlight; outline-offset: 2px; }
    .switch::before { border: 1px solid ButtonText; }
    .switch[aria-checked="true"]::before { background: Highlight; forced-color-adjust: none; }
    .switch::after { background: ButtonText; forced-color-adjust: none; }
    button.primary { border: 1px solid ButtonText; }
  }
  ```
  - Keep the canvas artwork itself unadjusted (a canvas is already exempt).
  - MDN recommends `forced-color-adjust: none` only where author colour is essential, which is exactly the swatch case.

### 6. MUST: layer and frame thumbnails stay blank after `open()` until a stroke happens

- **Repro:** `thumb.mjs`. Call `el.open(ImageData)` with a 32×32 sprite, open Layers (and Animate), wait 2 s, and count opaque pixels in `.layer .thumb`, `.frame canvas` and `.timeline .preview`.
- **Evidence:**
  - After `open()`: **0** opaque pixels in all three, at both 600 ms and 2 s.
  - After a fresh document plus one stroke: 21 / 21 / 222.
  - Visible in `05-iphone16-layers-blank-thumb.png` (the "Image" layer thumb is plain checkerboard over a full sprite), `08-…`, `13-browser-zoom-200-animate.png` (frame 1 tile empty) and `14-…`.
  - Opening a file, restoring autosave or calling the embed API therefore shows empty layers, so a user may believe the import failed.
- **Fix** (`src/ui/workspace.ts`):
  - Merge the two `ed.events.on("document")` subscribers (lines 315 and 321) into one that sets `staleThumbs.all = true` and clears `previewCache` **before** `queueRender()`.
  - In `toggleDrawer()` / `toggleFrames()`, repaint stale thumbs when a panel opens, because thumbs marked while the panel was hidden are currently never painted.
  - Add a unit or e2e assertion that the thumbs are non-empty after `open()`.

### 7. MUST: `theme="auto"` in a light OS scheme keeps dark-theme tokens

- **Repro:** `embed.mjs` runtime section. Set `theme="auto"` and `emulateMedia({ colorScheme: "light" })`.
- **Evidence:**
  - Computed values in auto-light:

    | Token | Value | Light value it should have |
    |---|---|---|
    | `--pe-swatch-ring` | `inset 0 0 0 1px rgba(235,235,245,.42)` (a light ring on white, so white swatches vanish) | `rgba(60,60,67,.36)` |
    | `--pe-artboard-shadow-color` | `rgba(0,0,0,.5)` | `rgba(30,30,70,.16)` |
    | `--pe-accent-fill-hover` | `#0a6fe0` | `#0055b3` |

  - The `.seg` selected-segment rule exists only for `[theme="light"]`.
  - The artboard casts a heavy black halo on the light matte (`26-theme-auto-light.png`).
- **Fix:**
  - Define the light tokens once in TS (`const LIGHT = "--pe-matte:#ececf0; …"`) and interpolate them into both `:host([theme="light"]) { ${LIGHT} }` and `@media (prefers-color-scheme: light) { :host([theme="auto"]) { ${LIGHT} } :host([theme="auto"]) .seg button[aria-checked="true"] {…} }`, so the two can never drift.
  - Add a test that compares `getComputedStyle` of every `--pe-*` token between light and auto+light.

### 8. MUST: the fit wastes the screen in landscape and short boxes; rotating mid-session collapses the artwork to 100%

- **Repro A (rotation):** iPhone 16 393×852 @3 touch. Open Layers, then `setViewportSize(852×393)`.
- **Repro B (static):** run the matrix and compare `art.w`.
- **Evidence:**
  - **Rotation:** the 32 px sprite goes from 341 CSS px to **32 px (100%)**, a tiny thumbnail floating in empty matte, with the rail clipped (`08-rotate-portrait-to-landscape-layers.png`). Rotating back restores 341.
  - **Static fits:**

    | Profile | Base | Layers open | Animate open |
    |---|---|---|---|
    | iPhone SE landscape | **96 px** of a 375 px-tall screen | | |
    | Galaxy landscape | 107 px | | 85 px |
    | 956×440 | 256 px | **85 px** | |
    | iPad Air landscape | 640 | 384 | |
    | 1920×400 | 192 | **64** | |
    | 1280×720 at 200% browser zoom | | | **32 px** |
    | 3440×1440 ultrawide | 1280 | 1024 (with ~2000 px free beside it) | |

    Screenshots: `06-…`, `13-…`, `14-…`, `15-…`.
  - The fit treats every float, including a right-hand panel and a bottom-right zoom pill, as if it shrank all four sides.
- **Fix** (`src/ui/viewport.ts` refit plus the inset collection in `workspace.ts`):
  1. Collect insets per side only from floats that actually sit in that side's band: the panel counts as a right inset only, and the zoom capsule counts only if it intersects the candidate art rect.
  2. Pick the larger of "fit between top and bottom bars" and "fit between rail and panel".
  3. Snap the fit to the largest integer zoom of the best rectangle.
  4. With #2 (dock at short heights) and a single top row in short boxes (stop adding `ctx-below` when the height is under 560), a 667×375 phone should fit at least 192 px.

### 9. MUST: no safe-area handling, though the app opts into `viewport-fit=cover`

- **Repro:** code inspection. `dist-app/index.html` sets `viewport-fit=cover`, and `grep safe-area src/ui` finds nothing.
- **Evidence:**
  - On an iPhone in landscape the rail sits at `left: 12px`, under the sensor housing and Dynamic Island inset (about 59–62 pt in landscape on current Pro models). The bottom dock and zoom sit under the home indicator (about 21 pt).
  - WebKit's guidance is to pad with `max(minimum, env(safe-area-inset-*))`.
  - Not verifiable in Chromium emulation; needs a device or the iOS Simulator.
- **Fix** (`styles.ts`):
  - Add `:host { --pe-sl: max(var(--pe-gap), env(safe-area-inset-left)); --pe-sr: max(var(--pe-gap), env(safe-area-inset-right)); --pe-st: max(var(--pe-gap), env(safe-area-inset-top)); --pe-sb: max(var(--pe-gap), env(safe-area-inset-bottom)); }`.
  - Use them for `.bar.lead`/`.rail` left, `.bar.trail`/`.zoombar`/`.panel` right, the `.bar` top, and the dock, zoom and timeline bottom.
  - `env()` resolves inside shadow roots, and in an embed that is not edge-to-edge it is 0, so embeds are unaffected.

### 10. MUST: touch targets under 44 px on coarse pointers (and under the WCAG 2.5.8 24 px floor in places)

- **Repro:** any touch profile. Open the colour popover, then Animate, then Export.
- **Evidence:**

  | Control | Size (px) |
  |---|---|
  | Primary / Secondary colour targets | 30×30 |
  | Palette actions | 32×**24** |
  | Section-title buttons | 24 tall |
  | Frame-duration input | 64×**28** |
  | Layer opacity slider | 22 tall |
  | Export scale slider | 22 tall |
  | Hue and Opacity bars | **16** tall (also on fine pointers) |
  | Compact dock buttons | 42×42 |

  - `devices.spec.ts` misses these because it only measures `.float button` in the base state, and it relaxes touch targets to 40.
- **Fix** (`styles.ts`, `@media (pointer: coarse)`):
  - `.colors .target { width: 44px; height: 44px }`
  - `.colors .section-title button { height: 44px; min-width: 44px }`
  - `.timeline .ms input, input[type=range] { height: 44px }`
  - `.hue, .alpha { height: 28px }`, with an invisible 44 px hit area via `::before { inset: -8px 0 }`
  - Dock `min(var(--pe-tool), 44px)`
  - For fine pointers: `.hue, .alpha { height: 20px }` plus 4 px vertical spacing, so 2.5.8's spacing exception is met.
  - Raise the spec's touch minimum to 44 and walk all states.

### 11. MUST: the Export dialog overflows horizontally at ≤ 375 px

- **Repro:** 360×640 touch. Open Document → Export….
- **Evidence:** the dialog scrolls sideways (by 18 px at 360, 34 at 344 and 58 at 320). The File name field runs past the dialog's right edge, and "8× · 256×256px" wraps under the slider (`03-phone-360x640-export-dialog-overflow.png`).
- **Fix:**
  - `dialog { min-width: 0 }`
  - `dialog .row { flex-wrap: wrap }`
  - `dialog .row > :not(span:first-child) { flex: 1 1 160px; min-width: 0 }`
  - `@container pe (max-width: 400px) { dialog .row { display: grid; gap: 6px } }` (label above field)

### 12. NICE: the colour popover touches or crosses the editor edge with no margin

- **Repro:** laptop 1280×720 or iPad Air landscape. Click the colour well.
- **Evidence:** the popover's bottom edge lands at y = 722 of 720 and 824 of 820, so the hex field's border is cut flush (`12-laptop-1280x720-colours-touches-edge.png`, `11-…`).
- **Fix:**
  - When anchoring, clamp `top = min(top, app.h − gap − pop.h)`.
  - Raise the compact-colours container query from `max-height: 520px` to `760px`, so the spectrum shrinks to 96 px before the popover reaches the edge.

### 13. NICE: Layers sheet covers the zoom capsule on compact layouts

- **Repro:** any width under 640 (all portrait phones, Split View 507, narrow 500×1000). Open Layers.
- **Evidence:** the panel (z-index 4) overlaps the top-right zoom capsule, which is then partly hidden and partly tappable.
- **Fix:** `.app.drawer-open .zoombar { visibility: hidden }`, or start the panel below the zoom capsule (`top: calc(gap * 3 + (ctl + 12px) * 2)`).

### 14. NICE: ghost hover cursor stays after a touch lift

- **Repro:** iPad 820×1180 touch. Draw a one-finger stroke and lift.
- **Evidence:** the outline-square cursor stays at the last pixel, and the coordinates still read "10, 30" (`30-touch-ghost-hover-after-lift.png`). There is no hover on touch, so this is a stale artefact.
- **Fix** (`viewport.ts` `end()`): `if (e.pointerType !== "mouse") this.editor.setHover(null);`. Also clear the hover on `pointerleave` for pen.

### 15. NICE: pen eraser end and the hybrid-input target size

- **Pen eraser:**
  - **Evidence:** `viewport.ts:642` has `if (e.button !== 0 && e.button !== 2) return;`. A Wacom or Surface pen eraser end (`button === 5`, `buttons & 32`) is ignored, so flipping the pen does nothing.
  - **Fix:** treat `e.pointerType === "pen" && (e.button === 5 || e.buttons & 32)` as a temporary Eraser stroke.
- **Hybrid devices:**
  - Sizes switch only on `@media (pointer: coarse)`. A Windows touch laptop or Surface reports a fine *primary* pointer, so touch users get 32 px controls.
  - Older iPadOS reported `pointer: coarse` even with a trackpad (WebKit bugs 209292 and 210024), and `any-pointer` is the reliable signal.
  - **Fix:** use `@media (any-pointer: coarse)` for sizes, or set `.app[data-input]` from the last `pointerdown.pointerType`.

### 16. NICE: tool rail is an ARIA toolbar without arrow-key navigation

- **Repro:** Tab to Pencil and press ArrowDown.
- **Evidence:** focus stays on Pencil, and the rail is 8 Tab stops. `role="toolbar"` with `aria-orientation="vertical"` implies roving focus under the APG toolbar pattern. A `roving()` helper already exists (`workspace.ts:1860`) and is used for frames.
- **Fix:** call `roving(e.rail, "button")` and keep the selected tool as the single tab stop. Do the same for the lead and trail bars.

### 17. NICE: DPR change at runtime (window moved between a 1× and a 2× monitor)

- **Repro:** `dpr.mjs`. 1280×800 at DPR 1, then CDP `Emulation.setDeviceMetricsOverride({ deviceScaleFactor: 2 })`.
- **Evidence:**
  - `devicePixelRatio` becomes 2 and `(resolution: 2dppx)` matches, but the canvas stays at 1280×800 backing with `data-view` dpr = 1 until the next resize. Drawing still lands on the right pixel.
  - A 2→3 change on the phone profile behaves the same.
  - This is emulation-only evidence, because CDP may not fire `MediaQueryList` change, so it needs a check on real dual monitors.
- **Fix:** also observe `devicePixelContentBoxSize` through `ResizeObserver` (Chromium and Firefox) and re-read `devicePixelRatio` in `resize()`, so a DPR change re-renders even when no media-query event arrives.

### 18. NICE: text-only enlargement collides the top bars

- **Repro:** 1280×720. Set `pixel-editor { font-size: 26px }` (user style or host theming).
- **Evidence:** the tool-options bar overlaps the trailing bar (`32-text-only-200.png`). `layoutChrome()` reruns only when the `.app` box resizes, not when its content grows.
- **Fix:** `ro.observe(lead); ro.observe(trail); ro.observe(this.els.options)` in `workspace.ts:109`.

### 19. NICE: chrome on ultrawide and 32:9 is pinned 5,000 px apart

- **Repro:** 5120×1440 and 3440×1440.
- **Evidence:** Layers and Export sit about 4,900 px from the tool rail. That is a long Fitts' travel and a strain to scan on curved panels (`16-superwide-32x9-base.png`). Opening Layers still shrinks the art (#8).
- **Fix:** when `@container pe (min-width: 2400px)`, place the side groups inside a centred lane: `.bar.lead, .rail { left: max(var(--pe-gap), calc(50% - 1200px)) } .bar.trail, .zoombar, .panel { right: max(var(--pe-gap), calc(50% - 1200px)) }`.

### 20. NICE: keyboard-only drawing

- **Evidence:** with the canvas focused, Enter, Space and arrow keys paint nothing. WCAG 2.1.1 exempts path-dependent freehand drawing, but Fill and single-pixel placement are not path-dependent.
- **Fix:** add a keyboard pixel cursor. When the canvas has focus and no selection exists, the arrows move a hover cell and Space or Enter applies the current tool at it. This reuses `editor.setHover` and `pointerDown`/`pointerUp`. Document it in the shortcuts sheet.

### 21. NICE: smaller semantics

- The colour well has `aria-haspopup="dialog"` but no `aria-expanded`.
- The Layers and Animate toggles lack `aria-controls`.
- The canvas is `role="img"` but focusable and interactive. `role="application"` with `aria-roledescription="pixel canvas"` plus the existing label would read better, and should be validated with NVDA and VoiceOver.

### Test-suite gap (for whoever owns `test/devices`)

`devices.spec.ts` passes while #2–#4 and #10–#11 fail, because it:

- checks only the base state;
- ignores hidden scroll overflow inside `.rail`, `.bar.ctx` and `.timeline` (`scrollWidth > clientWidth`);
- allows 40 px touch targets;
- has no host-box embeds below 320.

`research-cache/qa/lib.mjs` `measure()` and `problems()` are a drop-in starting point.

## Sources (accessed 2026-11-22)

- W3C, *Understanding SC 2.5.8 Target Size (Minimum)*, WCAG 2.2 — https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html
- MDN, *forced-colors* and *forced-color-adjust* — https://developer.mozilla.org/docs/Web/CSS/@media/forced-colors · https://developer.mozilla.org/docs/Web/CSS/forced-color-adjust
- Harvard Digital Accessibility, *A Deep Dive into Contrast Themes* (2026-05) — https://accessibility.huit.harvard.edu/news/2026/05/deep-dive-contrast-themes
- WebKit, *Designing Websites for iPhone X* (safe-area `env()` with `max()`) — https://webkit.org/?p=7929 ; MDN `env()` — https://developer.mozilla.org/en-US/docs/Web/CSS/env
- WebKit bugs 209292 and 210024 (iPadOS pointer and hover media queries with a trackpad) — https://bugs.webkit.org/show_bug.cgi?id=209292 · https://bugs.webkit.org/show_bug.cgi?id=210024 ; MDN `any-pointer` — https://developer.mozilla.org/docs/Web/CSS/@media/any-pointer ; web.dev *Interaction* — https://web.dev/learn/design/interaction
- Current viewport sizes (iPhone 17 Pro 402×874, 17 Pro Max 440×956 @3, safe areas 62/34 pt) — https://screensizechecker.com/devices/iphone-viewport-sizes · https://yesviz.com/devices/iphone-17-pro-max/ · https://mobileviewer.github.io/2026-flagship-phones-responsive-design

Not yet covered: the profile list in `matrix.mjs` should add 402×874 (iPhone 17 / 17 Pro) next to 393×852. The options bar clipped by 14 px at 393, so 402 is borderline.

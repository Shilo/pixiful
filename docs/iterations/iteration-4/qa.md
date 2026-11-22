# Iteration 4: QA and devices

Author: QA and devices (fresh eyes). Date: 2026-11-22. Port 4404.

**What was tested.** The built standalone app in `dist-app/` at HEAD `bbce2ad`. Teammates have uncommitted changes in `src/` (`styles.ts`, `workspace.ts`, `viewport.ts`) that are **not** in this build. Where one of those changes seems to touch a finding, the finding says so. Re-run the matrix after the next build.

**How it was tested.** Throwaway scripts live in `research-cache/qa/`:

| Script | What it covers |
|---|---|
| `matrix.mjs` | 24 new profiles in Chromium and WebKit: layout, popovers, dialogs, panels, targets and reachability via `elementFromPoint` |
| `rotation.mjs` | Instrumented repro of the WebKit flake |
| `rotate-draw.mjs` | Tap-to-draw and rotation on every new profile (WebKit) |
| `input.mjs` | CDP touch pinch, two-finger pan, three fingers, pen stroke with a palm, pen hover |
| `a11y.mjs` | axe (WCAG 2.2 AA plus best-practice) in dark and light, tab order, live region, reduced motion, forced colours, `prefers-contrast: more` |
| `kbd.mjs` | Arrow keys in toolbars, focus return |

Evidence screenshots are in `docs/iterations/iteration-4/shots/qa/` (22 images). The Impeccable `adapt` playbook was run on `src/ui/workspace.ts`, analysis only.

**New profiles** (CSS px @ density):

- Phones: 320×568 @2 and 568×320; 360×640 landscape @3; 430×932 @3 and 932×430
- Galaxy Z Fold: folded 344×882 @2.625 and 882×344; unfolded 882×1104 and 1104×882 (Chrome DevTools Z Fold 5 sizes)
- iPad split view: ½ 507×1024, ⅓ 320×1024, ⅔ 678×1024; Slide Over 375×768
- Desktop: 21:9 3440×1440; portrait 1080×1920; 4K 3840×2160; touch laptop 1366×768 @1.5
- Embeds: 300×300 (fine and coarse), 480×320, 800×200, 640×480, 641×400, 240×240

**What passed.** Tap-to-draw paints the right pixel on all 24 profiles in WebKit. Rotation leaves no problems on every handheld profile once the view has settled. There is no page overflow. No floating group leaves the box or overlaps another in the base state, and every coarse-pointer bar target is at least 44 px. Reduced motion sets `--pe-dur: 0ms` and no animations remain. Two-finger pinch and pan work.

---

## Ranked findings

### 1. MUST: root cause of the WebKit `foldable-open › rotation keeps a usable layout from 673×841` flake

The layout is not broken. The test reads a stale paint, and that stale paint points at a real one-frame blank canvas in the product.

**Evidence.** Run `research-cache/qa/devices.config.ts` (a copy of the device config on port 4404) with `--project webkit -g "foldable-open.*rotation" --repeat-each 40 --workers 10`: **10 of 40 fail** with "float zoombar covers the artwork". `rotation.mjs` reproduced 7 of 40 at 10 parallel pages, and 1 of 6 even with one page. One failing run, logged:

- At 1492 ms, `win-resize` 841×673. At 1493 ms, `canvas.width` and `height` change and the canvas is cleared. But `data-view` still reads `287,502,40,2.5`, the portrait fit: art at 115,201, 512×512.
- `settle()` reads that same stale value 3 times at 60 ms intervals and accepts it. The zoombar at 548,609 overlaps that stale art rectangle, so the test fails.
- At 2159 ms, the first `draw()` after the resize writes `625,420,32,2.5`: art at 250,168, 410×410, clear of the zoombar. This is the correct fit, and the in-memory zoom and pan were already correct at 1493 ms.

**Mechanism.** These are lines in the HEAD build.

- In `src/ui/viewport.ts`, `resize()` runs from a `ResizeObserver` callback. It sets `canvas.width/height`, which clears the bitmap, and calls `fit()`, which updates the state correctly. It then calls `request()`, which only schedules `requestAnimationFrame`.
- `data-view` is written only inside `draw()` (line ~380).
- By spec, `ResizeObserver` callbacks run after this frame's rAF callbacks and before paint. So at least one frame is always presented with a cleared canvas.
- In Playwright WebKit, the first rAF after `setViewportSize` arrives 43–72 ms later with no load, and 370–670 ms later under 10 parallel workers. `settle()` waits only about 180–240 ms for stability, starting from the old value, which is already "stable".
- `workspace.ts` adds `layoutChrome` + `refit` in its own observer and in a rAF ("WebKit settles container-query layout a frame later"). Those are correct but irrelevant: the problem is when the paint happens, not the geometry.
- The config comment, "WebKit touch taps occasionally time out", misdiagnoses the cause. `retries: 1` hides it.

**Product impact.** Every host resize, rotation, split-view drag or window resize presents a blank (matte-coloured) canvas for at least one frame, and in WebKit for several. This is the classic `ResizeObserver` canvas flicker; see the sources below.

**Fix.**

1. `src/ui/viewport.ts`, `resize()`: when the canvas size changed, draw synchronously inside the observer callback.
   ```ts
   if (this.canvas.width !== w || this.canvas.height !== h) {
     /* …existing size + fit/pan code… */
     if (this.frameReq) { cancelAnimationFrame(this.frameReq); this.frameReq = 0; }
     this.lastZoom = this.zoom;
     this.draw();          // same-frame repaint: no blank frame, data-view current
     return;
   }
   ```
2. `src/ui/viewport.ts`, `draw()`: also stamp the canvas size, as `this.canvas.dataset.view = \`${panX},${panY},${zoom},${dpr},${W},${H}\``. A reader can then tell a stale view from a fresh one. Existing parsers take the first 4 fields and are unaffected.
3. `test/devices/devices.spec.ts`, `settle()`: before polling, wait two rAFs in the page and for the view to match the canvas:
   ```ts
   await page.waitForFunction(() => { const c = document.querySelector("pixel-editor")!.shadowRoot!.querySelector(".stage canvas") as HTMLCanvasElement;
     const v = (c.dataset.view ?? "").split(","); return v[4] === String(c.width) && v[5] === String(c.height); });
   await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
   ```
4. `test/devices/playwright.config.ts`: set `retries: 0` for this suite once 1–3 land, and correct the comment.

**Teammate note.** The uncommitted `viewport.ts` diff now calls `this.getInsets()`, which is `measureInsets()` with `getBoundingClientRect` on every float, inside `draw()`. That forces a synchronous layout on every frame, including playback and strokes. Compute "art room" in `fit()`, `center()` and `resize()` instead, or cache the insets until the next `layoutChrome()`.

### 2. MUST: the primary Export button is a blank blue disc on every host ≤ 1000 px wide (unless `.tightest`)

**Evidence.** `shots/qa/chromium-se1-320x568.png` and `chromium-fold-folded-landscape-882x344.png`, top right. The probe showed both children of `.export-btn` with `display:none` at 820×1180 (iPad portrait, in the existing matrix!), 1000×700, 640×480, 320×568 and 300×300.

- `@container pe (max-width:1000px) .bar.trail .label-text {display:none}` hides the label.
- The share glyph appears only under `.app.tightest`.
- The accessible name ("Export") survives, so axe and the device suite pass. Sighted users see an unlabelled primary action. This breaks the first-five-minutes goal.

**Fix.** In `styles.ts`, inside `@container pe (max-width: 1000px)`, add:
```css
.bar.trail .export-btn .tightest-only { display: inline-flex; }
.bar.trail .export-btn { padding: 0; width: var(--pe-ctl); }
```
Alternatively, keep the "Export…" text down to 641 px and switch to the glyph only at ≤ 640. The uncommitted diff limits the label-hiding to `button.labelled` and adds the glyph at ≤ 640, which looks like it fixes this. Verify at 641–1000 after rebuilding.

**Guard.** Add a device-suite check: every visible `.float button` must have either a rendered child with width > 0 or visible text.

### 3. MUST: the Layers sheet shows zero layer rows on short hosts

**Evidence.** `shots/qa/chromium-se1-landscape-568x320-panels.png` and `chromium-embed-300x300-panels.png`.

- At 568×320 coarse: the panel's `max-height: calc(100% - 222px)` gives 98 px. The header takes 56 px and the opacity row 61 px, leaving `.layer-list` 8 px.
- Every row is unreachable: `elementFromPoint` misses "Layer 2", "Hide Layer 2", "Lock …".
- Same at 640×360 (phone landscape), 882×344 (Fold folded landscape), 300×300, 800×200, and 480×320 (one row hidden).

**Fix** (`styles.ts`):
```css
.layer-list { min-height: 56px; }               /* always one full row */
.layer-props { flex: none; }
@container pe (max-height: 420px) {
  .layer-props { display: none; }               /* opacity moves into Layer actions ⋯ → "Opacity…" (popover with the same slider) */
  .panel header { padding-block: 2px; }
}
```
Also compute the compact sheet's `max-height` from the measured top of the dock and options bar, the way the `drawerOpen && framesOpen` branch already does, instead of the fixed `222px`.

### 4. MUST (WebKit/Safari): dialogs taller than the host push the whole editor off-screen and hide their own top

**Evidence.** Compare `shots/qa/webkit-embed-800x200-export.png` with `chromium-embed-800x200-export.png`. In WebKit at 800×200:

- The dialog is 286 px tall in a 200 px box, with `top:-83`.
- `.app` itself scrolls by 95 px (`overflow:hidden` is still programmatically scrollable when focus lands on Download), so every floating group shifts up as well.
- The title and Format cannot be reached: the dialog does not scroll.

The same happens at 568×320, 640×360, 882×344, 300×300 and 240×240. Chromium is correct: the dialog clamps and scrolls.

**Cause.** `.scrim` is `display:grid; place-items:center`, and its dialog has `max-block-size:100%`. WebKit treats the percentage against an auto grid row as indefinite.

**Fix** (`styles.ts`, verified by injecting it in WebKit; the dialog then clamps to 176 px and scrolls):
```css
.scrim { grid-template-rows: minmax(0, 1fr); }
```
Also add `dialog .actions { position: sticky; bottom: 0; background: var(--pe-surface-solid); }` for every dialog, not only `.wide`, so the primary action stays visible on short hosts.

### 5. MUST: a palm touch during a pen stroke erases the stroke, and later touches paint

**Evidence** (`research-cache/qa/input.mjs`, Chromium CDP at 820×1180 coarse):

- A 12-step pen stroke alone paints 7 px. The same stroke with one touch landing mid-stroke paints **0 px**: the second pointer triggers `cancelStroke()` and starts a pinch.
- After using the pen, a single finger touch still paints (+2 px).
- In `viewport.ts`, `pointerdown` treats every second pointer as a pinch regardless of `pointerType`.

**Research.** iPadOS normally suppresses palm touches while the Pencil is down, but not reliably (iPadOS 26 regressions are reported). Pages cannot rely on it, and Windows pens deliver both pen and touch.

**Fix** (`viewport.ts`, `bindInput`):
```ts
private penSeenAt = 0;            // performance.now() of the last pen event
// at top of pointerdown / pointermove:
if (e.pointerType === "pen") this.penSeenAt = performance.now();
const penMode = performance.now() - this.penSeenAt < 60_000;   // pen used in the last minute
// in pointerdown, before pointers.set:
if (e.pointerType === "touch" && (this.drawingPointer !== null && this.pointerTypeOf(this.drawingPointer) === "pen")) return; // palm while pen draws: ignore
if (e.pointerType === "touch" && penMode && this.pointers.size === 0) { /* one finger pans (hand) instead of drawing */ }
```
This is the Procreate and Pixelmator convention: once a pen is in use, fingers navigate and only the pen draws. Show it as a toggle under Document → View → "Draw with finger" (on by default, switched off automatically on the first pen event).

### 6. MUST: three-finger touches draw

**Evidence.** In `input.mjs`, two fingers followed by a third paints 1 px. In `pointerdown`, `pointers.size === 3` skips the pinch branch and makes the third finger the drawing pointer.

**Fix.** In `viewport.ts`, `pointerdown`: `if (this.pointers.size >= 2) { …existing pinch setup only when === 2…; return; }`. Never start a stroke while more than one pointer is down.

Optionally (NICE), add Procreate's gestures: a two-finger tap undoes and a three-finger tap redoes. That means detecting a release within 250 ms with less than 10 px of movement.

### 7. MUST: on wide-but-short hosts the artwork is fitted absurdly small

**Evidence.**

- 800×200: art is **8×8 px** (32×32 at 25%), and the options bar covers part of the 8 px art. With panels open, the timeline overlaps the rail and the Layers panel runs off the bottom (`shots/qa/chromium-embed-800x200.png`, `-panels.png`).
- 882×344 Fold folded landscape: 98 px of 344 (`chromium-fold-folded-landscape-882x344.png`).
- 1024×320 (rotated ⅓ split): 80 px.

**Cause.** In `measureInsets()`, each group reserves a whole edge. The bottom-right zoombar reserves the full bottom edge even though the art is centred far from it. The options bar drops to a second top row (`ctx-below`) although the horizontal space between the rail and the zoombar is free.

**Fix.**

1. In `workspace.ts`, `measureInsets()`: return the corner groups (`.zoombar`, `.bar.lead`, `.bar.trail`) as rectangles. In `viewport.ts`, `fit()`: try reserving each corner group on its vertical edge or its horizontal edge (4 groups give at most 16 combinations, which is cheap), and keep the combination with the largest zoom. At 882×344, reserving the zoombar on the right raises the art from 98 to about 170 px.
2. Make `ctx-collapsed` (the Options button with a popover) apply to non-compact hosts too, whenever the art would be under 112 px. The uncommitted diff extends it to `ctxOverflow` only; the art-size condition must apply on wide hosts as well.
3. Hide the zoombar whenever the container is under 360 px tall, not only under 640×520: `@container pe (max-height: 360px) { .zoombar { display: none; } }`. Pinch, the wheel and Document → Fit cover it.
4. At heights under 360, the timeline should replace the rail's vertical space rather than overlap it. Collapse the rail to a single "current tool" button with a popover when `.animating`, and the host is under 360 px tall.

### 8. MUST: the tool-options bar clips or orphans its content on narrow hosts

**Evidence.**

- 300×300 fine pointer: `.bar.ctx` scrolls 18–19 px with a hidden scrollbar, so the "Pixel-perfect" label is cut ("Pix / per", `shots/qa/chromium-embed-300x300-panels.png`).
- 320×568, 344×882 and 320×1024: the bar wraps into three rows with orphaned separators at both ends of row 2 (`chromium-se1-320x568.png`).
- "Pixel-perfect" wraps onto two lines inside its pill at 882×344 and 800×200.

**Fix.** In `styles.ts`, add `button.toggle { white-space: nowrap; flex: none; }`; the uncommitted diff adds this. In `layoutChrome`, never wrap: when the icons-only bar still overflows, collapse into the Options popover. The uncommitted diff removes `ctx-wrap` and does this. Also hide any separator that ends up first or last on a line.

### 9. MUST (a11y): tool changes and undo/redo are never announced

**Evidence** (`a11y.mjs`):

- With the canvas focused, pressing `E` leaves the live region empty. `aria-pressed` changes on a rail button the user is not on.
- Ctrl+Z leaves the stale text "Applied at 16, 16".
- This fails WCAG 2.2 SC 4.1.3 Status Messages for keyboard and screen-reader users.

**Fix** (`workspace.ts`): call `this.announce()` on `state` when the tool changes (`"Eraser"`), on undo and redo using the history label (`"Undid Pencil stroke"` / `"Redid …"`), on frame and layer add or delete, on play and stop, and on zoom steps (`"Zoom 400%"`).

### 10. MUST (a11y): the canvas's accessible name is wrong

The label reads "Canvas. Draw with the pointer; arrow keys move a selection." Since D1, the arrow keys move the drawing crosshair and Enter applies the tool.

**Fix.** Change the label to `"Canvas, 32 by 32 pixels. Arrow keys move the crosshair, Enter applies the tool."`. Keep the size current on `document` events, and add `aria-roledescription="drawing canvas"`. `role="img"` on a focusable, operable element is misleading: use `role="application"`, scoped only to the canvas.

---

### 11. NICE: the toolbars do not support arrow keys

The toolbars (`role="toolbar"`) have no arrow-key navigation. From Pencil, ArrowDown keeps focus on Pencil, and ArrowRight in the Document bar does nothing. Reaching the canvas from the top takes about 22 Tab stops, with each of the 7 tools a separate stop. The WAI-ARIA APG toolbar pattern expects one Tab stop per toolbar, with arrow keys moving inside it.

**Fix.** A roving `tabindex` helper in `workspace.ts`, applied to `.rail`, `.bar.lead`, `.bar.ctx`, `.bar.trail`, `.zoombar` and `.timeline`. Use Home and End, plus Up and Down for the vertical rail.

### 12. NICE: the rail uses `role="toolbar"` on a `<nav>`

axe reports `aria-allowed-role` on `nav[role=toolbar]`, and also `region`: the floating groups sit outside any landmark.

**Fix.** Change the rail to `h("div", { role: "toolbar", … })`, and give `.app` `role="region"` with `aria-label` set to the document title plus " – Pixel editor".

### 13. NICE: forced colours lose button boundaries

In `shots/qa/forced-colours-colours.png`, "Export…" reads as plain text and the duration input has no border.

**Fix.** In `styles.ts`, inside `@media (forced-colors: active)`, add `button.primary, input, select { border: 1px solid ButtonText; } button.primary { forced-color-adjust: none; background: Highlight; color: HighlightText; }`.

### 14. NICE: palette swatches are 40×40 on coarse pointers

They should be 44 (HIG). This holds on every coarse profile. WCAG 2.5.8 AA (24 px) passes, but the project's stated bar is 44.

**Fix.** In the `@media (pointer: coarse)` block, set `--pe-swatch: 44px` and the `.swatches` gap to 6 px. At 296 px wide, 6 columns still fit.

### 15. NICE: the selected swatch's focus or selection ring is clipped

The ring is clipped by the scrolling swatch grid on short hosts (`shots/qa/chromium-embed-480x320-colours.png`, first swatch).

**Fix.** Add `.palette-row .swatches { padding: 5px; margin: -5px; }`.

### 16. NICE: Export dialog layout at 320 px

In `shots/qa/chromium-se1-320x568-export.png`, the slider sits on an orphaned row with an empty label, the number field is on its own row, "Copy image" wraps to two lines, and the Download focus ring touches the dialog edge. The uncommitted diff replaces the slider with 1×/2×/4×/8×/Custom, which addresses most of this.

**Fix.** Add `dialog .actions button { white-space: nowrap; }`. Below 375 px, stack the actions full width, primary first: `@container pe (max-width: 375px) { dialog .actions { flex-direction: column-reverse; } dialog .actions button { width: 100%; } }`.

### 17. NICE: the 7-tool dock wraps on 240–300 px coarse embeds

At 300×300 the dock wraps to two rows with Move orphaned (`shots/qa/chromium-embed-300x300-touch.png`), and the art is 32 px.

**Simplification** in the spirit of "propose removals". Fold **Move** into **Select**: dragging inside a selection moves it, which is the Pixelmator and Procreate transform model, and `V` stays as an alias. Six 44 px tools plus padding come to 272 px, which fits in one row from 280 px.

### 18. NICE: the zoombar is hidden behind the compact Layers sheet

At 320×568 the sheet (z-index 4) covers the zoombar, so it is unreachable while Layers is open. That is acceptable for a temporary sheet. Moving the zoombar to `bottom` above the dock on compact hosts would also free the top row. Related: whether the zoombar belongs on phones at all, a deferred iteration 3 item. Evidence favours removing it below 640 px wide, since pinch and the Document menu cover it.

### 19. NICE: the pen's eraser end and barrel button are ignored

In `pointerdown`, `if (e.button !== 0 && e.button !== 2) return;` drops `button === 5`, the pen's eraser end. Map `button 5 / buttons & 32` to a temporary Eraser for the stroke. Pen pressure stays unused, which is correct for 1-px pixel art. Pen hover already updates the coordinates (`"14, 14"`).

### 20. NICE: trackpad pinch in macOS Safari

Safari has historically sent `gesturestart/gesturechange` (with `scale`) instead of `ctrl+wheel`. Reports for Safari 18 say `ctrl+wheel` is sent now, but the sources disagree. Without `gesturestart` → `preventDefault`, Safari may zoom the host page instead. tldraw handles both paths.

**Fix.** In `viewport.ts`, add `gesturestart/gesturechange/gestureend` listeners on the stage. They should call `preventDefault()` and step zoom from `e.scale`, guarded by `"GestureEvent" in window`. This needs testing on real macOS Safari, which was not available.

### 21. NICE: ultrawide and 4K spread the chrome to the far corners

At 3440×1440, the rail-to-Export distance is about 3400 px, and the zoombar sits at the far bottom-right (`shots/qa/chromium-ultrawide-3440x1440.png`). Consider constraining the top bars to `max-inline-size: 2200px` centred: inset the lead and trail groups by `max(var(--pe-edge-l), (100% - 2200px) / 2)`. 1080×1920 portrait is fine.

### 22. NICE: touch sizing keys on `pointer: coarse` only

A touch laptop whose primary pointer is a trackpad keeps 32 px targets. That is fine for the trackpad but small for the touchscreen. A Surface in tablet mode, or an iPad with a Magic Keyboard, can report either. Consider `(any-pointer: coarse) and (hover: none)` as an extra trigger, and don't use `any-pointer: coarse` alone, which would inflate every touch laptop.

---

## Gaps not tested

- Real hardware: iPhone or iPad Safari, Apple Pencil, Surface Pen, Galaxy Fold hinge (the Device Posture API), and the macOS trackpad.
- VoiceOver, NVDA and JAWS. Announcements were checked only at the DOM live-region level.
- The `safe-area` insets on notched devices.

All gesture evidence here comes from Chromium CDP synthesised touch and pen, and layout evidence from emulated viewports.

## Sources (accessed 2026-11-22)

- ResizeObserver, rAF ordering and canvas flicker: [csswg-drafts #9814](https://lists.w3.org/Archives/Public/public-css-archive/2024Jan/0480.html), [#9717 takeRecords/hasRecords](https://lists.w3.org/Archives/Public/public-css-archive/2023Dec/0535.html), [Harrelson on RO timing](https://lists.w3.org/Archives/Public/public-css-archive/2019Jul/0356.html), [Babylon.js resize workaround](https://forum.babylonjs.com/t/babylonjs-react-scene-component-getengine-resize-on-canvas-resize/22114)
- Safari trackpad pinch: [WebKit bug 230545](https://bugs.webkit.org/show_bug.cgi?id=230545), [Pinch me, I'm zooming (DEV)](https://dev.to/danburzo/pinch-me-i-m-zooming-gestures-in-the-dom-a0e), [W3C webapps thread, Oct 2024](https://lists.w3.org/Archives/Public/public-webapps-github/2024Oct/0088.html), [tldraw useGestureEvents](https://unpkg.com/@tldraw/editor@5.0.1/src/lib/hooks/useGestureEvents.ts)
- Palm rejection on the web: [Apple Developer Forums 773213](https://developer.apple.com/forums/thread/773213), [Apple Developer Forums 847321](https://developer.apple.com/forums/thread/847321), [iPadOS 26 palm rejection reports](https://discussions.apple.com/thread/256141201)
- Targets and toolbars: [WCAG 2.2 SC 2.5.8 Target Size (Minimum)](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html), [WCAG 2.2 SC 4.1.3 Status Messages](https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html), [ARIA APG Toolbar pattern](https://www.w3.org/WAI/ARIA/apg/patterns/toolbar/), [Apple HIG Accessibility (44 pt)](https://developer.apple.com/design/human-interface-guidelines/accessibility)

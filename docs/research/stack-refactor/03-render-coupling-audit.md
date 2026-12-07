# Render coupling audit: what depends on the Canvas 2D viewport

Status: research, 2026-12-06. Read-only audit of the worktree at `ca0823c`. Nothing in `src/` or `test/` was changed.

The plan under study replaces the Canvas 2D viewport renderer with a backend abstraction: WebGPU or WebGL2, with Canvas 2D as the fallback. The display might also split into a GPU canvas for the artwork and a 2D canvas for vector overlays. This audit lists everything that depends on the current renderer, so the refactor breaks nothing. That includes PixelDoll, which embeds Pixiful through the host controller.

Line numbers refer to the files as of this commit. ADR-0003 (`docs/architecture/adr/0003-canvas2d-rendering.md`) is the decision this work would revisit. Its "Revisit when" clause names WebGL 2 as the third step, after an opaque fast path and cached below/above composites.

---

## 1. Responsibilities of `src/ui/viewport.ts`

Key: **GPU** = pixel-heavy, a GPU candidate. **2D** = vector overlay, a Canvas 2D candidate. **OUT** = no rendering involved (input, layout, state); it should move out of the renderer.

### 1.1 State and construction

| Lines | Responsibility | Class |
|---|---|---|
| 13 | `LEVELS` zoom table in device px per document px: 0.125 … 128 | OUT (view model) |
| 91–180 | View state (`zoom`, `originX/Y` with rounded `panX/panY` getters at 98–99, `grid`, `showRulers`, `dpr`), pointer and gesture state, host hooks (`display`, `overlays`, `interaction`, `hostGesture`), callbacks (`onViewChange`, `getRoom`, `onPan`, `onMultiTap`, `onPlaybackTap`, `onHostError`) | OUT, apart from `grid` and `showRulers`, which are render flags |
| 189–190 | `canvas.getContext("2d", { alpha: false })`; throws `"Canvas 2D is not available."` | GPU/2D: the backend owns the context |
| 192–196 | Offscreen 1× composite: a `compCanvas` with its 2D context, a `PixelBuffer comp`, and `ImageData compImage` that **shares memory** with `comp.bytes()` (line 653) | GPU (a texture) |
| 198–199 | `ResizeObserver` on the **stage**, not the canvas, calling `resize()` | OUT (layout); the backend only needs `resize(w,h)` |
| 202–211 | DPR watcher: `matchMedia("(resolution: Ndppx)")`, re-armed on each change | OUT |
| 212 | `bindInput()` | OUT |
| 213–256 | Editor subscriptions: `pixels` (dirty rect or full; clears `playCache`; a display forces a full redraw; a non-display frame invalidates only with onion skin on), `display`, `overlay` (request only), `history` (clears playCache), `frame`, `clip` (onion reset), `state` (ants and pending tap), `document` (reallocate the composite, then fit) | Split: the dirty-rect bookkeeping goes to the backend, event routing stays in Viewport |
| 258 | Initial `resize()`, which draws synchronously | — |

### 1.2 Geometry, fit, zoom and pan (all OUT)

| Lines | Responsibility |
|---|---|
| 263–269 | `cssZoom` (`zoom/dpr`), `pixelGridReadable` (`zoom >= 6*max(1, dpr*0.75)`) |
| 271–276 | Ruler insets: `RULER_X=26`, `RULER_Y=18` CSS px, scaled by dpr and rounded |
| 279–290 | `toDoc` and `toClient`: **every call** runs `canvas.getBoundingClientRect()`. This is the transform the public API promises is "the exact inverse of what the canvas draws" (host-controller.md:65) |
| 419–453 | `resize()`: dpr from `window.devicePixelRatio`; backing size `round(stageRect * dpr)`; rescales zoom on a dpr change when the user has adjusted the view; keeps the center document point fixed; refits when the art would leave the canvas; **sets `canvas.width/height` and draws synchronously in the same callback** (444–450) so no blank frame is presented |
| 456–471 | `room()`: converts `getRoom()` CSS boxes to device px (bounds round inward, obstacles outward) and caches `lastRoom` |
| 474–539 | `fit`, `applyFit` (`findSafeArea`, `fitScale`, `positionInArea` from `fit.ts`; whole-pixel snap; `LEVELS[0]` fallback), `refit` (skips when the room is unchanged), `fitStillClear` |
| 542–562 | `center()` after ruler insets change |
| 568–578 | `roomBelow()`: device px under the artwork for the first-run caption (`CAPTION_WIDTH=320`) |
| 580–646 | `actualSize`, `setZoom` (anchor math), `getView`/`setView` (dpr conversion), `zoomStep`, `refreshPointerHover`, `panBy` |
| 1457–1461 | `nearestLevel()` |

**Zoom is not always an integer.** The file header (lines 2–5) and ADR-0003 say "integer device pixels". In practice the default `fit("exact")` (474, 487–491) sets a **fractional** zoom, and so do pinch (1290) and DPR rescaling (426). Only `LEVELS` steps and "Fit to whole pixels" are exact. `architecture.md:61` documents this correctly. Today Canvas 2D `drawImage` with `imageSmoothingEnabled=false` decides which source pixel lands on each device pixel, and that choice is browser-defined. The pan origin, by contrast, is always rounded (98–99).

### 1.3 Compositing and upload

| Lines | Step | Class |
|---|---|---|
| 650–659 | `allocComposite()`: new `PixelBuffer` and `ImageData` at document size, resizes `compCanvas`, drops the onion cache, marks everything dirty | GPU (texture realloc) |
| 661–670 | `invalidate(rect)`: unions dirty rects into one bounding rect | OUT (bookkeeping); the backend gets a rect to upload |
| 672–678 | `request()`: one rAF per frame | OUT (scheduler) |
| 680–717 | `updateComposite()`: **(a)** when a host display is set and the frame is fully dirty, `display.render(displayFrameId)` (validated at 339–341), copied into `comp` and `putImageData`'d. **(b)** On a full redraw, use the `playCache` hit (`drawImage` of a cached canvas) or `doc.composite(id, comp)` plus `putImageData`, then cache the frame while playing, within a **64 MiB** budget (122, 701). **(c)** Otherwise recomposite only the dirty rect and `putImageData(... r.x, r.y, r.w, r.h)` | Compositing is JS (stays, for exactness). Upload is GPU (`texSubImage2D` or `writeTexture`) |
| 719–741 | `onion()`: builds a doc-size canvas of the onion neighbours (`editor.onionNeighbours()`, alpha 0.24 and 0.12 from `editor.ts:455–456`). Each neighbour is `doc.composite`d, put into a temporary canvas, then drawn with `globalAlpha`. Disabled during playback or while a display is set. Cached until the next full invalidate (709) | GPU (textures and an alpha blend) |
| 125–130 | `setPlaying()`: creates or drops `playCache` and clears the onion | GPU (a texture cache per frame id) |
| 295–299, 313–346 | `setDisplay`, `hasDisplay`, `displayPicture` (size and length validation, errors go to `onHostError`) | OUT (source selection); the bytes go to the backend |
| 318–332 | `sampleDisplay()`: nearest-neighbour downsample of the host picture for **filmstrip thumbnails** (`workspace.ts:2707`). It never touches a canvas | OUT, and it does not belong in the viewport at all |

### 1.4 `draw()` steps, in order (743–828)

`draw()` repaints **the whole frame for every request**: hover moves, ant ticks, overlay invalidations and pixel edits alike.

| # | Lines | Step | Class | Notes |
|---|---|---|---|---|
| 0 | 744 | `updateComposite()` | GPU upload | |
| 1 | 752–753 | `getComputedStyle(this.stage)`, cached in `this.css` for the frame | OUT (theme input) | See §4 |
| 2 | 754–758 | Reset the transform, `imageSmoothingEnabled=false`, fill the whole canvas with the **bed** (`css.backgroundColor`, fallback `#555`) | GPU (clear color) | The canvas is `alpha:false`, so the bed makes it opaque |
| 3 | 764–771 | Checker geometry: `checkerStep` (`transparency.ts:4`), `cellDoc = step*max(1, ceil(8*dpr/(step*z)))`, visible clip `x0..x1, y0..y1` | GPU (shader math) | Cells are anchored to the document origin, not the screen |
| 4 | 773–781 | **Artboard shadow**: `shadowColor=--pixiful-artboard-shadow-color`, `shadowBlur=36*dpr`, `shadowOffsetY=10*dpr`, `fillRect` of the whole artboard in `--pixiful-canvas-check-a` | GPU, but awkward | A Gaussian blur every frame is expensive on the CPU too. A GPU backend needs a precomputed 9-slice texture or an analytic blur |
| 5 | 782–783 | `paintChecker()` (`transparency.ts:14–36`): base fill plus one `fillRect` per alternate cell, clipped to the visible area | GPU (fragment shader) | Up to about 10k `fillRect`s per frame on a large stage |
| 6 | 786–787 | Onion canvas drawn **under** the frame, scaled to `dw×dh` | GPU | |
| 7 | 788 | **Artwork**: `drawImage(compCanvas, panX, panY, doc.w*z, doc.h*z)` with nearest-neighbour sampling | GPU | Determines whether the colors on screen match the export (§6) |
| 8 | 792–800 | **Pixel grid** (when `grid && pixelGridReadable`): 1-device-px `fillRect` lines at `panX + x*z`, clipped to the visible artwork, color `--pixiful-grid` | GPU or 2D | At fractional zoom these coordinates are fractional, so Canvas 2D anti-aliases the lines across two device columns |
| 9 | 803–809 | **Canvas edge hairline** outside the artwork: width `max(1, round(dpr*0.5))`, color `--pixiful-canvas-edge` | 2D (or GPU) | |
| 10 | 811 | **DOM**: `canvas.dataset.view = "panX,panY,zoom,dpr,W,H"`, written **unconditionally every frame** | OUT | A test contract; see §3 |
| 11 | 813–820 | **DOM**: `stage.style` `--pixiful-art-x` and `--pixiful-art-bottom` (CSS px, written only when changed); `stage.dataset.artRoom = "low"\|"ok"` (written only when changed) | OUT | Drives `.start-hint` placement (`styles.ts:292–302, 899`) |
| 12 | 897–919 | `drawFloatingOverhang()`: host sessions only. **One `fillRect` per overhanging floating pixel**, `fillStyle=toHex(c)`, `globalAlpha .5`, x through `rasterPixelX` | GPU | Pixel-heavy: O(area of the floating block) string conversions per frame |
| 13 | 921–941 | `drawSelection()`: path from `sel.edges()` with `rasterEdgeX`, +0.5 px alignment; a dark stroke `#14121c`, then a dashed white stroke with `lineDashOffset = -antsOffset*dash`, `dash=max(3, round(4*dpr))` | 2D | Hard-coded colors |
| 14 | 868–891 | `drawMirrorAxes()`: dashed `--pixiful-accent` lines (only for pencil, eraser, fill and shape, and never with a host tool) | 2D | Uses `rasterEdgeX` |
| 15 | 831–865 | `drawOverlays()`: host overlays (§2.1) | 2D (public API) | |
| 16 | 943–988 | `drawCursor()`: brush-footprint fill at alpha .85 in the primary color (`toHex`), then a two-tone outline `rgba(0,0,0,.8)` / `rgba(255,255,255,.95)`. Not drawn with a host tool or the hand, move or select tools, or off the paper | 2D (small pixel fill plus vector) | `rasterDeltaX` handles reflected displays |
| 17 | 996–1111 | `drawRulers()` (when `showRulers`): two strips with clip, per-column and per-row cells or ticks, `fillText` numerals in `600 ${10*dpr}px ${fontFamily}`, hover highlight, corner box | 2D | Draws **over** overlays and the cursor |

The ants (1113–1125) run on `setInterval(…, 240)`, toggling `antsOffset` between 0 and 1 and calling `request()` on each tick. The comment at 1116 says "one dash every 120 ms", but the interval is 240 ms. Prefers-reduced-motion is read with `matchMedia` only on `state` events; there is no change listener. **Every tick redraws the whole frame**, including the shadow blur, the checker and the artwork blit.

### 1.5 Input (all OUT), lines 1127–1432

- `input()` and `sample()` turn events into document coordinates through `toDoc`. `getBoundingClientRect` runs on every coalesced sample (1130, 400).
- `bindInput` attaches every listener to **`this.canvas`**: `contextmenu`, `auxclick`, `pointerdown` (focus, palm rejection, pen takeover, pointer capture, pinch start, multi-finger tap, middle or hand pan, playback tap, host interaction begin with context checks, pen eraser end, deferred touch Fill and Eyedropper taps, `editor.pointerDown`), `pointermove` (pinch zoom with slop, pan, host gesture update with coalesced events, host hover, stroke move with coalesced events, hover), `pointerup`, `pointercancel`, `lostpointercapture`, `pointerleave`, and `wheel` (passive: false; mouse wheel versus trackpad heuristic; ctrl-pinch accumulator).
- DOM side effects: `stage.dataset.cursor = "grabbing"` while panning (1205; removed at 1175 and 1367). No CSS or test reads `data-cursor`, so this hook is dead. `canvas.focus({preventScroll})`, `setPointerCapture` and `releasePointerCapture` (383).
- The host gesture lifecycle: `setInteraction`, `cancelHostGesture`, `interactionCursor`, `gestureActive` and `safe` (361–397).
- `cancelRasterGesture`, `invalidatePendingTap` and `destroy` (1443–1454).

**Takeaway.** Of about 1,460 lines, roughly 300 do drawing (draw, overlays, selection, cursor, rulers, composite). About 600 are input and gesture routing, and about 400 are geometry and fit. The renderer can be extracted without touching input, provided input keeps targeting the same DOM element (§6, H1).

---

## 2. Consumers outside `viewport.ts`

### 2.1 Public overlay API (`src/host/types.ts`, `src/host/controller.ts`)

The exact public types, from `src/host/types.ts:437–456`, exported from `src/index.ts:26`:

```ts
export interface OverlayRenderContext {
  /** Canvas 2D context, saved before and restored after this overlay; identity transform in device pixels. */
  readonly ctx: CanvasRenderingContext2D;
  readonly dpr: number;
  /** Device pixels per document pixel. */
  readonly scale: number;
  /** Canvas size in device pixels. */
  readonly width: number;
  readonly height: number;
  readonly displayFrameId: string;
  readonly target: CelAddress;
  readonly playing: boolean;
  /** Document point → canvas device pixels (the same transform as the artwork and hit testing). */
  documentToCanvas(p: DocumentPoint): Readonly<{ x: number; y: number }>;
  documentToClient(p: DocumentPoint): ClientPoint;
}

export interface PassiveOverlay {
  render(context: OverlayRenderContext): void;
}
```

The controller methods (`types.ts:536–545`) are `documentToClient`, `clientToDocument`, `fit`, `saveView`, `restoreView`, `addOverlay(overlay, { order? }): () => void`, `invalidateOverlays()` and `setInteraction(...)`. The display type is `DisplaySource` (`types.ts:458–471`): `render(frameId)` returns `Readonly<{ width; height; data: Uint8Array | Uint8ClampedArray }>`, documented as **straight-alpha RGBA** of the document size, plus the optional `editable(target)` and `readOnlyMessage`.

Guarantees as documented:

- host-controller.md:210 says `addOverlay` "**draws after the selection outline and before the tool cursor**. Overlays draw in ascending `order`, then in registration order. **Each one draws in a saved and restored context, so it cannot leak state into the artwork.** It returns an idempotent disposer. Call `invalidateOverlays()` to redraw."
- host-controller.md:224 says "An overlay, display or interaction that throws is reported and does not break the editor. **Unmatched `save()` calls in an overlay are unwound**, so no clip or transform leaks into later drawing."
- host-controller.md:65–66 says `documentToClient`/`clientToDocument` "are the exact inverse of what the canvas draws", and "Overlay drawing uses canvas device pixels. `documentToCanvas` in the render context applies the same transform."
- host-controller.md:136–140 says `setDisplay` "shows a host picture of the document size through the same transform … Host pictures, overlays and the playback frame never appear in `readCel`, `capture()`, the project file, exports or thumbnails."
- public-api.md:226 and 228 say `setDisplay`/`invalidateDisplay` show a host picture instead of the source, and that `addOverlay` gives "Passive drawing on the canvas in a saved context, using `documentToCanvas`."
- host-controller.md:15 states that "No second canvas or separate adapter was needed." A split DOM would need this line updated.

How the guarantees are implemented:

- `controller.ts:952–987` checks the arguments, adds an entry with `{order, seq: overlaySeq++}`, and adapts `OverlayFrame` to `OverlayRenderContext`. It builds `documentToCanvas` as `panX + p.x*zoom` (using the **rounded** `panX`) and `documentToClient` through `vp.toClient`. It **passes the viewport's own context through as `f.ctx`**.
- `viewport.ts:348–359` sorts by `order` then `seq`.
- `viewport.ts:831–865` does the isolation. For each overlay it **monkey-patches `ctx.save` and `ctx.restore` as own properties** to count depth (restore cannot underflow). It calls `save`, resets the transform, `globalAlpha=1` and `setLineDash([])` (note: **not** `globalCompositeOperation`, `filter`, `shadow*`, `font`, `lineWidth` and so on; those rely on the outer `save`). It calls `render`, catches the error and sends it to `onHostError`. In `finally` it deletes the patches, unwinds the leftover depth and restores the outer save.
- `controller.ts:989–992`: `invalidateOverlays()` calls `viewport.request()`, which today **redraws the whole frame**.

PixelDoll (`Shilo/PixelDoll`, `app/src/studio/UnifiedImageEditor.svelte`) is the real consumer:

- `addOverlay(joints.overlay)` (line 1245).
- `drawJoints(host, { ctx, documentToCanvas, dpr })` (356–402) uses `save`/`restore`, `beginPath`, `moveTo`/`lineTo`, `arc`, `lineCap`, `globalAlpha`, `lineWidth` and `stroke`. It takes colors from `getComputedStyle(host).getPropertyValue('--pixiful-surface-solid' | '--pixiful-label' | '--pixiful-accent')`, so it is **coupled to Pixiful token names**, not to the renderer.
- `setDisplay(bound.display(...))` (755) is followed by `invalidateOverlays()` (759). It also calls `display.render(displayFrameId)` itself for downloads (784).
- PixelDoll never calls `getImageData`, sets `globalCompositeOperation` or reads `ctx.canvas`. Its e2e tests do not read Pixiful's `.stage canvas`; the `.stage canvas` hits in PixelDoll belong to PixelDoll's own stages.

The repo example `examples/host-controller/src/host-app.js:230–255` uses `font`, `textBaseline`, `arc`, `fill`, `measureText`, `fillRect` and `fillText`.

**What the type promises beyond PixelDoll's usage.** `CanvasRenderingContext2D` exposes `ctx.canvas`, the real editor canvas element, plus `getImageData`, which can read the artwork underneath, and destination-reading composite modes (`multiply`, `difference`, `destination-out`, `xor`) that blend with the artwork pixels. With a split DOM, all three change behavior: `getImageData` returns transparent pixels, composite modes blend against transparency, and `ctx.canvas` becomes a different element. No known host uses them, but the type allows them, so the change must be documented as a behavior change. A runtime shim is not practical.

Other controller dependencies on the Viewport (the surface `FakeViewport` must mirror):

| Use | Lines |
|---|---|
| `cancelRasterGesture` | 93, 378, 471, 695 |
| `setDisplay(null \| {render})` | 97, 699 |
| `setInteraction` | 127, 1000, 1011 |
| `onViewChange` (chained), `onHostError` | 144–150 |
| `invalidate(null)` on commit when a display is set; target change; `invalidateDisplay` | 208, 380, 730 |
| `cssZoom` in `getState()` and `GestureContext` | 413, 1059 |
| `toClient` and `toDoc` | 922, 927, 1060–1061 |
| `fit`, `getView`, `setView` | 932, 939, 949 |
| `addOverlay`, `request` | 959, 991 |
| `gestureActive`, `cancelHostGesture` | 1036, 1064 |

Performance note: with an **editable** display (PixelDoll), every stroke `pixels` event calls `invalidate(null)` (viewport.ts:216–219), which runs `display.render()` for the whole document and a full upload every frame. A GPU backend makes the upload cheaper, but the host render dominates.

### 2.2 `src/ui/workspace.ts`

| Lines | Dependency |
|---|---|
| 31, 108, 216–221 | Constructs `new Viewport(editor, els.canvas, els.stage)` and wires `onViewChange`, `getRoom = measureRoom()` (654–657) and the initial `fit()` |
| 432 | Creates **the** canvas: `h("canvas", { tabindex: 0, aria-label: canvasLabel(w,h), role: "application", aria-roledescription: "drawing canvas" })` |
| 440 | Stage DOM order: `main.stage > canvas, .start-hint, .drop`. The stacking depends on this order (`styles.ts:263, 283–302`) |
| 1255–1268 | Capture-phase `pointerdown`/`click` compare `event.target === e.canvas` (touch click suppression) |
| 1286–1287 | Updates the canvas `aria-label` with the document size. pixeldoll-fixes.spec.ts:240 parses it |
| 1413 | `els.canvas` `pointermove` turns off the keyboard cursor |
| 1414–1417 | `matchMedia("(prefers-color-scheme: dark)")` change calls `refreshTheme()` |
| 1529, 1610, 1704, 1730, 3795, 3882, 4941 | Focus management compares against or focuses `els.canvas` |
| 1774 | `els.canvas.style.cursor` follows the tool (host `interactionCursor`, grab, move, crosshair) |
| 596–620 | `refitChrome()` uses `gestureActive`, `fitStillClear()` and `refit()` |
| 2689, 2707–2708 | Layer and frame thumbnails: `paintArtworkPreview` (2D `putImageData` into small canvases) from `doc.sample` or **`viewport.sampleDisplay`** |
| 2791, 2806 | `setPlaying(true/false)` |
| 2812–2817 | `toggleGrid` (`grid`, `request`, `pixelGridReadable`) |
| 2820–2824 | `setBackdrop` sets `app.dataset.canvasBackdrop`, then `viewport.request()`, which re-reads the checker tokens from CSS (`styles.ts:266–267`) |
| 2923–2976 | Positions the selection-actions popover with `viewport.toClient` |
| 3203–3205 | The Rulers toggle sets `showRulers`, then `center()` |
| 3320–3331 | Zoom menu: `zoomStep`, `fit`, `fit("whole-pixels")`, `actualSize`, `getView` |
| 5011–5013 | `refreshTheme()` is `viewport.request()`, nothing more. The theme only reaches the canvas because `draw()` re-reads CSS every frame |
| 5029, 5068 | Passes the viewport to the `HostController`; `destroy()` |

### 2.3 `src/ui/transparency.ts`

- `checkerStep` (4–6) is pure and shared by the viewport and the thumbnail and export previews (`workspace.ts:4419`).
- `paintChecker(ctx: CanvasRenderingContext2D, …)` (14–36) is **used only by the viewport**. It becomes backend-specific code: a 2D implementation plus a shader equivalent.
- `paintArtworkPreview` and `artworkCheckerSize` (8–11, 39–49) serve thumbnails and previews: 2D `putImageData` plus a CSS checker through `--pixiful-checker-size`. They do not depend on the viewport.

### 2.4 Thumbnails, `io/browser.ts`, `element.ts`

- **Thumbnails** do not depend on the viewport canvas. Only the `sampleDisplay` method is shared.
- **`src/io/browser.ts`** uses its own `OffscreenCanvas` or canvas with `willReadFrequently` (9–21) for decode and encode, with `createImageBitmap(..., { premultiplyAlpha: "none", colorSpaceConversion: "none" })` (42, 44). It has **no coupling** to the viewport. It is the reference for the color-exactness stance.
- **`src/element.ts`**: `attributeChangedCallback` for `theme` calls `ws.refreshTheme()` (156). It also extends `SSRSafeHTMLElement` (23–25), so **every module statically reachable from `element.ts` or `index.ts` must import cleanly without a DOM**. The Workspace and Viewport are loaded lazily through `import("./ui/mount.js")`.
- **Export and capture** use `doc.composite` (`core/export.ts:8, 51`), the same JS compositor as the viewport. They never read the screen canvas.

---

## 3. Tests that depend on rendering details

Survival key: **2D** = passes with the Canvas 2D fallback backend on one canvas. **GPU-1** = passes if `.stage canvas` is a WebGL or WebGPU canvas. **SPLIT** = passes with two stacked canvases, where the existing focusable 2D canvas stays **first** in the DOM, on top, carrying `data-view` and receiving input, with the GPU canvas under it, `pointer-events: none`, `aria-hidden`.

### 3.1 Screen pixel probes: `getContext("2d").getImageData` on `.stage canvas`

These break on GPU-1, because `getContext("2d")` returns `null` on a canvas that already has a WebGL or WebGPU context and the probe throws. They also break on SPLIT, because the 2D layer is transparent where the artwork is, so the probe reads `[0,0,0,0]` and not the artwork.

| Test | Asserts |
|---|---|
| `test/e2e/canvas-view.spec.ts:20–39` (`sampleDoc`, `sampleEdge` helpers) | — |
| canvas-view:56 "the default is a coarse checker…" | Exact dark checker RGBA at doc (4,4), (12,4), (4,12), (12,12); `sampleEdge(1,4)` is exactly DARK_A (no seam) |
| canvas-view:78 "the View menu turns the grid on…" | With the grid on, the red channel at `floor(panX + 1*zoom)` is greater than DARK_A's; with Light, less than LIGHT_A's; with the grid off, exactly LIGHT_A |
| canvas-view:116 "light, dark and theme backgrounds…" | Exact checker RGBA after Light, Dark, Match theme and `emulateMedia({colorScheme})` changes (needs a redraw on a scheme change); the export is unchanged |
| canvas-view:985 "two embeds keep their own backdrop…" | Host style `--pixiful-check-a: #678` gives exactly `[102,119,136,255]`; per-instance backdrop isolation |
| `test/e2e/host.spec.ts:206–213` (`screenPixel`) | — |
| host:226 "source and preview render through one transform" | Exactly `[51,102,204,255]` in source and `[46,158,107,255]` in the display preview at the same pixel (exact host display bytes on screen) |
| host:583 "an overlay that leaves save() unmatched and throws…" | The artwork pixel is unchanged after a throwing overlay that clips; it **probes save/restore isolation through the screen** |
| `test/e2e/iteration6.spec.ts:258–288` (onion) | The ghost pixel differs from an empty one; a painted pixel over the ghost is **exactly** `[47,86,168,255]`. Its client-to-device mapping uses `c.width / r.width`, not `data-view` |

All of these pass unchanged with the 2D backend. They need a backend-neutral readback before they can run on GPU or SPLIT (§7.3).

### 3.2 `data-view` geometry readers

These need `.stage canvas` (the first canvas in tree order) to carry `data-view="panX,panY,zoom,dpr,W,H"`, with `W,H` equal to that canvas's `width,height`. They **survive all three layouts** if that contract holds.

- `test/e2e/helpers.ts:26–38` `docToClient` (used by `drawLine`, `click` and almost every e2e drawing test) waits for `data-view` and two rAFs.
- canvas-view.spec.ts:321–345 (pointer hover after keyboard zoom), 346–383 (zoom origin round trip), 384–426 (whole-pixel scale values), 427–504 (fit padding and overlap)
- iteration6.spec.ts:434 (a multi-tap does not change the view), 544–551
- panels.spec.ts:63–64 (artwork clear of panels), 157–185 (`data-view` string equality before and after)
- pixeldoll-fixes.spec.ts:237–256 (artwork clearance, which also **uses `elementFromPoint(x,y) === canvas`** and the canvas `aria-label` size)
- host.spec.ts:1136–1156 (`data-view` unchanged after timeline and layer growth)
- toast.spec.ts:32–35 (view and rect unchanged while a toast shows)
- `test/devices/devices.spec.ts:78–106` (`settle`: `pw === c.width && ph === c.height` and the backing store equals `clientWidth*dpr` within ±1; device profiles include **dpr 2.625 and 2.5**, lines 34–36), 122–124 (artwork box)

### 3.3 Input, hit testing and identity of the canvas element

| Test | Dependency | Survives SPLIT? |
|---|---|---|
| host.spec.ts:1000–1004 `receivesCanvasInput` | `root.elementFromPoint(center) === root.querySelector(".stage canvas")` | Only if the first `.stage canvas` is the topmost hit target and the GPU canvas has `pointer-events: none` |
| pixeldoll-fixes.spec.ts:251 | Same `elementFromPoint` check | Same |
| `getByRole("application")` in canvas-view:284, editor:115, host:978/1146/1207/1276, panels:90, recover:40/212, toast:32 | Exactly **one** element with role `application` | Only if the GPU canvas has no role, or is `aria-hidden` |
| `.stage canvas` `.focus()` / `toBeFocused()` (host-clips:81/188/229/282, iteration3:8/84, iteration4:101/118, iteration6:135/147/389, pixeldoll-fixes:53/57/87/127/157/426/441/453/540, host:437/488/491/531, canvas-view:737/917, perf:213) | The first `.stage canvas` is the focus target | Only if it stays first and focusable |
| pixeldoll-fixes.spec.ts:399 `canvas[data-view]` focus | The element carrying `data-view` is focusable | Same |
| `page.mouse` on `.stage canvas` `boundingBox()` (screens:89, perf:125, iteration6:545) | The bounding box of the canvas equals the stage | Yes |
| pwa.spec.ts:248, recover.spec.ts:385 | `getBoundingClientRect` of the canvas against `documentToClient` | Yes |

### 3.4 Screenshots

- `menu-actions.spec.ts:110, 175, 216, 229`, `screens.spec.ts:85–143` and `devices.spec.ts:258, 302` write PNGs for **human review only**. Nothing asserts on them (no `toHaveScreenshot`). They survive every layout. With a GPU canvas and `preserveDrawingBuffer: false`, Playwright screenshots still capture the composited page.

### 3.5 Tests that read pixels elsewhere (not the viewport)

These survive every layout:

- **Export probes** go through `exportImage()` and a scratch 2D canvas: `helpers.ts:41–52` `pixelAt`, canvas-view:1032–1046, devices:327–336, integration/hosts.spec.ts:70–78, recover:88–95 and 548–557.
- **Thumbnail probes** read `.layer .thumb` and `.frame canvas`: iteration6:291–330 (it also **proxies `putImageData` on the thumbnail contexts** to count repaints) and perf.spec.ts:258–260.
- **Export preview canvases**: canvas-view:204, iteration6:241.
- **Fixture images**: host:79–83, host:507, pwa:384, recover:512–515.

### 3.6 Unit tests (`vitest`, `environment: "node"`)

- Nothing constructs `Viewport` or `Workspace`.
- `test/unit/host-fixture.ts:63–114` `FakeViewport` stands in for the viewport in host-controller.test.ts, host-probe.test.ts, host-clips.test.ts and related tests. It is **cast `as unknown as Viewport`** (line 125), so TypeScript **does not check** that it matches.
- `test/unit/iteration6.test.ts:5` imports `zoomLabel` and `defaultExportScale` from `src/ui/workspace.ts`, which **statically imports `viewport.ts`** (`workspace.ts:31`). Any module the viewport imports statically must therefore evaluate under Node.
- `test/unit/fit.test.ts` covers pure `fit.ts` and `dock.ts`, which survive unchanged.

---

## 4. Theming and environment inputs read by the renderer

### 4.1 Per-frame CSS reads

`draw()` calls `getComputedStyle(this.stage)` once per frame (752) and then `getPropertyValue(name).trim() || fallback` per token (`token()` at 1439–1441):

| Token or property | Used for | Fallback |
|---|---|---|
| `backgroundColor` of `.stage` (`var(--pixiful-matte)`, `styles.ts:263`) | Bed | `#555` |
| `--pixiful-canvas-check-a` / `-b` (resolved from `--pixiful-check-a/b` or the light or dark tokens; `styles.ts:53–54, 125–126, 160–161, 266–267`) | Checker and artboard fill | `#ccc` / `#aaa` |
| `--pixiful-artboard-shadow-color` | Shadow | `rgba(0,0,0,0.38)` |
| `--pixiful-grid` | Grid lines | `rgba(0, 0, 0, 0.18)` |
| `--pixiful-canvas-edge` | Hairline | `rgba(0, 0, 0, 0.18)` |
| `--pixiful-accent` | Mirror axes | `#0a84ff` |
| `--pixiful-surface-solid`, `--pixiful-fill-2`, `--pixiful-separator`, `--pixiful-label-3`, `--pixiful-accent-fill`, `--pixiful-on-accent`, `fontFamily` | Rulers | various |

Some colors are hard-coded: selection `#14121c` and `#ffffff`; cursor `rgba(0,0,0,0.8)` and `rgba(255,255,255,0.95)`; overhang alpha .5; cursor alpha .85; onion alphas .24 and .12.

**Cost.** One `getComputedStyle` call (a live object) plus 5 to 12 `getPropertyValue` calls per frame. The first read after any DOM or style mutation forces a **synchronous style recalc** inside rAF. The workspace mutates the DOM often (re-render microtasks, `data-art-room`, `--pixiful-art-x`). It is a style recalc, not a layout, so it is usually well under 1 ms, but it is paid on every hover and ant tick. On top of that, `canvas.dataset.view = …` is written unconditionally each frame (811), which is an attribute mutation and a style invalidation every frame, and `--pixiful-art-x/bottom` change on every pan frame, which restyles `.start-hint`.

**Why the per-frame read exists.** Theme changes reach the canvas through four paths: the `theme` attribute (`element.ts:156`), `setBackdrop` (`workspace.ts:2822`), `prefers-color-scheme` (`workspace.ts:1414–1417`), and **host CSS overrides on the element**, such as `--pixiful-check-a`. The last path has **no event at all**; it is picked up on the next redraw. `prefers-contrast` and `prefers-reduced-transparency` (`styles.ts:193–195`) change `--pixiful-label-3` and `--pixiful-surface-solid`, which the rulers use, also without any listener. **A renderer that caches tokens must keep these working**: invalidate on all known triggers, and either keep a cheap per-frame read or accept, and document, that a host style change without a theme attribute change needs `refreshTheme()` or an overlay or display invalidation to show up.

**Color parsing.** A GPU backend must turn arbitrary CSS color strings (hex, `rgba()`, named colors, `color-mix()`, `oklch()`, `color(display-p3 …)`) into **the same 8-bit sRGB that Canvas 2D would paint**. canvas-view:985 asserts that `#678` paints exactly `[102,119,136,255]`. The safest parser is a cached 1×1 2D canvas (`fillStyle`, `fillRect`, `getImageData`), keyed by the token string.

### 4.2 DPR and size

- `window.devicePixelRatio` is read only in `resize()` (420). It is re-armed by the `matchMedia` resolution watcher (202–211). The watcher is removed in `destroy()` only for the currently armed query.
- The backing size is `round(stage CSS rect × dpr)` (421–423). The code **does not use `devicePixelContentBoxSize`**, so at fractional DPR (2.5, 2.625, or browser zoom) the backing store can be off by one device pixel from the real box. The compositor then rescales the canvas, which can blur it slightly. Using `devicePixelContentBoxSize` where available is a possible improvement. It changes `W,H` in `data-view`; devices.spec allows ±1 against `clientWidth*dpr`.
- `ResizeObserver` observes the **stage** (199), and the callback draws synchronously (449) **in the same frame**. A GPU backend must be able to resize and render synchronously in the RO callback. WebGL2 can. With WebGPU, the context must be reconfigured, a new `getCurrentTexture()` taken and the work submitted in the callback. A deferred or async first frame after resize shows a cleared (black or transparent) canvas for one frame.
- `getBoundingClientRect()` runs on the canvas for **every** `toDoc`/`toClient` call, including every coalesced pointer sample, host `documentToClient` calls, and the overlay adapter's `documentToClient`. This is input cost, not render cost. A cached rect, invalidated by RO and scroll, is an optional later optimization; the transform must stay exact under page scroll.

---

## 5. The unit-test environment

**Correction to the brief.** Vitest does **not** run in happy-dom. `vitest.config.ts` sets `environment: "node"`. `happy-dom@^21.0.4` is in `devDependencies` (package.json:75), but no test, script or config uses it; it appears only in `package-lock.json` and `docs/research/dependency-licenses.md`.

What runs in unit tests today:

- **No viewport code executes.** `Viewport` is never constructed, and `requestAnimationFrame`, `ResizeObserver`, `matchMedia`, `ImageData` and `HTMLCanvasElement` do not exist in Node.
- **Viewport modules are evaluated.** `iteration6.test.ts` imports `workspace.ts`, which imports `viewport.ts`, `fit.ts` and `transparency.ts`. These evaluate at module scope with no DOM. Today that is safe because `viewport.ts` only declares `LEVELS` and classes.
- The host-controller tests use `FakeViewport` (zoom 8, no pan, no-op `invalidate`, `request` and `addOverlay`).

What a backend abstraction must provide so unit tests keep running:

1. **Import safety.** No top-level references to `GPUTextureUsage`, `GPUBufferUsage`, `WebGL2RenderingContext`, `navigator.gpu`, `document`, `ImageData` or `OffscreenCanvas` in any module that `viewport.ts` imports statically. Load GPU backends through dynamic `import()`. That also keeps the mount chunk inside the 65 KiB gzip budget (`scripts/size-check.mjs:2–4`), which currently enforces only that the GIF encoder, the Aseprite codec and blend modes are lazy.
2. **A pure "frame plan".** The render inputs (view transform, checker geometry, grid line positions, edge rect, ruler layout, dirty rects, overlay order) should be computed by pure functions from the view, document and theme state. Unit tests can then assert them in Node, which no unit test can do today.
3. **A null or recording backend** that implements the `RenderBackend` interface without a DOM. It records the calls (`uploadRect`, `drawFrame(plan)`), so unit tests can cover draw order, invalidation (a dirty rect versus a full redraw, playCache hits, and onion rebuilds on frame, clip or display changes) and display-picture validation. Only add `happy-dom` to a test file if the input layer needs DOM events. happy-dom has no canvas, so even then the recording backend is required.
4. **A typed port for the controller.** Define `ViewportPort` (the surface listed in §2.1) and make both `Viewport` and `FakeViewport` implement it, so drift is caught by `npm run typecheck`. Today the cast at `host-fixture.ts:125` hides any mismatch.

---

## 6. Coupling hazards and invariants to preserve

### 6.1 Hazards

- **H1. Canvas element identity.** One `<canvas>` (`workspace.ts:432`) is at the same time the focus target (`tabindex=0`), the a11y node (`role=application`, the size-bearing `aria-label`), the input target for every pointer and wheel listener and pointer capture, the CSS cursor host (`workspace.ts:1774`), the `:focus-visible` ring (`styles.ts:284`), the `data-view` carrier, the `getBoundingClientRect` source for every coordinate transform, the overlay context owner (`ctx.canvas`), and `event.target` in the workspace's touch click guard (1255–1268). **It must stay a `<canvas>`, it must stay first under `.stage`, and it must be the topmost hit target.** A GPU canvas must be inserted *after* it in DOM order, with `pointer-events: none`, `aria-hidden="true"`, no `tabindex` and no role, and placed *under* it with an explicit `z-index` (the CSS rule `.stage canvas` at `styles.ts:283` applies to both). The `.start-hint` and `.drop` siblings must still paint above both canvases.
- **H2. Pixel-probe tests read `getContext("2d")` on the screen canvas** (§3.1). On a GPU canvas they throw, and on a split DOM they read transparency. They need a backend-neutral readback, or a pinned 2D backend for those specs.
- **H3. The overlay `ctx` is a real 2D context with the artwork underneath.** The type allows `getImageData`, destination-reading composite modes, filters and `ctx.canvas`. A split changes all of them. PixelDoll does not use them, but third-party hosts might. The docs (host-controller.md:15, 210, 224 and public-api.md:228) need to state that overlays compose over the artwork as a separate layer.
- **H4. The overlay isolation mechanism patches the context object** (`viewport.ts:838–849, 859–860`). It requires a real `CanvasRenderingContext2D` that allows own-property shadowing of `save` and `restore`. An `OffscreenCanvasRenderingContext2D` in a worker is ruled out, both by the type and by the synchronous contract. Isolation also relies on the outer `save()` to reset composite, filter, shadow and font state. With a dedicated overlay canvas, Pixiful must clear it (`clearRect` with an identity transform) each frame, because it is no longer `alpha:false` and painted over by the bed.
- **H5. Exact screen colors depend on the blit.** Tests assert byte-exact opaque colors on screen ([51,102,204], [46,158,107], [47,86,168]) and byte-exact checker colors. The GPU path must therefore:
  - upload straight RGBA with **no premultiplication** (`UNPACK_PREMULTIPLY_ALPHA_WEBGL=false`; WebGPU `writeTexture` of raw bytes) and **no color-space conversion** (`UNPACK_COLORSPACE_CONVERSION_WEBGL=NONE`);
  - use an `rgba8unorm` texture (**not `-srgb`**) with `texelFetch`/`textureLoad` and nearest sampling;
  - render to an sRGB canvas (`colorSpace: "srgb"`, not display-p3);
  - blend in a way that leaves opaque pixels bit-exact.

  Translucent pixels over the checker may differ by ±1 from Canvas 2D, and no test pins those. ADR-0003's exactness argument is about the **JS compositor**; keep it, and use the GPU only for display.
- **H6. Fractional zoom pixel mapping.** At exact fit, Canvas 2D decides which source texel each device pixel shows. A GPU shader decides that explicitly. Use the **same formula as hit testing**, `floor((devicePx + 0.5 - panX) / zoom)`, so what is under the pointer is what gets painted (host-controller.md:65). The probes sample at `floor(panX + (x+0.5)*zoom)`, which is safely inside the pixel either way. The grid probe samples `floor(panX + x*zoom)` and expects the line there, so a GPU grid must cover that device column.
- **H7. The first frame after a resize must be painted in the same callback** (`viewport.ts:444–450`). Resizing a WebGL canvas clears it; resizing a WebGPU canvas needs a reconfigure. Under `preserveDrawingBuffer:false` there is no prior content, so a missed frame flashes.
- **H8. Redrawing everything on every request.** Hover, the ant tick, `invalidateOverlays()` and the cursor all repaint the shadow, checker and artwork. A split backend should redraw only the 2D layer for `overlay`, `state` and ant events. Watch out: the **cursor depends on the artwork** only through `editor.hover`, but the **selection and overhang** depend on floating state. Overlays must still redraw after a display change, because PixelDoll calls `invalidateOverlays()` after `setDisplay`.
- **H9. Theme staleness** (§4.1). Caching tokens per theme epoch breaks host style overrides and contrast-preference changes unless they are re-read.
- **H10. `FakeViewport` drift** (§3.6, §5): the cast hides any interface change.
- **H11. Display picture semantics.** `render()` output is validated against the document size (339–341). It replaces the composite **only on a full redraw** (683), is **straight alpha**, and is re-rendered on every invalidate while a display is set. Onion skin is off while a display is set (721), and so are play caches (`setDisplay` clears them).
- **H12. `sampleDisplay` lives on the viewport** but serves the workspace filmstrip and never touches a canvas. Moving the renderer must not strand it: move it with the display source state into the non-rendering part.
- **H13. Headless CI backends.** The e2e suites run Chromium, Firefox and WebKit headless (`playwright.config.ts:24–28`). WebGPU is usually unavailable headless, and WebGL availability and rasterization vary (SwiftShader and others). Backend selection must be **forceable** (an internal option, URL flag or test hook), so every suite can pin the 2D backend and a dedicated suite can exercise each GPU backend where it is available.
- **H14. SSR and Node import** (§5, item 1). `element.ts` is SSR-safe by design (line 23), and unit tests evaluate `viewport.ts`.
- **H15. Context loss.** A WebGL or WebGPU device loss must fall back to, or rebuild from, the JS composite. The `PixelBuffer` stays the source of truth, so a full re-upload is enough. Canvas 2D has no equivalent failure mode today.
- **H16. Small inconsistencies to keep or fix deliberately.** The ant interval is 240 ms against a "120 ms" comment. `stage.dataset.cursor` is written but read by nothing. `drawOverlays` resets only the transform, alpha and dash, not the composite operation.

### 6.2 Invariants the new renderer must preserve

1. **Exact colors.** On-screen opaque artwork and host-display pixels are byte-identical to `doc.composite` and `DisplaySource.render` output, and therefore to the export. Checker colors equal the CSS tokens exactly as Canvas 2D paints them.
2. **One transform.** Artwork, overlays (`documentToCanvas`), hit testing (`toDoc`) and `documentToClient` all use `panX = round(originX)`, `panY = round(originY)` and `zoom`, in device px.
3. **Uniform pixels at integer zoom.** At `LEVELS` and whole-pixel fit, every document pixel covers exactly `zoom` device pixels, and pan is rounded to device pixels. At fractional fit, use nearest mapping consistent with hit testing.
4. **Draw order:** bed → shadow → checker → onion (under) → artwork → grid → edge hairline → floating overhang → selection ants → mirror axes → **host overlays** (ascending `order`, then registration) → tool cursor → rulers → ruler corner. The documented part is "after the selection outline and before the tool cursor"; rulers covering overlays and the cursor is current behavior.
5. **Overlay isolation:** each overlay starts with an identity device-pixel transform, `globalAlpha` 1 and no dash. Unmatched `save()` calls are unwound. A throw is reported through `onHostError` and never breaks the frame. Nothing leaks into later drawing.
6. **Overlay context contract:** `ctx` is a `CanvasRenderingContext2D` whose canvas is `width×height` device pixels, the same as the artwork canvas.
7. **The checker** is anchored to the document origin, its cells are whole document pixels (`checkerStep`, minimum 8 CSS px), it is visible only under the artwork, and it is independent of the grid.
8. **The grid** appears only when `grid && zoom >= 6*max(1, dpr*0.75)`, as 1-device-px lines inside the artwork.
9. **The ants** step every 240 ms between two dash phases, are off under `prefers-reduced-motion: reduce`, and run only while a selection exists.
10. **No blank frame on resize.** The backing store is `round(cssBox*dpr)`, and the repaint happens in the same callback.
11. **The DOM contract.** `.stage canvas` (first) has `data-view="panX,panY,zoom,dpr,W,H"` matching its backing size, written on every draw. `stage` has `--pixiful-art-x`, `--pixiful-art-bottom` and `data-art-room`. There is exactly one `role="application"`. The focusable canvas is the topmost hit target.
12. **Onion skin** sits under the frame at alphas .24 and .12, is off during playback and with a host display, and follows clip neighbours.
13. **Playback cache** stays within 64 MiB, is cleared by any pixel or history change or a display change, and never shows a stale frame.
14. **Theme changes** take effect on the next frame after a theme attribute change, backdrop change, `prefers-color-scheme` change or `refreshTheme()`.
15. **Host pictures and overlays never reach exports**, `readCel`, `capture` or thumbnails (other than the `sampleDisplay` filmstrip path, by design).

---

## 7. Proposed seam

### 7.1 Split `Viewport` into four parts

```
Viewport (façade; keeps today's public methods for workspace and controller: ViewportPort)
 ├─ ViewModel        zoom/origin/dpr, fit/refit/center/setZoom/panBy/getView/setView, toDoc/toClient,
 │                   room()/roomBelow(): pure + fit.ts; no canvas
 ├─ ViewportInput    bindInput, pinch/pan/multi-tap/pen/palm rejection, host gesture routing,
 │                   pendingTap, cancelRasterGesture; listens on the focus canvas (unchanged element)
 ├─ FrameSource      dirty-rect union, updateComposite policy (display vs composite vs playCache),
 │                   onion neighbour list, displayPicture validation, sampleDisplay; owns the JS
 │                   PixelBuffer (source of truth)
 └─ RenderBackend    everything that touches pixels on screen (below)
```

`Viewport` keeps the rAF scheduler, the editor event subscriptions, the DPR and RO watchers, the DOM side effects (`data-view`, `--pixiful-art-*`, `data-art-room`) and the per-frame theme snapshot. It then calls the backend with a pure `FramePlan`.

### 7.2 `RenderBackend`: what it must cover

```ts
interface ThemeColors { bed; checkA; checkB; shadow; grid; edge; accent; ruler: {...}; font: string } // resolved RGBA + strings
interface FramePlan {
  width: number; height: number; dpr: number;           // device px backing size
  zoom: number; panX: number; panY: number;             // rounded pan
  doc: { width: number; height: number };
  checkerCell: number;                                  // device px
  grid: boolean; theme: ThemeColors;
  onion: boolean;                                       // draw onion texture under the frame
  overhang: { x: number; y: number; w: number; h: number } | null; // texture region to draw at .5 alpha
}
interface RenderBackend {
  readonly kind: "webgpu" | "webgl2" | "canvas2d" | "null";
  /** Size both layers in the same task; must allow a synchronous draw right after. */
  resize(width: number, height: number): void;
  /** Artwork texture management (straight RGBA, no premultiply, no color conversion). */
  allocArtwork(width: number, height: number): void;
  uploadArtwork(bytes: Uint8ClampedArray, rect: Rect | null): void;
  setOnion(layers: ReadonlyArray<{ bytes: Uint8ClampedArray; alpha: number }> | null): void;
  /** Optional play-cache: keep/recall a frame texture by id within a byte budget. */
  cacheFrame?(id: string): void; useCachedFrame?(id: string): boolean; clearFrameCache?(): void;
  setOverhang(bytes: Uint8ClampedArray | null, width: number, height: number): void;
  /** Pixel layer: bed, shadow, checker, onion, artwork, grid, edge, overhang. */
  drawPixels(plan: FramePlan): void;
  /** Vector layer: a real CanvasRenderingContext2D sized width×height (the focus canvas in split mode,
   *  the same canvas as drawPixels in canvas2d mode). Cleared by the backend in split mode. */
  vectorContext(): CanvasRenderingContext2D;
  /** Test/diagnostic readback of one device pixel of the composited result (pixels + vector). */
  readPixel?(x: number, y: number): Promise<[number, number, number, number]>;
  lost?: (() => void) | null;  // context/device loss → Viewport falls back to canvas2d and re-uploads
  destroy(): void;
}
```

What stays in `Viewport`, or in a shared `vector-layer.ts` that draws into `vectorContext()` with the same code for every backend:

- the selection ants, mirror axes, `drawOverlays` with its save/restore unwinding, the cursor and the rulers, so overlay isolation, ordering and the documented API stay **one implementation**;
- the edge hairline, which can also be drawn here;
- the DOM side effects, the theme snapshot and color resolution, the scheduler, the event routing, input and the view model.

With Canvas 2D, `drawPixels` and `vectorContext()` share the one `alpha:false` canvas, and nothing changes in the DOM. With WebGPU or WebGL2, the backend inserts its own canvas **after** the focus canvas (H1) under `.stage`, with `pointer-events:none`, `aria-hidden`, a lower `z-index` and the same CSS box. The focus canvas becomes an `alpha:true` 2D overlay. Redraws are split into two dirty flags: **pixels dirty** (upload, view change, theme, resize, grid toggle, onion, display) and **vector dirty** (hover, state, ants, overlays, selection), so an ant tick no longer re-blits the artwork.

### 7.3 Tests: what must pass unchanged, and what needs updating

**Must pass unchanged with every backend**, given invariant 11 and the H1 DOM layout:

- every `data-view` reader (§3.2)
- every focus, `getByRole("application")` and `elementFromPoint` test (§3.3)
- every export, thumbnail and preview probe (§3.5)
- the screenshots (§3.4)
- `test/unit/*` (with `FakeViewport` typed against `ViewportPort`)
- `fit.test.ts`
- `devices.spec.ts` `settle`

**Pass unchanged only on the Canvas 2D backend.** These need a backend-neutral readback before they can cover GPU backends:

- canvas-view.spec.ts `sampleDoc`/`sampleEdge` (four tests: 56, 78, 116, 985)
- host.spec.ts `screenPixel` (226, 583)
- iteration6.spec.ts onion `screen` (258)

Recommended update: replace the inline `getContext("2d").getImageData` with one helper in `test/e2e/helpers.ts`. It should use either:

- (a) an internal, non-public test hook backed by `RenderBackend.readPixel` (WebGL2 `readPixels` right after the draw, or WebGPU `copyTextureToBuffer` of a 1×1 region, composited with the vector layer), or
- (b) `page.screenshot({ clip })` at the device-pixel location. That is backend-agnostic, but exact sRGB bytes in screenshots differ across Firefox and WebKit headless, so verify it before relying on it for exact-color assertions.

Keep the assertions themselves: exact checker colors, exact opaque artwork and display colors, grid visibility at `floor(panX + x*zoom)`, onion ghost versus exact painted color, and overlay isolation. Host.spec:583 should additionally assert, through a recording or 2D backend, that a later overlay or the cursor is not clipped, because in a split layout the artwork can no longer show leaked state.

**New tests worth adding** (they belong to the refactor, not to this audit):

- a backend-forcing option for e2e (Canvas 2D for the existing suites, a GPU project where available)
- a unit test of the `FramePlan` math (checker cell, grid columns, pan rounding, dirty-rect union)
- a recording-backend unit test of the draw order and invalidation policy (pixels dirty versus vector dirty)
- an e2e test that overlay order and isolation hold in split mode
- an e2e context-loss fallback test (`WEBGL_lose_context`)
- a PixelDoll smoke test through `test/integration` (`hosts.spec.ts`)

**Docs to update when the refactor lands:** ADR-0003 (a superseding ADR), `architecture.md:58–65`, `host-controller.md:15, 210, 224` (overlays become a separate layer over the artwork; reading or blending against artwork pixels is not supported), `public-api.md:228`, and `known-issues.md` for any accepted ±1 translucent difference or headless GPU limits.

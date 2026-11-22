# Iteration 3 — research and red team

**Role:** research / red team · **Reviewed:** the production build served at 4403, built **2026-11-22 11:50** from `0bae4a5` + `c084f48` (Chromium 159 / Playwright 1.65, Windows, DPR 1). **Re-verified:** 2026-11-22 11:52, after two concurrent passes changed the app mid-review.

> The app moved while I was auditing it. The first pass at 11:25 measured 42 px tools, a hidden colour well at 320 and a shortcut sheet that opened at the end; the 11:43 build fixed those. This report only keeps findings that still reproduce on the current build. Fixed items are listed below so they are not re-litigated. The repository was not modified outside `research-cache/research/` and `docs/iterations/iteration-3/`.

## Verified fixed during this review (do not redo)

- Coarse-pointer **dock tools** are now **44×44**, not 42; the 320 embed keeps all seven tools and the colour well reachable (`styles.ts` coarse block; 11:50 build). Dialog presets and anchor cells were not covered (MUST 10).
- The colour well moves into the trailing bar below 640 px, so the 320 dock no longer loses it.
- The Keyboard shortcuts sheet opens at `scrollTop 0` and the menu shortcut captions now pass contrast. It still collapses to one column (NICE 3).
- axe-core reports **0 violations** on first run, Layers, Export, the phone document menu and the phone colour picker (WCAG 2.2 AA tags).
- Layers selection is tonal instead of a saturated fill; forced-colours and increased-contrast modes exist; the standalone suppresses the duplicate “Download project file” and scopes recovery to a document.

## Method

- **Desktop:** Chromium 159 at 1440×900 and 940×740, system light and forced dark, blank 32×32 and 2-frame documents. States: first run, Export, New sprite, Layers, colour popover, Keyboard shortcuts, rename with a 60-character title.
- **Touch:** 393×852 (`hasTouch`, `isMobile`) and a `<pixel-editor>` placed in a host page at 480×400 and 320×320; pinch and two-finger pan through CDP.
- **Automated:** axe-core 4.14 (`wcag2a/aa`, `wcag21a/aa`, `wcag22aa`) in five states; DOM measurements for every claim; Playwright screenshots in `docs/iterations/iteration-3/shots/research/`.
- **Online:** current sources read 2026-11-22; dates and URLs in [Sources](#sources). Desk research plus a hands-on audit; no interviews, no screen-reader session, no pen hardware.
- **Out of scope:** painting performance, engine correctness, native screen-reader output. Those belong to the other roles.

## The short version

1. **Export still opens at 8×** — a 32×32 sprite becomes 256×256 by default — with no numeric field and no visible Cancel. The API default is 1×, so the two surfaces disagree.
2. **Tab still leaves an in-editor dialog for the host page.** The scrim blocks the pointer, not the keyboard; `aria-modal` and a focus trap are missing.
3. **The Layers panel still has no close control** (header: add, duplicate, more). On a 480×400 embed it covers the art with no obvious way out except the far-away toggle or Escape.
4. **First run still has no cue**, and the colour well still reads as a black dot/moon — worse in light mode, where the white secondary disappears into the white rail. On compact widths it now sits in the top bar next to Layers, where it reads like a record button.
5. **Symmetry/mirror drawing is still absent**, though every comparable 2026 editor ships it. Palette lock and tiled preview are the next two gaps.
6. **The phone layout still saves, not exports**: the trailing bar is Colour · Layers · Save; Export, Animate and Redo are removed and the document trigger is a file-plus glyph.
7. **The embed contract still over-promises**: `chrome="none"` says “drive it with the API” but there are no tool/colour setters, and CORS is still undocumented. Changing `theme` after mount also leaves the canvas in the old theme until a resize.
8. **The compact options capsule turns “Pixel-perfect” into an unlabeled icon** (a pale-blue circle with an arc glyph). Desktop keeps the label; touch users get no tooltip, so the only advanced option is cryptic.
9. **New sprite and Canvas size still miss 44 px on touch**: presets are 44×28 and the nine anchor cells are 26×26 (`shots/research/34-phone-new-dialog.png`, `35-phone-canvas-dialog.png`).

## What pixel artists need in 2026 — and where we stand

The bar has moved: free browser editors now ship mirror drawing, tile preview, Lospec palette import and recent colours; a game-dev checklist expects onion skin, palette locking, sprite-sheet metadata and pixel-perfect tools. Aseprite’s own tracker still has open requests for symmetry, palette storage and eyedropper scoping.

| Capability | Ours | 2026 norm | Verdict |
|---|---|---|---|
| Pencil / eraser / fill / picker / shapes / select / move | Yes | Yes | Strong |
| Right-click paints the second colour | **Yes, verified** (primary `#14121c` at (10,10), secondary white at (12,10)) | Aseprite, Pixelorama, KistePix | Strong |
| Pixel-perfect freehand | Yes, **on by default** | Aseprite per-tool, default algorithm 0 | Right feature, contested default |
| Symmetry / mirror | **No** | GameShipKit, SpritePilot, KistePix and Pixel Studio all ship it; Aseprite has it | **Missing** |
| Tiled preview | **No** | GameShipKit; Aseprite Tiled Mode | **Missing** |
| Palette import/export `.hex`/`.gpl`, palette from image | Yes (under the palette “…” menu) | Lospec-driven workflow | Strong, under-surfaced |
| Palette lock / snap to palette | **No** | Procreate is criticised for it; game-dev checklists require it | **Missing** |
| Recent colours | **No** | SpritePilot keeps 16; Piskel/Pixelorama auto-palettes | Missing convenience |
| Layers, rename, reorder, opacity, lock, merge | Yes | Yes | Strong |
| Frames, duration, playback, onion skin | Yes | Yes | Strong |
| Sprite sheet export + JSON metadata | PNG only | Aseprite exports both; game-dev checklists ask for JSON | Partial |
| Frame tags (idle/walk/attack) | No | Aseprite | Out of scope |
| Reference/trace image | No | Common in tile editors | Defer |
| Dither/shading inks | No | Aseprite shading ink, GameShipKit dither | Defer (adds UI) |
| Nearest-neighbour at integer scale | Yes | Required | Strong |
| Native project file + browser recovery | Yes, document-scoped since 11:43 | Above average for web | Strong |

**Add next:** symmetry → palette lock → tiled preview. **Do not add yet:** filters, effects, tilemap layers, text, AI, reference overlay, custom brushes. They break “fewer, better” and none is needed to finish a sprite.

## What embed developers need — and where we stand

Current embed pain is consistent: bundle weight, framework coupling, image quality, CORS, and save/dirty state.

- **TUI Image Editor is archived** (2026-09-02), still recommended in comparisons and still unfixed.
- **Filerobot** is 331 KB gzip, needs React 19 + Konva + styled-components in v5 beta, has an open “image quality is terrible” issue since 2024, a 2026 low-`savingPixelRatio` blur bug, and open CORS failures. Nextcloud’s viewer hit a 2026 bug where a successful save still asks “Discard changes?”.
- **Pintura** is 218 KB, starts at €169/year, and is photo-first.
- **TUI** 195 KB, **Polotno** 914 KB, **CE.SDK** 764 KB + 8.2 MB assets. The tested photo editors open in 0.30–3.3 s.

Our 2.3 KB entry + 38 KB editor, zero runtime dependencies, Shadow DOM isolation, SSR-safe import, host-local dialogs, lazy GIF encoding and MIT licence are a real differentiator (5–9× smaller than the tested alternatives). The contract gaps:

| Embed need | Ours | Evidence |
|---|---|---|
| Small, lazy bundle | **2.3 KB + 38 KB** | README; Orshot comparison |
| No React/version coupling | **Yes** | Web component, zero deps |
| SSR-safe import | **Yes** | `SSRSafeHTMLElement`, docs |
| Styling isolation | **Yes, Shadow DOM** | Docs |
| Pixel-exact output | **Yes** | Nearest neighbour, integer scale; API default 1× |
| Host owns storage | **Yes** | `onSave`, `getProject`, `waitUntil` |
| CORS guidance | **No** | Embedding guide mentions CSP only |
| API control for custom chrome | **No** | `chrome="none"` says “drive it with the API”; methods are only `open/loadProject/newDocument/exportImage/getProject/save/markSaved/undo/redo/focus` |
| Focus containment | **No** | Tab leaves an in-editor dialog |
| Scaled output in `onSave` | **No** (native 1×) | Hosts must call `exportImage({scale})` |
| Runtime theme change | **Broken** | Canvas keeps the old matte until resize |
| Tool subset / i18n | **No** | Only `full/minimal/none` |

## Apple conventions still missed

Checked against `docs/research/apple-design-research.md` (HIG Toolbars, Materials, Popovers, Accessibility, Keyboards):

- **One prominent action, on the trailing side.** Standalone’s filled primary is **Save**; the outcome — **Export** — is plain and, at compact sizes, hidden. This also contradicts the iteration-2 decision table (“Export… is the one filled primary action”).
- **Popovers are for regular widths; phones use sheets.** The colour picker is a 305×692 popover at 393 px, overlaps the options capsule (y=718–760 on a 760 bottom), has no title, no scrim and no close.
- **Modal means modal.** A dialog that dims the editor must contain focus. Ours does not.
- **Tooltips.** HIG tooltips carry the shortcut; our icon-only rail and the compact Pixel-perfect toggle rely on native `title` (slow on desktop, absent on touch).
- **The document, not the app, is the title.** The browser tab stays “Pixel Editor”; the document name never reaches it.
- **Sheets have visible exits.** Layers has no close; the colour popover has no Done.

## Red-team of the team’s assumptions

| Assumption | Verdict | Evidence |
|---|---|---|
| “A blank canvas with no instructions is intuitive.” | **False for first-timers.** | `shots/research/01-first-run.png`: a dense checker field, no “draw” cue; the only visible colour control is a black dot. The “Drop an image…” hint stays `display:none` until a drag (`styles.ts` `.stage.dragging .drop`). |
| “320×320 is a supported embed size.” | **Now reachable, but not to spec.** | All seven tools and the well are inside the host, but the dock is 314 px wide at x=123–437 in a 320 host: a **3 px** edge, not the 12 px rhythm. `shots/research/18-embed-320x320.png`. |
| “Coarse pointers get 44 px targets.” | **Half fixed.** | 393×852: seven dock tools at 44×44 and the well at 44×44. But New sprite presets are **44×28** and Canvas-size anchors **26×26** on touch (measured). |
| “8× is a friendly default for sharing.” | **Wrong for the core audience.** | A 32×32 sprite exports as 256×256 (`shots/research/05-export.png`); the API defaults to 1×. Game/sprite workflows need native pixels. |
| “Save should be the primary action.” | **Wrong outcome.** | Standalone Save writes a `.pxproj`; recovery already protects the work. On phones it is the only visible action. Pixel artists leave with a PNG. |
| “Pixel-perfect on by default is the pro choice.” | **Contested.** | Aseprite’s API defaults `freehandAlgorithm` to 0 and the checkbox is per tool; artists in the Sep 2025 r/aseprite thread split evenly. It silently removes deliberate corner pixels. |
| “The shortcut sheet is the help surface.” | **Improved, still incomplete.** | Opens at the top now, but it is one 1456 px column in a 876 px dialog; the Close button and View/Animation/File groups are below the fold. `shots/research/30-shortcuts-on-open.png`. |
| “Panels are dismissible.” | **Weak.** | Layers has no close control; the canvas does not close it; the toggle or Escape are the only exits. |
| “`chrome="none"` lets hosts build their own chrome.” | **Not yet.** | `docs/architecture/public-api.md:52`, but no `setTool`, `setColor`, `setSize`, `addLayer` or frame methods. |
| “One popover is enough on compact.” | **Convention violation.** | HIG says sheets at phone width; our picker overlaps the dock/options (`shots/research/17-phone-colour.png`). |
| “The toolset is sufficient for working artists.” | **Missing table stakes.** | No symmetry, palette lock or tiled preview; all standard in 2026 peers. |
| “The compact document button is discoverable.” | **It reads as New.** | At ≤440 px the trigger is the vendored `file` glyph with **plus** paths (`src/ui/icons.ts:67`). `shots/research/13-phone-initial.png`. |
| “Theme is just CSS.” | **False.** | Changing `theme` after mount updates the chrome but leaves the canvas light until a resize: canvas pixel `[236,236,240]` with `--pe-matte #161618`; after resize `[22,22,24]`. `shots/research/01-first-run-dark.png`. |

---

## Ranked findings

### MUST 1 — Export still defaults to 8× and has no numeric scale, preview or Cancel
**Evidence.** A new 32×32 document opens Export at `8× · 256×256px` (`shots/research/05-export.png`), hard-coded by `workspace.ts:1669` (`doc.width <= 64 ? 8 : …`). The only control is a 120 px range; the output line is not editable. The actions are “Copy image” and “Download”; there is no Cancel or close, only Escape. The API default is 1× (`workspace.ts` `exportImage`), so the UI and API disagree.

**Fix.** `src/ui/workspace.ts`:
- `value: 1` for PNG and sprite sheet; remember the last scale per format in memory. For multi-frame GIF keep 1× unless the user chooses otherwise.
- Add a 56 px number input beside the range, bound both ways, `aria-label="Scale factor"`, 1–max.
- Add preset chips `1× 2× 4× 8×` (28 px capsules) and keep the live output line.
- Add `Cancel` to the actions array (left of Copy/Download) and a close X in the title row.
- Add a test that a 32×32 PNG at default downloads a 32×32 image.

### MUST 2 — Keyboard focus still escapes modal dialogs to the host page
**Evidence.** With a focusable host link outside the editor, open Export and press Tab from the primary action: focus goes `Download → #hostlink → BODY` (reproduced on the 11:50 build). The dialog is created with `show()` and only the editor’s own children become `inert`; the host page is deliberately not inert. The scrim stops the pointer but not the keyboard, breaking focus containment for embeds.

**Fix.** In `dialog()` (`workspace.ts:1499`):
- Set `aria-modal="true"` and `aria-labelledby` pointing at the `h2`.
- Trap Tab/Shift+Tab among the dialog’s focusable elements; add a `focusin` guard that pulls focus back.
- Keep the host page un-inert (current design intent); release the trap on `close` and restore the invoker.
- Add a Playwright test with a host element that tabs 10 times and asserts focus never leaves the dialog.

### MUST 3 — The Layers panel has no close control
**Evidence.** The panel header contains only “New layer”, “Duplicate layer” and “Layer actions” (measured). Clicking the canvas or drawing leaves the panel open. On a 480×400 host the panel covers the artwork; the only exits are re-finding the toolbar toggle or pressing Escape (`shots/research/19-embed-480-layers.png`). The toggle’s pressed state is now styled, but that does not help a first-timer who is looking at the panel.

**Fix.** Append `iconBtn("close", "Close layers", "Close", () => this.toggleLayers(false))` to the panel header after “…” (44 px coarse). Optionally close the panel on a canvas pointerdown at host widths < 640 only; keep it persistent on desktop. Add a regression test that opens Layers at 320, 480 and 1440 and finds a visible close control.

### MUST 4 — First run gives no cue, and the colour well does not read as colour
**Evidence.** `shots/research/01-first-run.png`: a 640×640 checker field with no draw affordance; the `.drop` hint is hidden until a drag. The well is a 40 px button with a 26 px primary and 22 px secondary (`styles.ts:289-292`). In light mode the primary is a black dot with a 1 px inset ring and the **white secondary disappears into the white rail**; in dark mode the white secondary reads as a crescent moon. On phones the well is now in the trailing bar next to Layers, where it looks like a record button (`shots/research/13-phone-initial.png`).

**Fix.**
- Add a pointer-transparent `.start-hint` on a blank document: `Draw to start` (13/18, 600, `--pe-label`) + `or drop an image` (12/16, `--pe-label-2`) on an opaque Studio surface (8 px radius, 6×10 padding). Remove it on the first in-bounds stroke or load; do not restore on undo.
- Replace the overlapping-circle well with a **two-swatch split**: a 38×38 button containing two 16×16 rounded squares (primary left/top, secondary right/bottom) and a 1 px outer ring that is visible in both themes. Keep the full `aria-label` and add a visible hover/focus tooltip “Primary #14121c · Secondary #ffffff”.
- Keep the well in the tool rail at ≥640 (next to the tools); on compact it may stay in the trailing bar, but give it a 12 px gap and a small “Colour” label or a chevron so it reads as a picker, not a record button.

### MUST 5 — Symmetry / mirror drawing is missing
**Evidence.** No mirror state in the editor or viewport. The 2026 editors we checked all ship it: GameShipKit lists mirror drawing, SpritePilot has H/V and 4-way, KistePix calls it “Fold”, Pixel Studio has X/Y/X+Y, and Aseprite has it (its tracker still has open symmetry requests in 2026). It is the standard way to draw faces, characters, weapons and icons; without it artists draw one half, duplicate, flip and merge — four steps and a layer cleanup.

**Fix.** Add `mirror: "none" | "h" | "v" | "both"` to editor settings; mirror each painted point and shape preview across the document axis in `editor.ts`/`viewport.ts`; draw a 1 px accent axis. Put two 44 px toggles (“Mirror horizontally”, “Mirror vertically”) in the options capsule for pencil/eraser/shape/fill, and a View → Symmetry group with `Shift+S`. Off by default. Do not mirror the move/selection tools in v1.

### MUST 6 — The compact top bar saves instead of exporting, and hides Export, Animate and Redo
**Evidence.** At 393×852 the trailing bar is **Colour · Layers · Save**; `.opt` removes Animate, Export and Redo (`workspace.ts:160-165`; `.app.tight` rule). The lead is the document glyph + Undo (Redo hidden). Save is the filled primary and writes a `.pxproj`. The document trigger is a page **with a plus** (`icons.ts:67`), which reads “new file”. A phone artist who finishes a sprite sees no export and no animation entry point.

**Fix.**
- Add `saveButton?: boolean` to `PixelEditorOptions` (default `!!onSave`). In `workspace.ts:150-165` use `const showSave = this.opts.saveButton !== false && hostSaves`; base the Export `.primary`/`.opt` classes on `showSave`, not `hostSaves`.
- In `app/main.ts` pass `saveButton: false`; keep `onSave` so ⌘S and the Document-menu Save still write the project. The toolbar becomes **Layers · Animate · Export…**, with **Export** as the single filled action.
- Do not add `.opt` to Redo when the lead fits. With Save gone, 393 fits the well, Layers, Animate, Export and both history buttons; at 320 Layers, Export, Redo and the well fit, so keep Animate in the labelled Document menu instead of hiding all three.
- Replace the compact document glyph with a plain document/chevron icon (remove the plus paths or add a `document` glyph).
- Tests at 320, 393 and 480: Export, Animate, Redo and the well are inside the host and Export is the only `.primary`.

### MUST 7 — The embed contract still over-promises `chrome:"none"`, and CORS is undocumented
**Evidence.** `docs/architecture/public-api.md:52` says `none` is “canvas only — drive it with the API”. The element exposes only `open`, `loadProject`, `newDocument`, `exportImage`, `getProject`, `save`, `markSaved`, `undo`, `redo`, `focus` — no `setTool`, `setColor`, `setBrushSize`, `addLayer` or frame control. The embedding guide documents CSP but never CORS; Filerobot’s long-open CORS issue and IMG.LY’s CORS FAQ show this is the first wall developers hit. Our error is the generic “Could not open the image.”

**Fix.**
- Either add `setTool(id)`, `setColor(hex, "primary" | "secondary")`, `setBrushSize(n)`, `getState()` and document them with `chrome:"none"`; or remove the “drive it with the API” claim and describe `none` as display/export only.
- Add a CORS section to `docs/guides/embedding.md` and the API table: remote `src`/`open(url)` is fetched and decoded, so the server must send `Access-Control-Allow-Origin`; otherwise pass a `Blob`/`File`.
- In the image-open catch, detect `http(s)` URLs and append “The image server must allow cross-origin access (CORS). Try uploading the file instead.”
- Reconcile the export range: docs say 1–64, the UI exposes 1–16. State one range or expose 64 when memory allows.

### MUST 8 — Changing `theme` after mount leaves the canvas in the old theme
**Evidence.** On a light page, set `theme="dark"` after ready: the chrome turns dark (`--pe-matte #161618`, `.app` background `rgb(22,22,24)`) but the canvas matte stays light (`[236,236,240]` at (10,350)). A resize repaints it dark (`[22,22,24]`). `observedAttributes` includes `theme`, but `attributeChangedCallback` ignores it (`element.ts:15, 113-121`), and the viewport caches the matte/checker. `shots/research/01-first-run-dark.png` shows dark chrome over a light canvas. This affects any host that switches theme at runtime, and the docs advertise the attribute.

**Fix.** In `element.ts` `attributeChangedCallback`, handle `theme` by calling a new `ws.refreshTheme()` that (a) re-reads `--pe-matte`, `--pe-check-a/b`, `--pe-mark` from `getComputedStyle(this.host)`, (b) invalidates the full viewport (`viewport.invalidate(null)`), and (c) re-renders thumbnails. Add a test: set the attribute after `ready`, wait one frame, assert the canvas corner pixel matches the matte in both directions.

### MUST 9 — “Pixel-perfect” becomes an unlabeled icon on compact widths
**Evidence.** At ≤640 px `button.toggle .label-text { display:none }`; the option is a 44 px pale-blue circle with an arc/`pixelPerfect` glyph at the end of the options capsule (measured [258,724,44,44] at 393; [341,336,44,44] at 320). There is no tooltip on touch, and the icon has no conventional meaning. It is the only advanced option exposed, and it is on by default.

**Fix.** At container widths >360 px, keep the visible label (the options capsule is only 224 px wide; “Pixel-perfect” adds ~80 px and still fits a 369 px host). At ≤360, replace the icon with a 44 px “More tool options” button that opens a labelled menu containing a checkable **Pixel-perfect** row and a one-line explanation. Either default it off (Aseprite parity) or explain it in the row (“Removes doubled corner pixels”); add a custom 300 ms tooltip primitive for all icon-only controls.

### MUST 10 — New sprite and Canvas size still miss 44 px touch targets
**Evidence.** On a 393×852 touch context: New sprite is 345×314 with size presets measuring **44×28** (16²–256²) while the inputs and actions are 44 px (`shots/research/34-phone-new-dialog.png`). Canvas size is 345×330 with nine anchor radios measuring **26×26** (`shots/research/35-phone-canvas-dialog.png`). The anchor labels are “Anchor nw”, “Anchor n”, … — compass abbreviations, not human labels. axe cannot flag target size, and the 21-profile matrix only measures `.float button`, not dialog controls.

**Fix.** In `src/ui/styles.ts`:
```css
@media (pointer: coarse) {
  dialog .presets button { min-height: 44px; padding-inline: 12px; }
  .anchor-grid { grid-template-columns: repeat(3, 44px); gap: 4px; }
  .anchor-grid button { width: 44px; height: 44px; }
}
```
Raise the dialog’s `max-block-size` or let the body scroll; at 393×852 the extra 84 px still fits. Replace the anchor labels with “Top left, Top, Top right, Left, Centre, Right, Bottom left, Bottom, Bottom right” (`aria-label` only; the visual remains a 3×3 grid). Extend the device matrix to measure every dialog control on a coarse context.

## NICE findings

### NICE 1 — Centre the options capsule in the space between the side groups
**Evidence.** At 940 px with a 60-character title, lead `[12,12,285,44]`, trail `[742,12,186,44]`, options `[298,68,345,44]`. The free span is 305–734 (429 px) and the capsule is 345 px, so it fits on the first row, but `layoutChrome()` tests the host-centred rect against the lead group and adds `ctx-below` (`workspace.ts:315-320`). `shots/research/21-long-title-940.png` shows the drop and the 56 px it costs.

**Fix.** Reset `ctx.style.left = "auto"; ctx.style.transform = "none"`; read `lead.right` and `trail.left` in host coordinates; set `ctx.style.left = safeLeft + max(0, (safeWidth - ctx.offsetWidth) / 2)`; add `ctx-below` only when `ctx.scrollWidth > safeWidth - 16`. Test 30/60/100-character titles at 900–1100 px and with host Save/Close buttons.

### NICE 2 — Finish the Export dialog: preview, “Copy frame”, alignment
**Evidence.** Format/Scale/File name end at three different columns (select 621–687, slider 623–743, name 621–909); the output reads `8× · 256×256px` with no space before `px`. “Copy image” copies the **current frame** even when GIF/sheet is selected (`workspace.ts:1691`). There is no output preview.
**Fix.** Use a two-column grid `84px minmax(0,1fr)` with 12 px gaps, 20 px insets, 32 px fields. Label the secondary action **Copy frame** (or **Copy current frame** when >1 frame). Render a 64×64 nearest-neighbour preview of the active frame at the chosen scale. Add a space before `px`.

### NICE 3 — Make the shortcut sheet a true help surface
**Evidence.** It now opens at `scrollTop 0`, but it is a single 1456 px column in an 876 px dialog. The Close button and View/Animation/File are below the fold (`shots/research/30-shortcuts-on-open.png`). The dialog is 460 px wide, not 640: `.scrim > dialog.wide { inline-size: 640px }` is overridden by `dialog { max-width: min(460px, …) }`, so the `columns: 2 230px` rule collapses to one column. There is no gestures group.
**Fix.** Give `.scrim > dialog.wide` its own `max-width: min(640px, calc(100% - 24px))`. Make the sheet body the scroll container with a sticky actions row; force two columns at ≥560 px; add a “Gestures” group (pinch = zoom, two-finger drag = pan); add a visible close X. Show the redo chord consistently (`Ctrl+Shift+Z`, not only `Ctrl+Y`).

### NICE 4 — Add palette lock/snap and recent colours
**Evidence.** Game Design Jar’s 2026 game-dev checklist calls for “lock to palette” drawing; Procreate is criticised for lacking it. We have import/export and palette from image, but any spectrum/hex pick can create an off-palette shade, and editing a swatch does not recolour pixels. The palette “…” actions button is 32×24 at 1440 px (below Apple’s 28 px minimum).
**Fix.** In the palette “…” menu add a checkable **Lock to palette** (off by default): commit new primary/secondary to the nearest palette entry, show a small lock beside “Palette”, keep the full picker for editing a swatch. Add a **Recent** row of the last 8 committed colours, 20 px swatches. Raise `.palette-actions` to 28×28 fine / 44×44 coarse.

### NICE 5 — Cover the tiled/game-dev workflow
**Evidence.** A 2026 browser editor advertises tile preview; Aseprite ships Tiled Mode. The game-dev checklist asks for sprite-sheet export “plus a JSON/XML data file”. We export a single-row sheet PNG with no columns control and no metadata (`workspace.ts` `exportImage`).
**Fix.** View → **Tiled preview** (off by default) drawing a 3×3 ghost of the artboard at 25% opacity, no editing outside. In Export, when format is sprite sheet, add a `Columns` stepper (1–frames) and a `Metadata (.json)` checkbox; download `{image, frameWidth, frameHeight, columns, frames:[{index,duration}]}`.

### NICE 6 — Tidy labels and the document menu
**Evidence.** Presets read **“16²”, “24²”, “32²”** (`shots/research/09-new-dialog.png`); 16² is 256, not a 16 px square. The dialog is “New sprite” while the rest of the app says document/canvas. Labels disagree: “Fit to screen” vs “Fit to window” (doc menu), “Second colour” vs “Secondary colour”, “Clear” (shortcut sheet) vs “Clear selection” (which deletes pixels), “Copy image” vs current-frame behaviour. “Same colour” means the magic wand in Select and the global fill mode in Fill.
**Fix.** Presets `16 × 16` with `aria-pressed` on the matching size. Pick one word (document or canvas) and use it in New, Canvas size and the API. Standardise “Fit to window”, “Secondary colour”, “Delete pixels”, “Copy current frame”; rename the fill mode “Every matching pixel”. Remove the duplicate history item if Undo/Redo stay in the toolbar.

### NICE 7 — Make the compact colour picker a sheet
**Evidence.** At 393×852 the picker is `[80,68,305,692]`; the Hex field is visible at y=747, but the panel overlaps the options capsule (y=718–760) and has no title, scrim or close. HIG: use a sheet at compact width, not a popover.
**Fix.** At `@container pe (max-width: 640px)`: render `.pop` as a bottom sheet `inset: auto 8px 8px; inline-size: auto; max-block-size: calc(100% - 16px); border-radius: 16px`, with a 32% scrim, a 13 px/600 “Colour” title and a “Done” pill; keep the body scrollable and the Hex field sticky above the safe area. Make the dock/options inert behind the scrim.

### NICE 8 — Calm the checkerboard, align it to pixels, and keep the 320 rhythm
**Evidence.** The light checker is now `#ffffff/#e9e9ee` at **8 px screen-fixed** cells; at 2000% each document pixel is 20 px, so the checker is 2.5 cells per pixel and reads as a dense graph-paper grid (`shots/research/01-first-run.png`). Dark is `#5e5e63/#56565b`. At 320 the dock is 314 px wide at x=123–437 in a 320 host — a **3 px** edge instead of the 12 px rhythm (`shots/research/18-embed-320x320.png`).
**Fix.** Choose a whole number of document pixels per checker cell (`cell = max(1, round(12 / zoom)) * zoom`) and soften light to `#ffffff/#f3f3f6`, dark to `#2b2b2f/#26262a`; alpha the checker when the grid is visible. Show the pixel grid automatically at ≥800% until the user turns it off. At ≤360, either accept an 8 px inset or use a 2-row dock (4+3) so the 12 px edge is preserved; do not ship the 3 px edge.

### NICE 9 — Document identity and recovery visibility
**Evidence.** The browser tab is always “Pixel Editor”; the document name never appears there. Recovery is now document-scoped (good), but a silent restore gives no confirmation or timestamp. There is no canvas-background control, so artists cannot judge a transparent sprite against a light surface without switching the whole theme.
**Fix.** Set `document.title = `${title}${dirty ? " — Edited" : ""} — Pixel Editor`` and update on rename/dirty. Show a notice `Restored “<title>” · saved 14:32` after recovery, with an undo/clear action if feasible. Add View → **Canvas background** (Dark / Mid / Light) as a 3-item menu; keep the matte neutral.

### NICE 10 — Tooltips, cursors and the pixel-perfect default
**Evidence.** Native `title` only; no custom tooltip appears at 1.2 s. Cursors are `crosshair` for pencil, eraser, fill, eyedropper, shape and select; only move (`move`) and hand (`grab`) differ. Pixel-perfect is on by default and, at compact widths, unlabeled (MUST 9).
**Fix.** Add a 300 ms tooltip primitive (`role="tooltip"`, 12 px, shortcut right-aligned) for the rail, compact bar icons and the pixel-perfect toggle. Set `cursor: copy` for the eyedropper, `cursor: cell` for fill, `grab/grabbing` for hand. Default pixel-perfect off for Aseprite parity, or keep it on for 1 px only with an explanation.

### NICE 11 — Fill the remaining embed DX gaps
**Evidence.** `onSave` returns a native 1× PNG; avatar/CMS hosts that need 128/256 px must call `exportImage({scale})` themselves. There is no tool subset; `minimal` still includes Layers and Animate. There is no locale layer; all strings are English. Filerobot and Pintura both expose per-tool configuration.
**Fix.** Add `saveScale?: number` (used by `buildSaveResult`) and `features?: { layers?: boolean; animation?: boolean; export?: boolean; tools?: ToolId[] }` mapping to the existing `chrome` rules; never leave dead controls. If i18n is out of scope, say so in the guide. Keep the `waitUntil` contract; it is better than Filerobot’s.

---

## Proposed removals (simplicity first)

- **Remove the standalone Save button** (MUST 6). Recovery already protects the work; `Ctrl/⌘+S` and the menu remain. This frees the trailing bar for Export and makes the outcome the primary action.
- **Remove the compact “Pixel-perfect” icon** (MUST 9); put a labelled row in a tool-options menu.
- **Remove the 8× default** and the precise-drag requirement (MUST 1).
- **Remove the duplicate project save path** — already done via `projectDownload: false`; keep it off.
- **Do not ship** `chrome:"none"` “drive it with the API” until the setters exist.
- **Do not add** filters, effects, AI, tilemap layers, text or a second palette panel in this iteration.

## Sources

All accessed 2026-11-22 unless a publication date is shown.

**Pixel-art practice and competitors**

- GameShipKit, *Pixel Art Editor: Draw and Animate Sprites Online* (2026-11-14): https://gameshipkit.com/tools/pixel-art-editor — mirror, tile preview, palette import, dither, shade, .hex/.gpl.
- SpritePilot, *Draw Pixel Art Sprites Online — Free Editor Tutorial*: https://spritepilot.com/guides/draw-your-own-sprite — symmetry, recent colours, grid from 6×.
- KistePix, *Features*: https://kistepix.com/en/features — symmetry, per-button tools, 256-colour palettes.
- Game Design Jar, *Best Pixel Art Software for Game Dev* (2026-08-24): https://gamedesignjar.com/articles/best-pixel-art-software-for-game-dev-compared — palette lock, tilemaps, sprite-sheet JSON, onion skin.
- the-pixel.art, *The Best Pixel Art Editors in 2026* (updated 2026-08-15): https://the-pixel.art/articles/best-pixel-art-editors.
- Aseprite, *Symmetry Tool*: https://aseprite-aseprite.mintlify.app/features/symmetry; *Tiled Mode*: https://www.aseprite.org/docs/tiled-mode; *Tilemap*: https://www.aseprite.org/docs/tilemap; *Keyboard shortcuts* (quick Alt/Space tools): https://www.aseprite.org/docs/keyboard-shortcuts; *API `useTool`, default `freehandAlgorithm=0`*: https://aseprite.com/api/app.
- Aseprite Community, *Features* index (requests through 2026-06): https://community.aseprite.org/c/features/7.
- Reddit r/aseprite, *Pixel-perfect option. Yay or nay?* (2025-09-23): https://www.reddit.com/r/aseprite/comments/1nomabi/pixelperfect_option_yay_or_nay.
- Pixagen, *How to Make Pixel Art in Procreate* (2026-09-28): https://pixagen.io/blog/procreate-pixel-art.
- CursoGame, *Pixel Art no Procreate* (2026-10-19): https://cursogame.dev/blog/pixel-art-procreate — no locked palette, no sprite sheet, no tilemap, no pixel-perfect.
- Piskel issues: *mobile friendly layout* #1080 (closed not planned 2026-04-03), https://github.com/piskelapp/piskel/issues/1080; *iPad Safari unsupported* #1138 (2024-08-17), https://github.com/piskelapp/piskel/issues/1138.

**Embed SDKs**

- Orshot, *Image Editor SDKs Compared by What You Need to Ship* (updated 2026-10-10): https://orshot.com/blog/image-editor-sdk — 195–914 KB gzip, 0.30–3.3 s time-to-edit, Pintura from €169/yr, TUI archived.
- TUI Image Editor repository (archived 2026-09-02): https://github.com/nhn/tui.image-editor; releases: https://github.com/nhn/tui.image-editor/releases; mobile slider issue #365: https://github.com/nhn/tui.image-editor/issues/365; page-scroll on mobile #150: https://github.com/nhn/tui.image-editor/issues/150.
- Filerobot: *low savingPixelRatio produces blurry/upscaled output* #569 (2026-07-21), https://github.com/scaleflex/filerobot-image-editor/issues/569; *Image quality is terrible* #478 (2024-06-30), https://github.com/scaleflex/filerobot-image-editor/issues/478; *CORS error loading external URLs* #406 (2023-11-07), https://github.com/scaleflex/filerobot-image-editor/issues/406; *multiple React versions* #464 (2024), https://github.com/scaleflex/filerobot-image-editor/issues/464.
- Nextcloud viewer, *“Discard changes?” after a successful save* #3425 (2026-10-08): https://github.com/nextcloud/viewer/issues/3425.
- Pintura, *Image properties*: https://pqina.nl/pintura/docs/v8/api/image-editor/properties/.
- IMG.LY, *CORS setup*: https://img.ly/docs/pesdk/web/faq/cors.

**Apple / platform**

- Apple HIG Toolbars (updated 2025-12-16), Materials (2025-09-09), Popovers, Color, Buttons, Accessibility, Keyboards — URLs and translations in `docs/research/apple-design-research.md` §2 and §6.
- WCAG 2.2, *Contrast (Minimum)*: https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html; *Focus Order*: https://www.w3.org/WAI/WCAG22/Understanding/focus-order.html.

## Summary

- The 11:43–11:50 passes fixed the 42 px dock targets, the 320 colour/switch overflow, the shortcut-sheet opening position and the menu contrast. Do not redo those.
- Still blocking: **Export opens at 8×** for a 32×32 sprite, with no number field or Cancel; the API defaults to 1×.
- Still blocking: **Tab escapes in-editor dialogs** to the host page; no `aria-modal` or focus trap.
- Still blocking: **Layers has no close**, and the compact picker overlaps the dock with no Done.
- First run has **no “draw” cue**, and the **colour well reads as a black dot/record button**; the white secondary vanishes on the light rail.
- **Symmetry is absent** though it is table stakes; palette lock and tiled preview are next. Defer filters/tilemaps/text.
- On phones the bar is **Colour · Layers · Save**: Export, Animate and Redo are hidden and the doc trigger is a file-plus.
- **`chrome:"none"` over-promises** and **CORS is undocumented**; changing `theme` after mount leaves the canvas light until resize.
- The compact “Pixel-perfect” option is an **unlabeled arc icon**; label it or move it to a labelled options menu.
- Touch dialogs still miss 44 px: New presets are **44×28**, Canvas anchors **26×26**.
- Keep: canvas-first Studio, right-click secondary colour, floating host-local layout, 44 px dock tools, document-scoped recovery, 2.3+38 KB embed, zero dependencies.

# Iteration 3 — research and red team

**Role:** research / red team · **Build reviewed:** `4330a22` (production `dist-app/`, built 2026-11-22 11:23) · **Server:** `node test/e2e/serve.mjs 4403` · **Date:** 2026-11-22.

I compared the built editor with what working pixel artists and embed developers ask for in 2026, then red-teamed the decisions the team has already made. Every finding below is reproducible from the screenshots and measurements in this file. The repository was not modified outside `research-cache/research/` and `docs/iterations/iteration-3/`.

## Method

- **Desktop:** Chromium 159 (Playwright 1.65, Windows), 1440×900 at DPR 1, synthetic sample art and a blank 32×32 document. States: first run, single stroke, 2 frames, Layers open, colour popover, Export, New sprite, Canvas size, Keyboard shortcuts, focus mode, 940 px with a 60-character title.
- **Touch:** 393×852 (`hasTouch`, `isMobile`) and a real `<pixel-editor>` placed inside a host page at 480×400 (fine pointer) and 320×320 (coarse). Pinch and two-finger pan driven through CDP touch events.
- **Automated:** axe-core 4.14 with `wcag2a/aa`, `wcag21a/aa`, `wcag22aa` on first run, Layers, colour popover, Export and the phone document menu. `impeccable context` + `impeccable detect` ran (detector returns `[]` for the generated TS markup; axe was the effective detector).
- **Online:** current sources read 2026-11-22; publication/update dates are given in [Sources](#sources). No users were interviewed; this is desk research plus a hands-on audit.
- **Not covered here:** painting performance, engine correctness, screen-reader narration (axe cannot judge it), real tablet/pen hardware. Those belong to the other roles.

Screenshots are in `docs/iterations/iteration-3/shots/research/` (34 images).

## The short version

1. The compact layout fails at the size we document as supported: at 320×320 the **colour well is completely off the host** and the **Pixel-perfect switch is unreachable**; on every coarse pointer the tool targets are **42 px**, not 44.
2. The **primary output is wrong**: Export opens at **8×** (a 32×32 sprite becomes 256×256) and has no numeric scale; on phones **Save (a `.pxproj`) is the only visible action** while Export, Animate and Redo are removed.
3. **Help and modal accessibility are broken**: Keyboard shortcuts opens at `scrollTop 582` (the user sees the middle/end), shortcut captions are **3.89:1**, and Tab from a dialog's primary action moves focus to the host page behind the scrim.
4. **The first run gives no cue and the colour control is unreadable** on the dark matte: the primary swatch and its ring merge into the surface, so the well looks like a crescent moon.
5. **Working artists miss table stakes**: symmetry/mirror drawing is in every comparable 2026 editor and absent here; palette lock and tiled preview are the next two.
6. The **embed contract over-promises**: `chrome="none"` is documented as “drive it with the API” but there are no `setTool`/`setColor`/`setSize` methods, and CORS is not mentioned anywhere in the embedding guide.

## What pixel artists need in 2026 — and where we stand

The bar has moved. A free browser editor in November 2026 ships mirror drawing, tile preview, palette import from Lospec and a reduced palette. A game-dev checklist expects onion skin, palette locking, sprite-sheet metadata and pixel-perfect tools. Aseprite’s own feature tracker still has active requests for symmetry, palette storage and eyedropper scoping.

| Capability | Ours | 2026 norm | Verdict |
|---|---|---|---|
| Pencil / eraser / fill / picker / shapes / select / move | Yes | Yes | Strong |
| Right-click paints the second colour | **Yes, verified** (primary `#14121c` at (10,10), secondary white at (12,10)) | Standard in Aseprite, Pixelorama, KistePix | Strong |
| Pixel-perfect freehand | Yes, **on by default** | Aseprite exposes it per tool, **default algorithm 0** | Right feature, debatable default |
| Symmetry / mirror | **No** | GameShipKit, SpritePilot, KistePix, Pixel Studio, every 2026 simple editor; Aseprite has it | **Missing** |
| Tiled preview | **No** | GameShipKit “Tile preview”; Aseprite Tiled Mode | **Missing** |
| Palette import/export `.hex`/`.gpl`, palette from image | Yes (hidden behind palette “…” menu) | Lospec-driven workflow | Strong, under-surfaced |
| Palette lock / snap-to-palette | **No** | Procreate is criticised for it; game-dev checklists require it | **Missing** |
| Recent colours | **No** | SpritePilot keeps 16; Piskel/Pixelorama auto-palettes | Missing convenience |
| Layers, rename, reorder, opacity, lock, merge | Yes | Yes | Strong |
| Frames, duration, playback, onion skin | Yes | Yes | Strong |
| Sprite sheet export + JSON metadata | PNG only | Aseprite exports both; game-dev checklists ask for JSON | Partial |
| Frame tags (idle/walk/attack) | No | Aseprite | Out of current scope |
| Reference/trace image | No | Common in tile editors | Defer |
| Dither/shading inks | No | Aseprite shading ink, GameShipKit dither | Defer (adds UI) |
| Nearest-neighbour at integer scale | Yes | Required | Strong |
| Native project file + browser autosave | Yes | Above average for a web editor | Strong |

Sources: GameShipKit (2026-11-14), SpritePilot guide, KistePix features, Game Design Jar (2026-08-24), Aseprite docs and feature tracker, Procreate limits coverage (2026-10-19).

**What to add, in order:** symmetry → palette lock → tiled preview. **What not to add yet:** filters, effects, tilemap layers, text, AI, reference overlay, custom brushes. Those are real features but they break “fewer, better” and none is needed to finish a sprite.

## What embed developers need — and where we stand

Current embed SDK pain is consistent: bundle weight, framework coupling, image quality, CORS, and save/dirty state. The evidence:

- **TUI Image Editor is archived** (2026-09-02); it is still recommended in comparisons but nobody fixes it.
- **Filerobot** is 331 KB gzip in a React app, needs React 19 + Konva + styled-components in v5 beta, has an open “image quality is terrible” issue since 2024, a 2026 issue where low `savingPixelRatio` produces **blurry upscaled output**, and open CORS failures. Nextcloud’s viewer hit a 2026 bug where a successful save still triggers “Discard changes?”.
- **Pintura** is 218 KB, starts at €169/year, and is photo-first (crop/annotate/filters).
- **TUI** is 195 KB. **Polotno** is 914 KB; **CE.SDK** 764 KB + 8.2 MB of assets.
- Bundle weight and time-to-edit are now the comparison axes; the tested editors add **195–914 KB gzip** and open in **0.30–3.3 s**.

Our 2.3 KB entry + 38 KB editor, zero runtime dependencies, Shadow DOM isolation, SSR-safe import, host-local dialogs, lazy GIF encoding and MIT licence are a genuinely differentiated story. Two contract gaps undermine it:

| Embed need | Ours | Evidence |
|---|---|---|
| Small, lazy bundle | **2.3 KB + 38 KB** | README; 5–9× smaller than the tested alternatives |
| No React/version coupling | **Yes** | Web component, zero deps |
| SSR-safe import | **Yes** | `SSRSafeHTMLElement`, docs |
| Styling isolation | **Yes, Shadow DOM** | Docs |
| Pixel-exact output | **Yes** | Nearest neighbour, integer scale; API default 1× |
| Host owns storage | **Yes** | `onSave`, `getProject`, `waitUntil` |
| CORS guidance | **No** | `docs/guides/embedding.md` mentions CSP only; Filerobot’s open CORS issues show this is the first wall devs hit |
| API control for custom chrome | **No** | `chrome="none"` says “drive it with the API”, but the public methods are only `open/loadProject/newDocument/exportImage/getProject/save/markSaved/undo/redo/focus` |
| Focus containment | **No** | Tab leaves an in-editor dialog for the host page |
| Scaled output in `onSave` | **No** (native 1× only) | Hosts must call `exportImage({scale})` themselves |
| Tool subset / i18n | **No** | Filerobot and Pintura both expose tool/tab configuration; we have `full/minimal/none` only |

## Apple conventions still missed

Checked against the HIG material in `docs/research/apple-design-research.md` (Toolbars, Materials, Popovers, Accessibility, Keyboards, updated 2025-12/2026):

- **One prominent action, on the trailing side.** In the standalone app the filled primary is **Save**, while the outcome the user wants — **Export** — is a plain label and, at compact sizes, hidden. This also contradicts the iteration-2 decision table (“Export… is the one filled primary action”).
- **Popovers are for regular-width layouts; phone widths use sheets.** The colour picker stays a 624 px-tall popover on a 393 px phone, overlaps the tool dock and options capsule, has no title and no close.
- **Modal means modal.** A dialog that dims the editor must contain keyboard focus. Ours does not.
- **State, not just function, on toggles.** The Layers button is `aria-pressed="true"` but paints a `rgba(255,255,255,.08)` wash that is indistinguishable from hover.
- **Menus group by task and show their shortcuts legibly.** The Document menu mixes File, Edit, Document, View and Help; it has Redo but no Undo; its shortcut captions are 3.89:1.
- **Tooltips.** HIG tooltips carry the shortcut; our icon-only rail relies on native `title` (slow on desktop, absent on touch).
- **The document, not the app, is the title.** The browser tab stays “Pixel Editor”; the document name never reaches it.

## Red-team of the team’s assumptions

| Assumption | Verdict | Evidence |
|---|---|---|
| “A blank canvas with no instructions is intuitive.” | **False for first-timers.** | `shots/research/01-first-run.png`: a 640 px checker field, no “draw” cue; the only visible colour control is a dark crescent. The “Drop an image…” hint is `display:none` until a drag (`styles.ts` `.stage.dragging .drop`). |
| “320×320 is a supported embed size.” | **False today.** | At 320×320 the colour well renders at x=433–475 outside a host whose right edge is 440; the Pixel-perfect switch at x=452–506 is also outside. `shots/research/18-embed-320x320.png`, `31-embed320-overflow.png`. |
| “Coarse pointers get 44 px targets.” | **False.** | 393×852: all eight dock tools measure 42×42 (`shots/research/13-phone-initial.png`). `styles.ts:453` caps at 42. |
| “8× is a friendly default for sharing.” | **Wrong for the core audience.** | A 32×32 sprite exports as 256×256 (`shots/research/05-export.png`); the public API defaults to 1× (`workspace.ts:1721`). Game/sprite workflows need native pixels. |
| “Save should be the primary action.” | **Wrong outcome.** | Standalone `Save` writes a `.pxproj` via File System Access (`app/main.ts`); autosave already protects the work. Pixel artists leave with a PNG. On phones it is the only visible action. |
| “Pixel-perfect on by default is the pro choice.” | **Contested.** | Aseprite’s API defaults `freehandAlgorithm` to 0 and its checkbox is per tool; artists in the Sep 2025 r/aseprite thread split evenly. It silently removes deliberate corner pixels. |
| “The shortcut sheet is the help surface.” | **Broken on open.** | `dialog.scrollTop = 582`, `scrollHeight 1456`, height 876; the first visible row is “Redo”, the title and Tools group are off-screen. `shots/research/30-shortcuts-on-open.png`. |
| “Panels are dismissible.” | **Weak.** | Layers has no close control; clicking the canvas or drawing does not close it; the toggle’s selected state is an 8% wash. Only the same icon or Escape closes it. |
| “`chrome="none"` lets hosts build their own chrome.” | **Not yet.** | `docs/architecture/public-api.md:52`, but no `setTool`, `setColor`, `setSize`, `addLayer` or frame methods exist on the element. |
| “One popover at a time is enough on compact.” | **Convention violation.** | HIG says sheets at phone width; our picker is a popover that overlaps the dock/options (`shots/research/17-phone-colour.png`). |
| “The toolset is sufficient for working artists.” | **Missing table stakes.** | No symmetry, no palette lock, no tiled preview; all three are standard in 2026 peers. |
| “The compact document button is discoverable.” | **It reads as New.** | At ≤440 px the trigger is the vendored `file` glyph, which includes a **plus** (`src/ui/icons.ts:67`); it looks like “new file”, not “document menu”. `shots/research/15a-phone-doc-menu.png`. |

---

## Ranked findings

### MUST 1 — The 320×320 embed loses the colour well, the Pixel-perfect switch, and 44 px touch targets
**Evidence.** With a real `<pixel-editor>` in a host at `width:320px;height:320px`:
- `.rail` is `294` client / `348` scroll wide. The eight tools run from x=139 to x=475; the host’s right edge is 440. The **colour well (x=433–475) is outside the host** and is not visible in `shots/research/18-embed-320x320.png`; only seven tools show. There is no overflow cue.
- `.bar.ctx` is `294` client / `381` scroll. The switch sits at x=452–506, outside the host; the label is visibly cut to “Pixel-perf…” in `shots/research/31-embed320-overflow.png`.
- At 393×852 all dock tools are **42×42** (`styles.ts:453` `min(var(--pe-tool), 42px)`), below the 44 px requirement in `docs/iterations/iteration-3/goals.md:9`.

**Fix.** `src/ui/styles.ts`:
```css
/* coarse one-row dock: 8 × 44 + 8 px padding = 360, fits a 393 host */
@media (pointer: coarse) {
  .rail { gap: 0; padding: 2px 4px; }
  .rail button, .rail .well { width: 44px; height: 44px; }
}
/* two-row dock for the documented 320–380 range */
@container pe (max-width: 380px) {
  .rail { flex-wrap: wrap; justify-content: center; row-gap: 2px; column-gap: 2px;
          width: calc(100% - 2 * var(--pe-gap)); padding: 6px; border-radius: 20px; }
  .rail button, .rail .well { width: 44px; height: 44px; }
  .bar.ctx { bottom: calc(var(--pe-gap) * 2 + 102px + 12px); }
  .panel { max-height: calc(100% - (var(--pe-gap) * 5 + var(--pe-ctl) * 2 + 118px + 30px)); }
}
@container pe (max-width: 380px) {
  .bar.ctx { gap: 6px; padding-inline: 6px; }
  .bar.ctx .muted { display: none; }   /* keep the switch; its aria-label is "Pixel-perfect" */
}
```
Keep the well last and undo the `.rail { gap: 0 }` only if the two-row layout needs it. Re-run the 21-profile matrix **with Layers, Animate and the colour popover open** — the current matrix only measures the initial state.

### MUST 2 — Export defaults to 8× and gives no numeric control
**Evidence.** A new 32×32 document opens Export at `8× · 256×256px` (`shots/research/05-export.png`); the source hard-codes `doc.width <= 64 ? 8 : …` (`workspace.ts:1581`). The range slider is 120 px wide with no number field, so a native 1× export takes a precise drag. The API’s own default is 1× (`workspace.ts:1721`), so the two public surfaces disagree. For a 32×32 sprite, the default quadruples both dimensions and yields a 256×256 file that no game pipeline asked for.

**Fix.** `src/ui/workspace.ts:1581`:
```ts
const scale = h("input", { type: "range", min: 1, max: 16, value: 1, "aria-label": "Scale factor" });
const scaleNum = h("input", { type: "number", min: 1, max: 16, value: 1, "aria-label": "Scale factor" });
```
Bind both ways and set `max` from `maxExportScale`. Add preset chips `1× 2× 4× 8×` (28 px capsules), keep the live `output` line. Default `1` for PNG and sprite sheet; remember the last choice per format in memory. If an 8× share default is wanted, make it a labelled preset, not a hidden default. Add a test that a 32×32 PNG export downloads 32×32 at default.

### MUST 3 — The Keyboard shortcuts dialog opens at the end, and its captions fail contrast
**Evidence.** Pressing `?` on a fresh 1440×900 page gives `dialog.scrollTop 582` of `scrollHeight 1456` because `Close` (the primary action) is autofocused at the bottom. The first visible row is “Redo”; the title and the entire Tools group are above the fold (`shots/research/30-shortcuts-on-open.png`; the earlier `07-shortcuts.png` shows the same). axe reports the document menu’s shortcut captions at **3.89:1** (`#818187` on `#26262a`, 13 px) — `.menu .kbd { color: var(--pe-label-3) }`, `styles.ts:354`.

**Fix.**
- `src/ui/workspace.ts` `openShortcuts()` (line 1617): after `const d = this.dialog(...)`, do `d.scrollTop = 0; const h = d.querySelector("h2")!; h.tabIndex = -1; h.focus();`. Make the sheet body the scroll container (`dialog { overflow: hidden } .body { overflow: auto; max-height: calc(100dvh - 160px) }`) and keep the actions row sticky, so the Close button never scrolls the content on open.
- `.menu .kbd { color: var(--pe-label-2); }` (or `rgba(235,235,245,.78)`), then re-run axe on the document menu at 1440 and 393.
- Use a two-column grid at ≥720 px (`grid-template-columns: 1fr 1fr`, `column-gap: 32px`) so Tools/Drawing and Selection/View/Animation/File fit without a 1456 px scroll. Add a short “Gestures” group (pinch = zoom, two-finger drag = pan) because the sheet is also the touch help.

### MUST 4 — Keyboard focus escapes modal dialogs to the host page
**Evidence.** With a host link outside the editor, open Export and press Tab from the primary action: focus moves to `#hostlink`, then `BODY`, then back into the editor (`shots/research/32-export-focus.png`; sequence `Download → hostlink → BODY → Format`). The dialog is created with `show()` and only the editor’s own children are made `inert` (`workspace.ts:1418-1468`); the host page is deliberately not inert. The scrim therefore blocks the pointer but not the keyboard, which breaks WCAG 2.4.3/2.1.2 for the embed and the standalone.

**Fix.** In `dialog()`:
- Set `d.setAttribute("aria-modal", "true")` and label it with the `h2` (`aria-labelledby`), not only `aria-label`.
- Add a `keydown` handler that wraps Tab and Shift+Tab over the dialog’s focusable elements (including the dialog itself for the empty case).
- Add a `focusin` guard so programmatic focus outside the dialog is returned.
- Keep the host page un-inert (the current design intent), but contain focus until `close`; return it to the invoker as today.
- Add a Playwright test with a focusable host element that tabs 10 times and asserts focus never leaves the dialog.

### MUST 5 — The Layers panel has no close control and no visible selected state
**Evidence.** `aria-pressed` is correctly `true`, but the computed background is `rgba(255,255,255,.08)` — the same wash as hover (`shots/research/08-layers.png`, `14-phone-layers.png`). The panel header has add, duplicate and more, but **no close**; clicking the canvas or drawing leaves the panel open (measured: `.panel` count stays 1). Escape works, but a first-timer has no visible exit besides re-finding the far-away Layers icon. On a 480×400 embed the panel covers the artwork with no scrim or close affordance (`shots/research/19-embed-480-layers.png`).

**Fix.**
- `src/ui/workspace.ts` panel header: append a close button after the “…” button: `iconBtn("close", "Close layers", "Close", () => this.toggleLayers(false))`.
- `src/ui/styles.ts`: `.bar [aria-pressed="true"] { background: var(--pe-fill); color: var(--pe-label); }` (or `--pe-accent-tint` plus a 1px accent ring). This is an on-state, not a hover.
- Optional: close the panel on a canvas pointerdown only for hosts < 640 px wide, or add a 32% scrim behind the compact panel; do not auto-close on desktop where the panel is a persistent inspector.

### MUST 6 — First run gives no cue, and the colour well reads as a crescent moon
**Evidence.** `shots/research/01-first-run.png`: 640×640 empty checkerboard, no “draw” affordance. `.drop` is `display:none` until `.stage.dragging` (`styles.ts:201-206`), so “Drop an image…” never appears to a first-timer. The well’s primary is `#14121c` at 26 px with an **inset** ring (`rgba(235,235,245,.42)`) and a 2.5 px `--pe-surface-solid` gap (`styles.ts:250-252`). On the dark surface the measured primary blends in; the 22 px white secondary reads as a white crescent. The control is unlabelled visually and looks like a moon icon (`01-first-run.png`, `13-phone-initial.png`).

**Fix.**
- Add a centred, pointer-transparent `.start-hint` over the artboard when the document is blank and `history.length === 0`: `Draw to start` at 13/18, 600, `--pe-label`; second line `or drop an image` at 12/16 `--pe-label-2`, 6×10 px padding on an opaque Studio surface, 8 px radius. Remove it on the first in-bounds stroke or on load; do not restore it after undo. Hook: `viewport` draw start or `workspace` `pixels` event with a `firstMarkDismissed` flag. This is the carried-over iteration-2 NICE item; it is a MUST for goal 2.
- Make the well readable: draw the primary ring **outside** the swatch, not inset. E.g. `.well .a { width: 24px; height: 24px; left: 3px; top: 4px; box-shadow: 0 0 0 1px rgba(235,235,245,.55), 0 0 0 3px var(--pe-surface-solid), 0 1px 3px rgba(0,0,0,.3); }` and shrink the secondary to 18 px, offset 8 px less, so both swatches read as swatches. Keep the `aria-label` and add a visible tooltip on hover/focus (“Primary #14121c · Secondary #ffffff”). Verify at 1× and 3× DPR on both themes.

### MUST 7 — The compact top bar hides the outcome, redo, and animation; the document trigger means “new”
**Evidence.** At 393×852 the trailing group is only **Layers + Save** (130 px); `.opt` hides Animate, Export and Redo (`styles.ts:437`; `workspace.ts:153-155`). The only visible primary action is Save, which downloads a `.pxproj`; a phone artist who finishes a sprite sees no export. The document trigger is the vendored `file` icon with **plus paths** (`icons.ts:67`, `workspace.ts:128`), so at ≤440 px it reads “new file”, not “document menu” (`shots/research/13-phone-initial.png`, `15a-phone-doc-menu.png`). The Document menu does contain Export… and Animate, but that is a hidden second step behind an ambiguous glyph.

**Fix.**
- Add `saveButton?: boolean` to `PixelEditorOptions` (default `!!onSave`); keep `onSave` for ⌘S and the menu. In `workspace.ts:141-156` use `const showSave = this.opts.saveButton !== false && hostSaves`, and base the Export `primary` class / `.opt` class on `showSave`, not `hostSaves`.
- In `app/main.ts` pass `saveButton: false` while keeping `onSave`. The toolbar then shows **Layers · Animate · Export…** with **Export** as the single filled action; Save project stays at `Ctrl/⌘+S` and in the Document menu. This restores the iteration-2 decision.
- Do not hide Redo in `.tight` when the lead group fits; with Save gone it does at 320 and 393. If space is still short, hide Animate first (it has a labelled Document-menu item), then Redo.
- Replace the compact document glyph with a plain document/chevron icon (remove the two plus paths or add a `document` glyph). At ≥440 px the title already works.
- Tests: at 320, 393 and 480 assert that the colour well, Export, Animate and Redo are all inside the host and ≥44 px on coarse.

### MUST 8 — `chrome="none"` is advertised as API-driven, but the API cannot drive it; CORS is undocumented
**Evidence.** `docs/architecture/public-api.md:52` says `none` is “canvas only — drive it with the API”. The element’s public methods are `open`, `loadProject`, `newDocument`, `exportImage`, `getProject`, `save`, `markSaved`, `undo`, `redo`, `focus` (verified from the prototype); there is no `setTool`, `setColor`, `setBrushSize`, `addLayer` or frame control. The embedding guide documents CSP but never says that a remote `src` needs CORS; Filerobot’s long-open CORS issue and IMG.LY’s FAQ show this is the first failure devs hit. Our generic “Could not open the image.” gives no recovery.

**Fix.**
- Either (a) add a minimal control surface — `setTool(id)`, `setColor(hex, "primary"|"secondary")`, `setBrushSize(n)`, `getState()` — and document it with `chrome:"none"`; or (b) remove the “drive it with the API” claim and describe `none` as “display/export only; hosts that need custom tools should use `minimal`”. Do not ship the contradiction.
- `docs/guides/embedding.md`: add a **CORS** paragraph beside CSP: “Remote `src`/`open(url)` is fetched and decoded, so the image server must send `Access-Control-Allow-Origin`; otherwise pass a `Blob`/`File`.” Add the same to the API table.
- `workspace.ts` image-open catch: when the source is an `http(s)` URL, append “The image server must allow cross-origin access (CORS). Try uploading the file instead.” Keep the generic message for blobs.
- Reconcile the documented export range: `public-api.md` says 1–64; the dialog is 1–16 (`workspace.ts:1581`). State one range or expose 64 in the UI when memory allows.

### NICE 1 — Centre the tool capsule in the space between the side groups, not in the host
**Evidence.** At 940 px with a 60-character title, the measured boxes are lead `[12,12,285,44]`, trail `[742,12,186,44]`, context `[294,68,351,44]`. The free span is 305–734 (429 px) and the capsule is 351 px, so it fits on the first row; but `layoutChrome()` tests the host-centred rect against the lead group and always adds `ctx-below` (`workspace.ts:283-299`). `shots/research/21-long-title-940.png` shows the capsule dropped for no reason, costing 56 px of canvas.

**Fix.** In `layoutChrome()`: reset `ctx.style.left = "auto"; ctx.style.transform = "none"`; read `lead.right` and `trail.left` in host coordinates; set `ctx.style.left = `${safeLeft + Math.max(0, (safeWidth - ctx.offsetWidth) / 2)}px`` and `ctx.style.transform = "none"`; add `ctx-below` only when `ctx.scrollWidth > safeWidth - 16`. Re-test with 30/60/100-character titles at 900–1100 px and with the optional host Save/Close buttons.

### NICE 2 — Make advanced tool options explain themselves, and show the right cursor
**Evidence.** “Pixel-perfect” is the only advanced option exposed at all times, with no explanation in the UI; hovering the rail for 1.2 s produced **no custom tooltip** (`[role=tooltip]` count 0), only the native `title`. Aseprite’s API defaults `freehandAlgorithm` to 0 and its checkbox is per tool; the r/aseprite thread (2025-09-23) is split, with several artists preferring to clean corners by hand. Cursors are `crosshair` for pencil, eraser, fill, eyedropper, shape and select; only move (`move`) and hand (`grab`) differ (measured).

**Fix.** Add a small tooltip primitive (300 ms delay, `role="tooltip"`, 12 px, shortcut right-aligned) and use it for rail tools, compact bar icons and the Pixel-perfect switch. Set `cursor: copy` for the eyedropper, `cursor: cell` for fill and `cursor: grab/grabbing` for hand; keep `crosshair` for pencil/eraser/shape/select. Either default Pixel-perfect **off** (Aseprite parity, preserving deliberate corners) or keep it on for 1 px only and explain it in the tooltip (“Removes doubled corner pixels”). Move the switch into a per-tool “More options” popover at <1000 px; it is not worth the centre-capsule space for every document.

### NICE 3 — Add palette lock/snap and recent colours
**Evidence.** Game Design Jar’s 2026 game-dev checklist calls for “indexed palettes … and ‘lock to palette’ drawing so you don’t accidentally introduce off-palette colours”; Procreate is repeatedly criticised for having no locked palette (`cursogame.dev`, 2026-10-19). We have import/export and “palette from image”, but any spectrum/hex pick can create an off-palette shade and editing a swatch does not recolour existing pixels. The palette “…” actions button measures 32×24 at 1440 px (below Apple’s 28 px minimum).

**Fix.** In the palette “…” menu add a checkable **Lock to palette** (default off). When on: commit any new primary/secondary to the nearest palette entry (`nearestColor` in OKLab or plain RGB), show a small lock glyph beside the “Palette” title, and keep the full picker available for *editing* a swatch. Add a **Recent** row of the last 8 committed colours under the palette grid, 20 px swatches. Raise `.palette-actions` to 28×28 fine / 44×44 coarse. Do not add a second palette panel; the popover remains the one home.

### NICE 4 — Cover the tiled/game-dev workflow: tiled preview and sprite-sheet metadata
**Evidence.** A 2026 browser editor advertises “Tile preview [that] shows copies around the canvas so you can check that a ground or wall tile repeats without seams” (GameShipKit, 2026-11-14); Aseprite ships Tiled Mode and tilemaps. The game-dev checklist asks for sprite-sheet export “plus a JSON/XML data file describing frame positions”. We export a single-row sheet PNG with no columns control and no metadata (`workspace.ts:1725-1727`), forcing manual cutting.

**Fix.** View menu: **Tiled preview** (off by default) drawing a 3×3 ghost of the artboard around the canvas with 25% opacity; no editing outside the artboard. Export: when format is sprite sheet, add a `Columns` stepper (1–frames), a `Metadata (.json)` checkbox, and a JSON blob with `{image, frameWidth, frameHeight, columns, frames:[{index,duration}]}`. Keep the PNG as the primary download; put the JSON in the same download flow (or a second file) only when ticked.

### NICE 5 — Finish the Export dialog: Cancel, preview, and an honest Copy label
**Evidence.** The dialog has no Cancel or close; Escape works but is undiscoverable. “Copy image” copies the **current frame** even when GIF or sprite sheet is selected (`workspace.ts:1603-1605`), and it sits beside the primary Download at equal weight. Format/Scale/File name end at three different columns: select 621–687, slider 623–743, name 621–909 (`shots/research/05-export.png`).

**Fix.** Add a quiet `Cancel` button to the actions row (left of Copy/Download) and a close X in the title row; keep Escape. Render a 64×64 nearest-neighbour preview of the active frame at the selected scale next to the fields. Label the secondary action **Copy frame** (or **Copy current frame** when >1 frame). Use a two-column grid `84px minmax(0,1fr)` with 12 px gaps and 20 px insets; put the scale stepper + `8× · 256 × 256 px` in the control column, and give Format/File name a consistent full width. Add a space before `px` in the output.

### NICE 6 — Tidy the document menu, labels and terminology
**Evidence / specifics.**
- New-sprite presets read **“16²”, “24²”, “32²”** (`shots/research/09-new-dialog.png`). `16²` is 256, not a 16 px square; newcomers will not decode it. No preset shows a selected state.
- The Document menu groups `[New Open Save Download] [Redo] [Rename Canvas size Export] [Fit Show layers Animate] [Shortcuts]`; it has **Redo but no Undo**, and “Download project file” duplicates Save (both call `downloadProject` when no File System Access handle exists).
- Labels disagree: “Fit to screen” (zoom menu) vs “Fit to window” (Document menu, tooltip); “Second colour” (New dialog) vs “Secondary colour” (popover); “Clear” (shortcut sheet) vs “Clear selection” (selection capsule, which deletes pixels); “Copy image” vs current-frame behaviour; “New sprite” vs “document” in the API.
- “Same colour” means the magic-wand selection in Select and the global fill mode in Fill.

**Fix.** Preset labels `16 × 16`, etc., with `aria-pressed` on the matching size and human `aria-label="16 by 16 pixels"`. Rename the dialog “New document” (or “New canvas”; pick one domain word and use it everywhere). In the menu: New / Open / Save / Save project as…; Undo “Draw” / Redo “Draw” (or remove Redo, since the top bar owns history); Rename / Canvas size…; Export…; View: Fit to window, Pixel grid, Rulers, Tiled preview, Layers, Animate; Keyboard shortcuts…. Remove either “Save” or “Download project file”, not both. Standardise “Secondary colour”, “Fit to window”, “Delete pixels” (trash icon), “Copy current frame”, and rename the fill mode “Every matching pixel”.

### NICE 7 — Make document identity and recovery visible
**Evidence.** The browser tab is always “Pixel Editor”; the document name never appears there. On reload the standalone app silently restores the autosaved project (`app/main.ts`), with no “Restored your last document” notice and no timestamp. There is no canvas-background control, so artists cannot judge a transparent sprite against a light surface without switching the entire theme (`shots/research/01-first-run.png`, `08-light-theme.png`).

**Fix.** Set `document.title = `${title}${dirty ? " — Edited" : ""} — Pixel Editor`` from the app shell, and update on `name`/dirty. After autosave restore, show the standard notice `Restored “<title>” · saved 14:32` with an “Undo restore” action if feasible; don’t block. Add View → **Canvas background** with Dark / Mid / Light (matte stays neutral); this is a 3-option menu, not new chrome. Align the transparency checker to whole document pixels at zoom ≥ 8× (`cell = max(1, round(12 / zoom)) * zoom`) so it stops beating against the pixel grid, and show the pixel grid automatically at ≥800% until the user turns it off.

### NICE 8 — Compact colour picker should be a sheet, and panels need a scrim
**Evidence.** At 393×852 the picker is a 269.5×624 popover from x=120.9 to 390.4, y=175.5 to 799.5 — it covers the options capsule and overlaps the dock (which starts at y=788), has no title, scrim or close, and relies on tapping outside (`shots/research/17-phone-colour.png`). At 320 the popover is 304 px tall with `scrollHeight 478`; the Hex field is below the fold (`hexVisible:false`), and the panel overlaps the dock (`shots/research/20-embed-320-colour.png`). HIG: use a sheet at compact widths, not a popover.

**Fix.** At `@container pe (max-width: 640px)`: render `.pop` as a bottom sheet `inset: auto 8px 8px; inline-size: auto; max-block-size: calc(100% - 16px); border-radius: 16px`, with a 32% scrim, a 13 px/600 “Colour” title and a “Done” pill. Keep the dock and options behind the scrim (inert), not under the panel. Ensure the body scrolls (`overflow-y:auto; overscroll-behavior:contain`) and the Hex field is sticky above the safe area. On 320 the two-row dock (MUST 1) gives the sheet enough room.

### NICE 9 — Fill the remaining embed DX gaps
**Evidence.** `onSave` returns a native 1× PNG; avatar/CMS hosts that need a 128 or 256 px square must call `exportImage({scale})` themselves (docs don’t show this in the save flow). There is no tool subset; `chrome="minimal"` still includes Layers and Animate, and a host that wants “pencil + palette only” cannot ask for it. There is no locale layer; all strings are English in `workspace.ts`. Filerobot and Pintura both expose per-tool/tab configuration, and Filerobot’s CORS and quality issues are the top developer complaints.

**Fix.** Add `outputSize?: { width; height }` or `saveScale?: number` to `PixelEditorOptions`, used by `buildSaveResult`, and document it. Add `features?: { layers?: boolean; animation?: boolean; export?: boolean; tools?: ToolId[] }` mapping to the existing `chrome` rules; hide entries and menus accordingly, never leave dead controls. If i18n is out of scope, say so in the guide. Add the CORS paragraph from MUST 8. Keep the `waitUntil` contract; it is better than Filerobot’s.

---

## Proposed removals (simplicity first)

- **Remove the standalone Save button** (MUST 7). Autosave protects the work; `Ctrl/⌘+S` and the menu remain. This frees the top-right for Export and makes the outcome the primary action.
- **Remove “Download project file”** or merge it into “Save project as…”. Today both menu items call `downloadProject` when no file handle exists.
- **Remove Redo from the Document menu** (or add Undo beside it). A lone history item in a File/Document menu is a category error; the toolbar owns it.
- **Remove the “Pixel-perfect” label** from the compact options capsule (keep the switch with its accessible name). It is the first thing lost at 320 and the least understood label.
- **Remove the 8× default** and the trim-drag requirement: a numeric scale + presets is strictly better.
- **Do not ship** the `chrome:"none"` “drive it with the API” claim until the setters exist.
- **Do not add** filters, effects, AI, tilemap layers, text, or a second palette panel in this iteration. They are the “gratuitous” side of the line.

## Sources

All accessed 2026-11-22 unless a publication date is shown.

**Pixel-art practice and competitors**

- GameShipKit, *Pixel Art Editor: Draw and Animate Sprites Online* (2026-11-14): https://gameshipkit.com/tools/pixel-art-editor — mirror, tile preview, palette import, dither, shade, .hex/.gpl.
- SpritePilot, *Draw Pixel Art Sprites Online — Free Editor Tutorial*: https://spritepilot.com/guides/draw-your-own-sprite — symmetry, recent colours, grid from 6×.
- KistePix, *Features*: https://kistepix.com/en/features — symmetry, per-button tools, 256-colour palettes.
- Game Design Jar, *Best Pixel Art Software for Game Dev* (2026-08-24): https://gamedesignjar.com/articles/best-pixel-art-software-for-game-dev-compared — palette lock, tilemaps, sprite-sheet JSON, onion skin.
- the-pixel.art, *The Best Pixel Art Editors in 2026* (updated 2026-08-15): https://the-pixel.art/articles/best-pixel-art-editors.
- Aseprite, *Symmetry Tool*: https://aseprite-aseprite.mintlify.app/features/symmetry; *Tiled Mode*: https://www.aseprite.org/docs/tiled-mode; *Tilemap*: https://www.aseprite.org/docs/tilemap; *Keyboard shortcuts* (quick Alt/Space tools): https://www.aseprite.org/docs/keyboard-shortcuts; *API `useTool` default `freehandAlgorithm=0`*: https://aseprite.com/api/app.
- Aseprite Community, *Features* index (requests to 2026-06): https://community.aseprite.org/c/features/7 — symmetry, palette storage, eyedropper scope, export selection.
- Reddit r/aseprite, *Pixel-perfect option. Yay or nay?* (2025-09-23): https://www.reddit.com/r/aseprite/comments/1nomabi/pixelperfect_option_yay_or_nay.
- Pixagen, *How to Make Pixel Art in Procreate* (2026-09-28): https://pixagen.io/blog/procreate-pixel-art — nearest-neighbour and integer scaling.
- CursoGame, *Pixel Art no Procreate* (2026-10-19): https://cursogame.dev/blog/pixel-art-procreate — no locked palette, no sprite sheet, no tilemap, no pixel-perfect.
- Piskel issues: *mobile friendly layout* #1080 (closed not planned 2026-04-03), https://github.com/piskelapp/piskel/issues/1080; *iPad Safari unsupported* #1138 (2024-08-17), https://github.com/piskelapp/piskel/issues/1138.

**Embed SDKs**

- Orshot, *Image Editor SDKs Compared by What You Need to Ship* (updated 2026-10-10): https://orshot.com/blog/image-editor-sdk — 195–914 KB gzip, 0.30–3.3 s time-to-edit, Pintura from €169/yr, TUI archived.
- TUI Image Editor repository (archived 2026-09-02): https://github.com/nhn/tui.image-editor; releases (v3.15.3, 2025-04-25): https://github.com/nhn/tui.image-editor/releases; mobile slider issue #365: https://github.com/nhn/tui.image-editor/issues/365; page-scroll on mobile #150: https://github.com/nhn/tui.image-editor/issues/150.
- Filerobot: *Saving with a low savingPixelRatio produces a blurry/upscaled image* #569 (2026-07-21), https://github.com/scaleflex/filerobot-image-editor/issues/569; *Image quality is terrible* #478 (opened 2024-06-30), https://github.com/scaleflex/filerobot-image-editor/issues/478; *CORS error loading external URLs* #406 (2023-11-07), https://github.com/scaleflex/filerobot-image-editor/issues/406; *VanillaJS multiple React versions* #464 (2024), https://github.com/scaleflex/filerobot-image-editor/issues/464.
- Nextcloud viewer, *“Discard changes?” after a successful save* #3425 (2026-10-08): https://github.com/nextcloud/viewer/issues/3425 — Filerobot dirty-state bug.
- Pintura, *Image properties* (readonly/crop/resize, photo-first): https://pqina.nl/pintura/docs/v8/api/image-editor/properties/.
- IMG.LY, *CORS setup*: https://img.ly/docs/pesdk/web/faq/cors.

**Apple / platform**

- Apple HIG Toolbars (updated 2025-12-16), Materials (2025-09-09), Popovers, Color, Buttons, Accessibility, Keyboards — URLs and translations in `docs/research/apple-design-research.md` §2 and §6 (accessed 2026-11-22).
- WCAG 2.2, *Contrast (Minimum)*: https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html; *Focus Order*: https://www.w3.org/WAI/WCAG22/Understanding/focus-order.html.

## Summary

- The compact layout is the biggest gap: at 320×320 the **colour well and Pixel-perfect switch are outside the host**; coarse tools are **42 px**, not 44. Fix the dock with a 44 px one-row layout above 380 and a two-row layout at ≤380.
- **Export opens at 8×** (256×256 for a 32×32 sprite) with no number field. Default 1×, add a stepper/presets.
- **Keyboard shortcuts opens at scrollTop 582** (title and Tools off-screen); shortcut captions are **3.89:1**. Fix scroll/focus, make the body scroll, use `--pe-label-2`, two columns.
- **Tab escapes in-editor dialogs** to the host page. Trap focus; set `aria-modal`.
- The **Layers panel has no close** and its pressed state is an 8% hover wash. Add a close button and an on-state.
- **First run has no cue** and the **colour well reads as a crescent moon**. Add “Draw to start”; redo the swatch rings.
- On phones **Save is the only visible action**; Export, Animate and Redo are hidden and the document trigger is a file-plus glyph. Make Export primary, keep Save in the menu.
- **Symmetry is missing** though it is table stakes in 2026; then palette lock and tiled preview. Defer filters/tilemaps/text.
- The embed story is strong (2.3+38 KB, zero deps, host-local) but **`chrome="none"` over-promises** and **CORS is undocumented**. Fix the contract before publishing.
- Keep: canvas-first floating Studio, right-click secondary colour, pixel-perfect engine, layers/timeline, palette import/export, host-local dialogs, no glass.

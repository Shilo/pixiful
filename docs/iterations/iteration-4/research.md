# Iteration 4 — research and red team

**Role:** research / red team · **Port:** 4403 (shared build) + 4404 (own build of the current working tree) · **Date:** 2026-11-22.

## Method and build provenance

| | |
|---|---|
| Served shared build | `dist-app` built 12:09:12 from HEAD `90e0c49` + working tree |
| My audit build | `90e0c49` + working tree at 12:20, built with `vite build --config vite.app.config.ts --outDir research-cache/research/dist-app`, served on **4404** by `research-cache/research/serve.mjs` |
| Why two | The shared `dist-app` was **11 minutes older than `src/ui/styles.ts`**. My first pass measured the stale build and produced three findings that are already fixed in source (blank Export disc, zoom bar on phones, "Pixel-perfect" truncated mid-word). Everything below is re-verified against the 12:20 build; line numbers are current `src/`. |
| Engines | Chromium 159 and WebKit (Playwright 1.65), DPR 1–3, touch and fine pointers |
| Screenshots | `docs/iterations/iteration-4/shots/research/r2-*.png` (current build). `01–24*.png` are the first pass on the stale build and are only cited when a finding persisted. |
| Impeccable | `context` + `detect --json src/ui` (Assessment B). `/impeccable critique` methodology used for the heuristic/persona analysis below. Detector result is advisory-only: 9 radii and 7 colours outside the DESIGN.md token set (see NICE 6). |
| Limits | No pen hardware, no screen reader (QA owns axe/SR), no interviews. Online sources read 2026-11-22. |

**Known-good and do not re-litigate** (verified on the 12:20 build; iteration 3 items that now pass): Export defaults to 1× with presets, a numeric field and Cancel; modal dialogs trap Tab and return focus to the canvas on Esc; Layers has a close control; the shortcuts sheet is 640 px, two columns, sticky **Done**; the colour popover becomes a bottom sheet at 393 px; the checkerboard is now one cell per document pixel at high zoom (the plaid/beat problem is gone — this is a big visual win); palette swatches are 44 px on coarse pointers; `theme` changes repaint the canvas; CORS failures produce a typed, human `ImageLoadError`; palm rejection and "pen takes over from a resting finger" are implemented in `viewport.ts:706-714`; the canvas is `role="application"` with an accurate label.

---

## What pixel artists actually need in 2026 — and where we stand

Sources in §Sources. "2026 norm" is what a current free/paid editor ships, not what we should clone.

| Capability | Ours (12:20 build) | 2026 norm | Verdict |
|---|---|---|---|
| Pencil / eraser / fill / picker / shapes / select / move | Yes | Yes | Strong |
| Right-click paints the secondary colour | **Yes** — verified via export: `#ff0000` at (8,4), exactly `[255,0,0,255]` (the on-screen near-black pixel is the 85 % brush preview of the *next* stroke over the red) | Aseprite, Pixelorama, Pixquare | Strong |
| Eyedropper selects the matching palette entry | **Yes** — picking `#c24a3f` sets swatch 8 `aria-selected=true` | Aseprite parity | Strong |
| Symmetry / mirror | **Yes**, but the two glyphs are swapped and the labels are invisible on touch | Aseprite, Pixelorama, Pixquare ("unlimited axes") | Right feature, broken signifiers |
| Pixel-perfect | Yes, on by default, **unreachable at ≤360 px** | Aseprite per-tool, default off | Missing on small phones |
| Alpha lock (lock transparency) | **No** — only a full layer lock | Aseprite's #2 open request (65 👍), Pixquare ships it | **Missing essential** |
| Palette lock / snap to palette | **No** | Game-dev checklists require it; Procreate is criticised for lacking it | **Missing** |
| Lospec palette import | **No** (`.hex`/`.gpl` file only) | **Pixquare advertises "Color palette from Lospec"**; Lospec's own editor is discontinued | **Missing table stake** |
| Recent colours | No | SpritePilot keeps 16 | Missing convenience |
| Tiled preview | No | Pixaki, GameShipKit, Aseprite | Deferred (adds chrome) |
| Sprite-sheet columns + JSON metadata | PNG only | Game-dev checklists ask for JSON | Partial |
| 4K / high-DPI chrome | Scales by CSS (no blurry bitmap UI), but 13 px at 3840×2160 @1× | Aseprite's chronic complaint (2023–2026 threads) | Differentiator, but small at 4K |
| Touch-portrait support | Yes (a real differentiator; Piskel's own site says "best used in a desktop browser and in landscape") | Piskel/Pixilart weak | Strong |
| Work never lost | Document-scoped IndexedDB recovery + project save | Pixilart "Lost my progress" threads | Strong, under-signalled |
| Help on a phone | **None** — the shortcuts sheet is removed on coarse pointers | Every peer ships a help sheet | **Missing** |

**Add next:** alpha lock → Lospec import → palette lock. **Do not add:** filters, tilemap layers, text, AI, custom brushes, reference overlay. None is needed to finish a sprite, and each adds chrome the brief forbids.

---

## What embed SDK users want — and where we stand

The open issue queues are unambiguous. Filerobot's most-reacted requests are *"Feature request: Control tools that are shown"* (#317), *"Is it possible to add new custom tabs and tools?"* (#270), *"Change Layout"* (#289), and *"Initial scaling/quality"* (#454). TUI's are *"Implement Image Resize"* (#100), *"Zoom feature"* (#95), and two "is this still maintained?" threads (#927, #899). None of that is about features; it is about **control of the surface and trust in maintenance**.

| Embed need | Ours | Evidence |
|---|---|---|
| Small, lazy bundle, no framework coupling | **2.3 KB + 38 KB**, zero deps, Shadow DOM, SSR-safe | README, ADR-0006; TUI's top complaints are React versions and abandonment |
| Control which tools/layout the host shows | **No** `features`/tool subset; only `chrome="full|minimal|none"` | Filerobot #317/#270/#289 — same ask, 2022–2026 |
| Host-owned storage + save lifecycle | **Yes** (`onSave`, `waitUntil`, `getProject`, `markSaved`, typed `dirty`) | Better than Filerobot's `Discard changes?`-after-save bugs |
| Drive a custom chrome | **Yes** now: `getState`, `setTool`, `setColor`, `setBrushSize`, typed events | `element.ts:241-263`; docs updated at `90e0c49` |
| Docs match the code | **No** — `public-api.md:73` promises tool ids the implementation rejects (MUST 9) | `ToolId` = `pencil|eraser|fill|picker|shape|select|move|hand` |
| CORS, CSP, sizing guidance | **Yes** | `docs/guides/embedding.md` §Images from other origins, §CSP |
| Pixel-exact output | **Yes**, and the API default is 1× | Export dialog default 1× verified |
| Scaled output in `onSave` | No (`saveScale`) | Hosts must call `exportImage({scale})` |
| Theme at runtime | **Yes** (verified: matte `236,236,240` → `22,22,24` after `theme="dark"`) | fixed since iteration 3 |
| Any help/docs UI inside the component | No, and none on touch | acceptable for embeds, not for the standalone |

**One API bug worth more than a feature:** `setTool("line")`, `"rect"`, `"ellipse"`, `"wand"` throw `RangeError` (MUST 9). A host that follows our own docs gets a crash on first use — the worst first impression an SDK can make.

---

## Apple pro-app conventions still missed

Checked against `docs/research/apple-design-research.md` (HIG pages dated 2025-09-09 to 2025-12-16) plus macOS 27 **Golden Gate** (WWDC26, shipping autumn 2026; MacRumors 2026-06-09).

| Convention | Ours | Fix |
|---|---|---|
| Tooltips carry the control's name **and** shortcut; touch gets a long-press equivalent | Native `title` only; **0** `role="tooltip"` nodes after 1.2 s hover; nothing at all on touch | NICE 1 |
| Every toolbar command also exists in a menu (macOS rule) | Mirror, pixel-perfect and symmetry have no menu item; on touch they are icon-only | MUST 7 moves them into a labelled Options sheet; add View → Symmetry |
| One prominent action, trailing | One filled primary (Export) ✓; the tinted Pixel-perfect chip is quiet ✓ | keep |
| Symbols, not text, beside symbols in one group | Trail is all text+icon at ≥1000, all icon-only below ✓ | keep |
| Sheets have a title, a visible exit, and modal semantics | Colour sheet has none of the three (MUST 6); shortcuts sheet now has all three ✓ | MUST 6 |
| Popovers at regular width, sheets at compact | Colour picker: popover on desktop, sheet on phones ✓ — but the sheet is a popover in disguise | MUST 6 |
| Golden Gate favours **docked, edge-to-edge sidebars**, uniform toolbars, less rounding | Layers floats (owner-pinned Studio). Defensible for canvas-first, but it is now the *only* Tahoe-era panel in the product | keep, but revisit if the owner wants GG parity |
| "Avoid instructional text in the toolbar" | Eyedropper capsule says "Right-click picks the second colour" | NICE 4 |
| Document, not app, is the window title | Tab is always "Pixel Editor" | NICE 8 |
| Dense chrome scales with the platform, not with pixels | 13 px/32 px at 3840×2160 @1× | NICE 5 |

**Where we are ahead of Apple's own guidance:** no glass, no blur, no decorative gradients, near-opaque floating groups, one accent, 44 pt on coarse, and real palm rejection. The Studio direction survives this audit better than most of the implementation.

### Design health (Nielsen, adapted for an Operate surface)

| # | Heuristic | Score | Key issue |
|---|---|---|---|
| 1 | Visibility of system status | 3 | Dirty dot, coords, typed notices, playback — but no restore confirmation and no zoom state on phones |
| 2 | Match system / real world | 2 | "16²", "Same colour", "Second colour", swapped mirror glyphs |
| 3 | User control and freedom | 3 | Undo, Esc, focus trap, close controls — but the colour sheet's exit is undiscoverable and one control is clipped at ≤360 |
| 4 | Consistency and standards | 3 | The most consistent chrome in the project's history; four label drifts remain |
| 5 | Error prevention | 2 | Confirm-on-close, memory budget, export validation — but no palette lock, pixel-perfect silently edits strokes, presets are mislabelled |
| 6 | Recognition rather than recall | 2 | Icon-only rail, zero tooltips, three advanced icons, no help on touch |
| 7 | Flexibility and efficiency | 3 | Rich shortcuts, keyboard crosshair, API setters — no tool subset or customisation |
| 8 | Aesthetic and minimalist design | 4 | Genuinely excellent: canvas-first, one accent, quiet chrome, no decoration |
| 9 | Error recovery | 3 | Typed load errors, CORS copy, recovery, notices — silent restore |
| 10 | Help and documentation | 2 | Strong desktop sheet; absent on touch; no contextual help at all |
| **Total** | | **27/40** | Top of "Acceptable", one point from "Good". Every 2 is a **naming, help or touch** failure — none is visual craft. |

---

## Red-team of iteration 3's decisions

| Decision | Verdict now | Evidence |
|---|---|---|
| **E5** selected layer row uses a tint, not solid blue | **Holds** | `rgba(10,132,255,0.22)` measured; reads clearly (`r2-19-layers-open.png`) |
| **B3** colour well moves to the trailing bar on compact | **Holds, but the well still does not read as colour** | `r2-10-first-run-393.png`, `r2-14/15` crops |
| **B2** short hosts get a 2-column rail | **Holds; well and primary colour are inside the rail** (measured 67–111 in a 12–118 rail) | `r2-04-landscape-852x393.png` |
| **E1** lighter checkerboard | **Holds, and the alignment fix finished the job** | one cell per doc pixel at 2000 % (`r2-08`) |
| **MUST 6 (it3)** Export becomes the single primary | **Holds** — Export shows its share glyph on every width now | `r2-02`, `r2-03` |
| **MUST 9 (it3)** label or menu the compact Pixel-perfect | **Regressed differently**: now an unlabelled icon at 393, and clipped off the bar at ≤360 | MUST 2, MUST 7 |
| **MUST 10 (it3)** 44 px dialog targets on touch | **Not done**: New presets 45×32, Canvas anchors 26×26 | MUST 3 |
| **"Pixel-perfect on by default is the pro choice"** | **Still contested.** Aseprite defaults its freehand algorithm to 0 and exposes it per tool; ours is on, and its only explanation is an aria-label | NICE 4 |
| **"The shortcuts sheet is the help surface"** | **False on touch** — the row is removed for coarse pointers, and the zoom bar is now hidden on phones, so pinch/pan are documented nowhere and signalled nowhere | MUST 4 |
| **"320×320 is a supported embed size"** | Reachable, but the rail sits **3 px** from the host edge (12 px rhythm at every other size) | NICE 2 |
| **"The colour popover is fine as a sheet"** | It is a sheet-shaped *popover*: decorative grabber, no title, no Done, no dialog role, first canvas tap swallowed | MUST 6 |
| **"Panels are dismissible"** | Yes now | — |
| **"`chrome:"none"` over-promised"** | Fixed by real setters — but the docs name ids that throw | MUST 9 |

---

## MUST findings (ranked by impact)

### MUST 1 — The two mirror glyphs are swapped relative to their labels
**Evidence.** In the options bar, the first button is `aria-label="Mirror left and right (Shift+S)"` but its icon has a **horizontal** dashed axis with triangles above and below; the second, `"Mirror top and bottom"`, has the **vertical** axis. Pressing the first sets `mirrorX: true` (verified via `getState()`). So the symbol says "mirror top/bottom" while the action mirrors left/right. In a pixel editor, mirror axes are drawn on the canvas (`drawMirrorAxes`, `viewport.ts:445`) — the wrong axis appears while an icon claims otherwise. `r2-13-mirror-icons.png`.
**Cause.** `workspace.ts:771` passes `"flipH"` for the X mirror and `:772` `"flipV"` for Y; `icons.ts:48-49` holds Lucide geometry whose axis is the opposite of the name (the key named `flipH` draws a horizontal axis).
**Fix.** Swap the two glyph keys so the vertical-axis glyph sits on the "left and right" button:
`workspace.ts:771` → `t("Mirror left and right (Shift+S)", s.mirrorX, "flipV", …)` and `:772` → `t("Mirror top and bottom", s.mirrorY, "flipH", …)`, then rename the keys in `icons.ts` (`flipH` ↔ `flipV`) so the names stay truthful. Add a unit test asserting the `mirrorX` button's SVG contains the vertical axis (`M12 …v` paths).

### MUST 2 — The Pixel-perfect control is off the bar at 320 and 360 px
**Evidence.** At 320 the options capsule is 296 px wide (12…308) and the `[aria-label="Pixel-perfect"]` button occupies 310…354, i.e. **entirely outside** the bar; a dangling separator is the last visible thing (`r2-12-ctx-clipped-320.png`). The bar has `overflow-x: auto`, so the control is *technically* reachable by swiping sideways inside the capsule — with a 2 px invisible scrollbar and no fade, nobody will. Measurements at 320 and 360 in `research-cache/research/ctx320-current.mjs`; class list is `app tight tighter` with **no** `ctx-icons` / `ctx-collapsed`, although `scrollWidth 347 > clientWidth 294`.
**Cause.** `layoutChrome` decides with `ctx.scrollWidth > ctx.clientWidth + 1` (`workspace.ts:381,383`) on a bar whose width and content widths change across two reflows (`ctx-icons` first, then `ctx-collapsed`); at these sizes the final measurement lands in the "fits" state and both classes stay off. The check is also blind to a child laid out past the right edge.
**Fix (one line, plus a truthful measurement):**
1. Collapse by width, using the mechanism that already works at 320×320. Change `workspace.ts:393` to:
```ts
if (ctxOverflow || ar.width < 400 || ar.height - ins.top - ins.bottom < 112) {
```
Then `ctx-collapsed` hides the bar and shows the existing **Options** pill, which already lists the tool name, size, both mirror toggles and Pixel-perfect (Pixel-perfect is labelled there; the mirror pair is not — see MUST 7). No new CSS, no `hidden`-attribute override.
2. Make the overflow test see a child past the right edge (`workspace.ts:381-383`): replace `scrollWidth` with
`const last = [...ctx.children].filter(e => e.getBoundingClientRect().width).at(-1); const ctxOverflow = !!last && last.getBoundingClientRect().right > ctx.getBoundingClientRect().right - 6;`
Add a device-matrix assertion at 320 and 360 that every `.ctx` child's right edge is inside the bar (the existing `hidden` check misses this because the bar is a scroller).

### MUST 3 — Touch dialog targets are still under 44 px — the intent exists but loses the cascade
**Evidence (393×852, `hasTouch`):** New sprite presets are **45×32** (`16²…256²`) and Canvas-size anchor cells are **26×26** (labels now correctly "Top left…Bottom right"). Measured in `research-cache/research/dialogs-phone.mjs`; `r2-17-phone-new.png`, `r2-18-phone-canvas.png`.
**Cause (this is why it has survived two iterations).** The coarse block at `styles.ts:149-161` *already* sets `.anchor-grid button { width: 44px; height: 44px }`, but the unconditional base rule at `styles.ts:440-441` comes **later in the sheet with the same specificity**, so 26 px wins. Every other rule in that coarse block that needs to beat a later base rule uses `!important` (`.colors .target`, `.hue`, `.knob`, `.timeline .ms input`) — the two anchor rules are the only ones that forgot. `dialog .presets button` (32 px at `:439`) has no coarse override at all.
**Fix.** In the coarse block, either move these after line 442 or match the block's existing convention:
```css
.anchor-grid { grid-template-columns: repeat(3, 44px) !important; }
.anchor-grid button { width: 44px !important; height: 44px !important; }
dialog .presets button { height: 44px !important; min-width: 44px !important; padding-inline: 10px !important; }
```
At 393×852 the New dialog is 345×~320 and grows by one preset row (+12 px) after reflow — still fits. Extend the device matrix's target check from `.float button, .float input` to `dialog button, dialog input, dialog select` so this cannot regress again.

### MUST 4 — On a phone there is no help, and no discoverable zoom
**Evidence.** On a coarse pointer the Document menu drops the "Keyboard shortcuts" row (`workspace.ts:1433`), and `styles.ts:587` hides the zoom capsule on touch phones. Result at 393: no help entry anywhere; the only zoom affordance left is "Fit to window" in the Document menu, so step zoom and pinch exist but are documented and signalled nowhere. The sheet that does exist never mentions pinch, two-finger pan or any touch gesture. Menu capture: `r2-11-phone-docmenu.png` (items end at "Show timeline").
**Fix.**
- Always include a help row on coarse pointers: add `{ label: "Gestures & shortcuts", icon: "keyboard", run: () => this.openShortcuts() }` to the Document menu (`workspace.ts:1400-1434`), and drop the `matchMedia("(pointer: coarse)")` guard that removes it.
- Add a **Gestures** group as the first section of `openShortcuts` (`workspace.ts:1978`) with three rows that are true today: `Pinch — zoom`, `Two-finger drag — pan`, `Two fingers while drawing — the stroke is cancelled`. Do not invent gestures that are not implemented.
- On touch, hide the `kbd` column in the sheet (the `.menu .kbd` rule already does this for menus, `styles.ts:414`); keep the gesture rows and the tool names.

### MUST 5 — The colour well does not read as two colours
**Evidence.** Dark: the white secondary is 60 % hidden behind the primary, so the pair reads as a **moon** (`r2-14-well-dark.png`). Light: the white secondary is invisible against the white rail, leaving a black square with a double border (`r2-15-well-light.png`). This is the only colour entry point, next to the primary creation tool, in the first five minutes.
**Fix.** `styles.ts:300-304` — put both swatches on a small backplate and stop hiding most of the secondary:
```css
.well { background: var(--pe-fill-2); }           /* plate makes white-on-white visible */
.well .a, .well .b { width: 18px; height: 18px; border-radius: 5px; }
.well .a { left: 4px;  top: 4px; }
.well .b { right: 4px; bottom: 4px; }
```
and in the trailing bar (`styles.ts:536-538`) keep 17 px swatches at `left: calc(50% - 12px)` / `right: calc(50% - 12px)`. Add a permanent `outline: 0.5px solid var(--pe-separator)` on `.b` so it survives any host surface. With these offsets only 4 px of each 18 px square is covered, so both read as swatches in either theme; check at 1× and 2×.

### MUST 6 — The phone colour sheet is a popover wearing a sheet's clothes
**Evidence.** At 393 the picker is 369×596 anchored to the bottom (`r2-06-phone-colour.png`). It has a **decorative grabber** (`styles.ts:561` is a `::before` pseudo-element; no drag handler exists anywhere in `openColors`), **no title**, **no Done**, **no scrim**, `role="dialog"` on an inner div but no `aria-modal`, and the first tap on the canvas above it closes the sheet without painting (verified: `popOpen=false`, `dirty=false`). So the affordance promises drag-to-dismiss that does nothing, and the exit is undiscoverable.
**Fix — pick one, not both:**
- **Implement it** (preferred, Apple sheet behaviour): make the grabber a real handle. On `pointerdown` inside `.pop:has(.colors)::before`'s 24 px hit band, translate the sheet with the drag, dismiss past 96 px or 0.5 px/ms, else spring back; keep tap-outside. Add `role="dialog" aria-modal="false" aria-label="Colour"`, move focus to the primary target on open and back to the well on close, and add a 13 px/600 "Colour" header row with a "Done" pill in the trailing corner.
- **Or remove it:** delete `styles.ts:561` (the pseudo-grabber) and add the same header + Done row.
Either way, dim the stage behind the sheet at `rgba(0,0,0,.18)` so the sheet has a boundary without a full scrim.

### MUST 7 — The options bar spends 60 % of its width on advanced settings, unlabelled
**Evidence.** At 393 the capsule is `− 1 px + | ⇕ ⇔ | ●` (pixel-perfect shown as an icon-only tinted circle). Mirror ×2 and pixel-perfect are advanced; the only essential (brush size) is on the left. None has a tooltip on touch (`role="tooltip"` count = 0). At 320 two of the three advanced controls are clipped (MUST 2). Compare Pixquare's stated philosophy — "only show the essentials, everything is collapsible" — and our own PRODUCT.md principle 2.
**Fix.** At `@container pe (max-width: 640px)` and `(pointer: coarse)`, hide the mirror pair and pixel-perfect from the bar and rely on the existing **Options** pill (it already surfaces all three; Pixel-perfect is labelled there, the mirror pair is not: `r2-16-options-pop.png`). Then the bar is `− 1 px +` and an `Options` pill; give the popover visible labels: "Mirror left–right", "Mirror top–bottom", "Pixel-perfect — removes doubled corner pixels". This removes two controls from the smallest screens, fixes MUST 2 by construction, and gives every advanced control a name.
Also add the same labelled rows to the desktop options popover so the mechanism is consistent, and keep the two icon toggles on desktop where the labels fit.

### MUST 8 — No Lospec palette import (the audience's platform)
**Evidence.** 2026 iPad peers advertise Lospec import as a headline feature (Pixquare: "Color palette from Lospec ✪"); Lospec's own editor is **discontinued**; Lospec is the palette platform the audience actually uses. Our palette menu is file-only: "Load palette…", "Save palette (.hex)", "Colours used in image", "Default palette" (`workspace.ts:1494-1496`), and the failure copy says "Use .hex … or GIMP .gpl" (`:2074`). The Lospec endpoint is CORS-open, so no proxy is needed:
`GET https://lospec.com/palette-list/<slug>.json` → `{ name, author, colors[] }`, `access-control-allow-origin: *` (verified 2026-11-22, Endesga 32).
**Fix.** Add one row to `openPaletteMenu`: **"Load from Lospec…"** → a prompt/dialog with a single field, "Paste a Lospec palette link or slug", accepting `endesga-32`, `https://lospec.com/palette-list/endesga-32` or `…/endesga-32.hex`. Parse the slug with `/(?:palette-list\/)?([a-z0-9-]+)(?:\.(?:hex|json|png))?$/i`, `fetch(...json)` with a 8 s timeout, validate `Array.isArray(colors) && colors.length <= 256`, then `doc.setPalette(colors.map(parseHex).filter(Boolean), "Load palette")` and notify `Loaded "Endesga 32" · 32 colours`. Errors: 404 → "That palette wasn't found on Lospec."; network → "Couldn't reach Lospec — check your connection or use a .hex file." Put the same import on the API as `loadPalette(urlOrHexText)`? No — keep the API surface small; this is UI-only for now.
**Why it matters more than a feature:** it is one field, no new panel, and it turns "a nice editor" into "the editor that speaks my workflow".

### MUST 9 — `public-api.md` documents tool ids that throw
**Evidence.** `docs/architecture/public-api.md:73` says `setTool` accepts `pencil, eraser, fill, picker, line, rect, ellipse, select, wand, move, hand`. The implementation validates against `ToolId` (`types.ts:71`: `pencil|eraser|fill|picker|shape|select|move|hand`) and throws `RangeError("Unknown tool "…"")` for anything else (`workspace.ts:2232-2234`). A host following the docs crashes on `setTool("line")`.
**Fix (code, keeps the docs' nicer vocabulary):** accept aliases in `Workspace.setTool`:
```ts
if (tool === "line" || tool === "rect" || tool === "ellipse") {
  this.editor.setTool("shape");
  this.editor.updateSettings({ shapeKind: tool === "line" ? "line" : tool });
  return;
}
if (tool === "wand") { this.editor.setTool("select"); this.editor.updateSettings({ selectMode: "wand" }); return; }
```
and mirror the same mapping in `PixelEditorElement.setTool`'s TypeScript overload (`tool: ToolId | "line" | "rect" | "ellipse" | "wand"`). Add a unit test for each alias and one asserting a truly unknown id still throws.

### MUST 10 — Alpha lock is missing from a shading-first tool
**Evidence.** The Layers panel exposes only a full lock (`aria-label="Lock Layer 1"`), opacity, visibility, rename, duplicate, delete. Aseprite's **"Mask Layers + Transparent Pixel Lock"** is its #2 most-reacted open issue (65 👍, open since 2014, still updated 2026-10-27); Pixquare lists "alpha-lock" among its essentials. Shading a sprite without alpha lock means either selecting the shape first or repainting edges by hand.
**Fix (smallest honest version).** Add a third row action to each layer row: `aria-label="Lock transparency for <name>"`, icon `lock` with a diagonal bar / half-filled square, `aria-pressed`; store `layer.alphaLock` in the document + project format (version bump is additive); in the paint path, multiply the stroke's coverage by the destination alpha for every tool except eraser (eraser still erases). Keyboard: `Shift+L` toggles it for the active layer; menu: Layers → "Lock transparency". Ship it as one 44 px icon (no new panel) so the row becomes thumb, name, eye, alpha-lock, lock.
If the engine work is too large for this iteration, **do not fake it**; instead put "Lock transparency" in the layer menu as a disabled row with a tooltip "Coming next" — no; better to ship nothing than a disabled tease. Rank it below the defects.

---

## NICE findings

### NICE 1 — No tooltips anywhere; nothing on touch
Native `title` only (0 `role="tooltip"` after a 1.2 s hover). The rail (7 icons), the mirror pair, the collapsed Pixel-perfect, the move tool's flip/rotate, the timeline's transport and the compact bar are all icon-only. On touch, `title` never appears.
**Fix.** A 40-line tooltip primitive: on `pointerenter` after 300 ms (`@media (hover: hover)` only), show a `role="tooltip"` bubble at 12 px/500 on `--pe-surface-solid`, 6 px radius, 500 ms auto-hide; content = label + right-aligned `<kbd>` from the same table used by the shortcuts sheet. On coarse pointers, bind `pointerdown` + 500 ms hold to the same bubble, cancelled on move > 6 px. Apply to `.rail button`, `.ctx button:not(.toggle)`, `.zoombar button`, `.timeline button`, `.trail button`. Remove the raw `title` attributes once the custom tooltip exists (they double-show on desktop).

### NICE 2 — The rail breaks the 12 px rhythm at 320
At 320 the dock is 314 px wide at x=3 — a **3 px** edge. At 393 it is 318 px centred with 38 px each side, so the 12 px rhythm is only broken on the narrowest hosts. The cause is `styles.ts:588-590`: below 360 px the dock switches to `left: var(--pe-safe-l); right: var(--pe-safe-r)` with `max-width: calc(100% - 4px …)`, which leaves 2 px of padding plus 1 px of border.
**Fix.** At ≤360 keep the 12 px inset and wrap instead: `max-width: calc(100% - 24px)`, `padding: 4px`, `gap: 0`, and let the 7 tools break 4+3 (`flex-wrap: wrap` is already on) with 42 px buttons; or split into two capsules (drawing / selection). Add a device-matrix assertion `rail.x >= 11.5 && rail.right <= app.width - 11.5` for every profile — the matrix currently only checks that the rail is *inside* the host.

### NICE 3 — Copy and labels that mislead
| Now | Problem | Change to |
|---|---|---|
| New sprite presets `16²`, `24²`, `32²` (`workspace.ts:1833`) | 16² = 256; the preset sets 16 × 16 | `16 × 16`, `24 × 24`, … |
| "Same colour" (fill mode, `:843`) and "Same-colour select" (`:873`, sheet `:1979`) | "Same as what?" Two different meanings share a phrase | Fill: "Every matching pixel"; Select: "By colour" |
| "Second colour" (`:1834`, sheet `:1980`) vs "Secondary colour" (API) | Two names for one concept | "Secondary colour" everywhere |
| "Fit to window" (Document menu) vs "Fit to screen" (zoom menu, `:1442`) | Same command, two names | "Fit to window" |
| "Clear" + Delete (`:1981`) | Deletes pixels, not the selection | "Delete pixels" |
| "Animate" (bar) vs "Show timeline" (menu) | Same toggle, two nouns | "Show timeline" in both, or "Animate" in both |
| "New sprite" / "Canvas size" / "document" / "image" | Four nouns for the same object | "Canvas" for the surface, "document" for the file |
| Eyedropper capsule: "Right-click picks the second colour" (`:850`) | Instructional text in a toolbar; Apple anti-pattern | show nothing; move it to the tooltip |
**Fix.** One sweeping pass through `workspace.ts` label strings; no layout change. Keep "Pixel-perfect" (audience term) but add the explanation in the options sheet.

### NICE 4 — Pixel-perfect deserves a sentence, not a default
It is on, unlabelled at 393, and silently removes deliberate corner pixels. Aseprite defaults its algorithm off; our own tooltip-less icon means a beginner can change their line quality without ever knowing why.
**Fix.** Default off (Aseprite parity) or keep on for 1 px only; in the Options sheet, label it "Pixel-perfect — removes doubled corner pixels" with a one-line caption; add `aria-describedby`.

### NICE 5 — A 4K-at-100 % escape hatch
At 3840×2160 DPR 1 the chrome is 13 px text, 32 px controls, 44 px bars — legible but small (Aseprite's most persistent complaint is exactly this). We cannot fix the OS, but we can expose scale:
**Fix.** Add `--pe-ui-scale: 1` and derive `--pe-ctl: calc(32px * var(--pe-ui-scale))`, `--pe-tool: calc(40px * ...)`, and the type sizes from it; set `--pe-ui-scale: 1.25` in `@container pe (min-width: 3000px)` with `@media (pointer: fine)`. Document it in `embedding.md` so hosts with dense screens can opt in. Verify nothing clips at 1.25 (lead/trail/ctx will grow ~25 %).

### NICE 6 — Radius and colour token drift
`impeccable detect --json src/ui` reports **9 radii** (11, 15, 18, 22, 12, 6, 5, 6, 24 px at `styles.ts:217,223,246,298,300,302,371,439,580`) and **7 colours** (`#f00 … #f0f` and `#ccc`, all in the colour-picker gradients at `:474-475`, which are *data*, not chrome). The radii are real drift: switches use height/2 (correct capsules) but the scale in DESIGN.md has no capsule or 5/6 px step, so every audit re-flags them. The colour hits are false positives — add an ignore rule for `.sv/.hue/.alpha` gradients.
**Fix.** Add `capsule: 999px`, `micro: 6px`, `field: 8px` to DESIGN.md's `rounded` scale and replace the literals with `var(--pe-r-*)`; add `.impeccable` ignore entries for the three gradient rules. This retires the deferred "radius-scale cleanup" in one commit.

### NICE 7 — The New sprite dialog's alignment
At 393 the label column is ~150 px, the fields start at 135 px inside the dialog, "px" dangles at the far right, and the seven presets break 5+2 with a ragged second row (`r2-17-phone-new.png`).
**Fix.** Two-column grid `minmax(72px, auto) 1fr` with 12 px gaps; put the presets in a full-width row under the size fields (`grid-column: 1 / -1`) with `grid-template-columns: repeat(4, minmax(0,1fr))` and 44 px height; move "px" into the second field's suffix (or drop it — the labels say pixels). Same treatment for Canvas size.

### NICE 8 — The document never reaches the tab title
`document.title` is never set (no reference in `src/`); the tab is always "Pixel Editor", even after rename. Apple: the document, not the app, is the title.
**Fix.** In the standalone (`app/main.ts`), build the title as `title + (dirty ? " — Edited" : "") + " · Pixel Editor"` and assign it to `document.title`, updated from `dirtychange`/`documentchange` and after rename. Leave the embed alone (the host owns its tab).

### NICE 9 — Palette lock and recent colours
No way to guarantee a sprite stays on its palette; every hex/spectrum pick can drift off-palette. No recent strip.
**Fix.** Palette menu → checkable **"Lock to palette"** (off): commit new primary/secondary to the nearest palette entry (CIE76 distance, sRGB), show a small lock beside "Palette"; keep the picker usable for editing a swatch. Add a **Recent** row of the last 8 committed colours above the palette grid (20 px swatches, `--pe-fill-2` plate).

### NICE 10 — Sprite-sheet columns and JSON metadata
Export offers PNG/GIF/sheet but no columns control and no metadata. Game-dev checklists ask for both. **Fix.** In the Export dialog when format is sprite sheet: a `Columns` stepper (1…frames, default `ceil(sqrt(frames))`) and a `Metadata (.json)` checkbox that downloads `{ image, frameWidth, frameHeight, columns, frames: [{ index, duration }] }` next to the PNG. Keep the dialog's current one-screen layout by putting them on the Scale row's spare column.

### NICE 11 — The rotation flake: a proven blind spot in `settle()`
The goal names the WebKit foldable rotation check. I could not reproduce it (42/42 runs at 12 workers; 6/6 in isolation), but I can prove the harness can sample a transitional layout:
- Trace at 673×841 → 841×673: in one frame the app class changed (`ctx-below` removed) and `.ctx` moved from y=68 to y=12 **while `data-view` was byte-identical**. `settle()` (`test/devices/devices.spec.ts:75-86`) samples *only* `data-view`, but `check()` asserts chrome geometry and artwork coverage. Any transition where chrome moves before/after the refit can therefore be measured mid-flight. Under load, the extra frame is exactly what pushes it past the 3×60 ms stability window.
**Fix.** Make the stability signal the union of what `check()` asserts:
```ts
const snap = await page.evaluate(() => {
  const root = document.querySelector("pixel-editor")!.shadowRoot!;
  const view = root.querySelector(".stage canvas")!.getAttribute("data-view") ?? "";
  const floats = [...root.querySelectorAll(".float")].map(e => {
    const r = e.getBoundingClientRect();
    return `${Math.round(r.x)},${Math.round(r.y)},${Math.round(r.width)},${Math.round(r.height)}`;
  }).join("|");
  return `${view}#${(root.querySelector(".app") as HTMLElement).className}#${floats}`;
});
```
and require 3 identical samples of that string. Also add `await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))))` after `setViewportSize`. This removes the harness's dependence on which of two independent layout signals settles last.

---

## Proposed removals (simplicity first)

1. **Remove the two mirror toggles and Pixel-perfect from the options bar at ≤640 px and on coarse pointers.** They move into the existing labelled **Options** sheet. Net −2 controls at the smallest sizes, fixes MUST 2, and gives the three advanced options names. (MUST 7)
2. **Remove the decorative grabber** on the colour sheet, or make it real. A control that looks draggable and is not is worse than no handle. (MUST 6)
3. **Remove the Eyedropper's instructional hint** from the options capsule; it is a 305 px bar with no options. (NICE 3)
4. **Remove the duplicated `100 %` caption** under each layer name while the same figure sits at the end of the opacity row; keep the caption only for Locked/Hidden.
5. **Do not ship:** a tool-subset `features` option this iteration (it is the right next API, but it needs dead-control discipline first); tilemap/tileset modes; indexed mode; Aseprite-file import; reference images; a gesture pad. Each is a real competitor feature and each breaks "fewer, better" at our size.

---

## Sources

All accessed 2026-11-22. Publication dates where the page states them.

**Pixel-art practice and competitors**
- the-pixel.art, *The Best Pixel Art Editors in 2026* (updated 2026-11-15): https://the-pixel.art/articles/best-pixel-art-editors/
- Lospec, *Lospec Pixel Editor* — "no longer being developed", desktop-only: https://lospec.com/pixel-editor/
- Lospec, *Palettes API* (JSON/CSV, slug, `Open in Software` URI): https://lospec.com/palettes/api — endpoint checked live: `https://lospec.com/palette-list/endesga-32.json` returns `access-control-allow-origin: *`
- Pixquare, *features* — "Color palette from Lospec ✪", alpha-lock, symmetry with unlimited axes, tilemaps, "only show the essentials": https://www.pixquare.art/
- Pixaki (iPad) — layers, timeline, onion skin, palette tools, tiled preview: https://pixaki.com/ and https://lospec.com/software/pixaki
- Aseprite GitHub, open issues sorted by reactions: *Mask Layers + Transparent Pixel Lock* #459 (65 👍, created 2014, updated 2026-10-27), *Tilemap editor* #977 (192 👍): https://github.com/aseprite/aseprite/issues
- Aseprite Community, *Features* — *Tileset Mode Symmetry* (2026), *Eyedropper – 'top layer'*, *Symmetry to Selection Center*: https://community.aseprite.org/c/features/7
- Pixelorama, *v1.2 release notes* (2026-07-29) — autotiling, blend modes, layer FX, "UI elements … focusable with the keyboard": https://github.com/Orama-Interactive/Pixelorama/releases
- Pixelorama issues: *Mirrored drawing: moving a selection is not being mirrored* #1215, *reference images UX* #1408: https://github.com/Orama-Interactive/Pixelorama/issues
- Piskel issues: *iPad Safari unsupported* #1138 (2024), *hide individual layers* #1181 (2025), *modernization* #1246 (2026); piskelapp.com states "best used in a desktop browser and in landscape orientation": https://github.com/piskelapp/piskel/issues
- Pixilart forum, *Lost my progress* (autosave trust): https://www.pixilart.com/forum/discussions/lost-my-progress-8360
- r/aseprite, UI-scaling threads (2023–2026): https://www.reddit.com/r/aseprite/comments/17hmaja/help_the_scale_is_to_small_i_cant_see_the/ and https://community.aseprite.org/t/ui-scaling-on-4k-monitor/1197

**Embed SDKs**
- Filerobot open issues — *Control tools that are shown* #317, *custom tabs and tools* #270, *Change Layout* #289, *Initial scaling/quality* #454, *CORS* #406: https://github.com/scaleflex/filerobot-image-editor/issues
- TUI Image Editor (archived 2026-09-02) — *Zoom feature* #95 (14 👍), *Image Resize* #100 (17 👍), *Is this library still maintained?* #927/#899: https://github.com/nhn/tui.image-editor/issues
- Our own docs: `docs/architecture/public-api.md`, `docs/guides/embedding.md`

**Apple / platform**
- HIG Toolbars (2025-12-16), Materials (2025-09-09), Popovers, Color, Buttons, Accessibility, Typography — summaries and URLs in `docs/research/apple-design-research.md` §2
- MacRumors, *All the Liquid Glass Changes in macOS Golden Gate* (2026-06-09): uniform toolbars, edge-to-edge sidebars, more opaque glass, less rounding — https://www.macrumors.com/2026/06/09/macos-golden-gate-liquid-glass/
- WCAG 2.2 *Target Size (Minimum)* 2.5.8 (24 px) and *Contrast (Minimum)*: https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html

**Tooling**
- Playwright 1.65, Chromium 159, WebKit; `impeccable detect --json src/ui` (9 radius, 7 colour advisories)
- Local scripts: `research-cache/research/{capture-current,ctx320-current,mirror,sheet,firstclick,dialogs-phone,layers2,optionspop,rotation-trace,rotation-final,pw.config}.mjs|ts`

---

## Summary

1. Audit is of **`90e0c49` + working tree at 12:20** (own build on 4404); the shared `dist-app` was 11 min stale and three "bugs" I first saw are already fixed in source.
2. **MUST 1:** the two mirror glyphs are swapped — "Mirror left and right" draws the top/bottom axis. Two-line fix.
3. **MUST 2:** at 320/360 the Pixel-perfect control is laid out past the bar's right edge, reachable only by an invisible sideways scroll — the `scrollWidth` collapse test misses it.
4. **MUST 3:** touch dialogs still miss 44 px — New presets 45×32, Canvas anchors 26×26. The 44 px anchor rule exists at `styles.ts:159` but the later base rule at `:440` wins the cascade; presets have no coarse rule at all.
5. **MUST 4:** phones have **no help at all** (the shortcuts row is removed on coarse); step zoom and pinch are signalled nowhere.
6. **MUST 5/6:** the colour well reads as a moon or a single black square, and the phone colour sheet has a fake grabber, no title, no Done, no scrim.
7. **MUST 7:** the options bar spends 60 % of its width on unlabelled advanced controls; collapse to the existing Options sheet ≤640 and label the mirror pair there.
8. **MUST 8/10:** Lospec palette import and alpha lock are the two table stakes we lack; Lospec's API is CORS-open and its own editor is discontinued.
9. **MUST 9:** `setTool("line"|"rect"|"ellipse"|"wand")` throws; our docs say it works.
10. Iteration 3 held up better than expected: Export, focus trap, Layers close, shortcuts sheet, checker alignment, palm rejection and theme switching all verify fixed.
11. The WebKit foldable flake has a **provable harness blind spot**: `settle()` watches only `data-view` while `check()` asserts chrome geometry; trace shows chrome moving with an identical `data-view`.
12. Removals proposed: mirror+pixel-perfect out of the compact bar, the fake grabber, the eyedropper hint, duplicate `100 %`.
13. Do **not** add tilemaps, indexed mode, reference images, gesture pad or a tool-subset API this round.
14. Every finding above carries a screenshot, a measurement or a live endpoint in `research-cache/research/`.
15. Verdict: the Studio direction is right and increasingly well executed; the remaining damage is concentrated in **small touch layouts and the vocabulary**, not in the look.

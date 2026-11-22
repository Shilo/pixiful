# Iteration 4 · Design direction review

**Role:** design director (fresh Claude). **Build reviewed:** `dist-app/` as committed at `bbce2ad`, served at `http://localhost:4401/pixel-editor/` on 2026-11-22. **Engine:** Chromium via Playwright, 1× / 2× / 3×, touch emulation, `prefers-color-scheme` light and dark (the standalone app runs `theme="auto"`). **Evidence:** `shots/design/01–36` (38 images), drivers and raw measurements in `research-cache/design/it4/` (`shots.mjs`, `detail.mjs`, `metrics-all.json`, `detail.json`, `detect.json`, HIG extracts `hig-*.json`).

> ⚠️ DEGRADED: single-context (subagent running a brief with the instruction to do the work directly). `/impeccable critique` ran in analysis mode. I wrote Assessment A (design review, screenshots, measurements) before running the detector (Assessment B), so the detector did not anchor it. Nothing under `src/`, `app/` or `test/` was edited.

## Verdict

At 1440 × 900 in dark mode, Studio still reads as an Apple pro editor (shot 01). The defects are **all at the edges of the matrix** that iteration 3 claimed to have closed: touch, compact and light. The worst three are:

1. The one primary action, **Export, is an empty blue disc** at every width from 320 to 999 px. That covers every phone, foldable, iPad portrait and small embed.
2. **"Pixel-perfect" wraps onto two lines and clips** on every coarse-pointer layout.
3. **The light canvas shows a plaid:** the 8 px screen-fixed checkerboard does not line up with the pixel grid.

These are 1-px-craft and first-five-minutes failures on exactly the devices goal 3 names. Below them sits a consistency debt. "On" is drawn four different ways, the menus have stray separators, the Undo button jumps 15 px when the document becomes dirty, and the chrome flickers on every single click.

**Nielsen (Operate):**

| # | Heuristic | Score | Key issue |
|---|---|---|---|
| 1 | Status | 3 | The unsaved dot shifts the layout; no transient HUD while pinching |
| 2 | Real world | 3 | Jargon ("Pixel-perfect") is shown as the most prominent option |
| 3 | Control | 3 | Undo is always reachable; no two-finger-tap undo on touch |
| 4 | Consistency | 2 | Four "on" styles; Redo shortcut differs between menu and sheet; Export icon differs between bar and menu |
| 5 | Error prevention | 3 | Good |
| 6 | Recognition | 2 | Unlabelled primary action on compact layouts; mirror glyphs are ambiguous; tooltips depend on hover |
| 7 | Efficiency | 3 | The shortcuts sheet is single-column and cut off |
| 8 | Minimalism | 2 | Three scale controls in Export; zoom capsule and Fit button on phones; options capsule wraps to 3 rows at 320 px |
| 9 | Recovery | 3 | "Press Esc to cancel" is shown on touch devices |
| 10 | Help | 2 | The start hint covers the artboard on small hosts |

**Total: 26/40.** This is lower than iteration 3's 28, because the matrix was widened rather than because the build regressed.

**Design specificity:** high. The named tool capsule, the circular rail and the crop-mark artboard belong to this product. Making it generic would not help. The work left is to be exact.

**Detector (`impeccable detect --json src/ui`):** 0 errors, 18 advisories.
- 11 radii are off the DESIGN.md scale (`styles.ts` lines 215, 221, 244, 250, 299, 301, 303, 372, 439, 522, 567).
- 7 colour literals at lines 473–474 are hue-gradient stops. These are false positives.

The detector cannot see the visible defects below (an empty button, wrapped labels, the plaid, separators). Every MUST came from looking at the screenshots.

## Ranked list

### 1. MUST: The primary action (Export) renders as an empty blue disc on every compact host

**Evidence:**
- Seen in [19](shots/design/19-phone-320x568.png), [20](shots/design/20-phone-390x844-light.png), [21](shots/design/21-phone-landscape-844x390.png), [22](shots/design/22-fold-673x841.png), [27](shots/design/27-phone-colour-popover.png), [35](shots/design/35-embed-320x320.png) and iPad portrait 820 × 1180.
- At `@container pe (max-width: 1000px)`, `.bar.trail .label-text { display:none }` hides the "Export…" text.
- The only glyph, `span.tightest-only`, is shown only under `.app.tightest`.
- Between those two states the button is `primary` with `padding: 0 14px` and no content. The result is a 72 × 44 blue pill on touch, and nothing tells you what it does.

**Fix** (`src/ui/styles.ts`):
1. Keep the word as long as it fits. Change the 1000 px rule from `.bar.trail .label-text` to `.bar.trail button.labelled .label-text`, so only Layers and Animate collapse. "Export" (77 px) stays text down to 641 px. HIG Toolbars, updated 2025-12-16: use the prominent style "for key actions… so there's a clear focal point" ([developer.apple.com/design/human-interface-guidelines/toolbars](https://developer.apple.com/design/human-interface-guidelines/toolbars), read 2026-11-22).
2. At `@container pe (max-width: 640px)`, add the following, which shows the share glyph in a 44 px circle:
   ```css
   .bar.trail .export-btn .label-text { display: none; }
   .bar.trail .export-btn .tightest-only { display: inline-flex; }
   .bar.trail .export-btn { padding: 0; width: var(--pe-ctl); }
   ```
3. Add a Playwright assertion that every visible `button` has either a visible text node or a visible `svg`.

### 2. MUST: "Pixel-perfect" wraps to two lines and is clipped by the capsule on touch

**Evidence:**
- Seen in [20](shots/design/20-phone-390x844-light.png) (390 × 844), [21](shots/design/21-phone-landscape-844x390.png), [22](shots/design/22-fold-673x841.png), [28](shots/design/28-phone-document-menu.png) and [29](shots/design/29-phone-layers-animate.png).
- At 390 px, "perfect" is cut off at the capsule's right edge.
- `button.toggle` has no `white-space: nowrap`, so the measured `ctx-icons` collapse never triggers: the label wraps instead of overflowing.
- Iteration 3 decision B3 promised icon toggles on compact layouts, and they are not there.

**Fix** (`styles.ts`):
- `button.toggle { white-space: nowrap; flex: none; }`.
- Inside `@container pe (max-width: 640px)` and `@media (pointer: coarse)` inside the `.bar.ctx` context, force the icon form: `button.toggle .label-text { display:none } button.toggle { padding:0; width:var(--pe-ctl) }`. The accessible name stays in `aria-label`.

### 3. MUST: The light canvas reads as plaid, because the checkerboard and the pixel grid are on different pitches

**Evidence:**
- [32-light](shots/design/32-checker-grid-2x-light.png), [15](shots/design/15-desktop-first-run-light-auto.png) and [20](shots/design/20-phone-390x844-light.png). At 2000 % the grid pitch is 20 px against an 8 px checker cell, so 2.5 cells fall inside each pixel and two lattices beat against each other. It is visible in dark ([01](shots/design/01-desktop-first-run-dark.png)) but loud in light.
- In `src/ui/viewport.ts:335` the cell size is fixed at `8 * dpr`.
- The grid colour is a hard-coded `rgba(20,20,30,.16)` (line 370), shared by both themes and drawn over the artwork.

Pixelmator Pro and Aseprite either keep the checker under the grid pitch or snap it to the grid.

**Fix** (`viewport.ts`, render):

```ts
const base = Math.round(8 * this.dpr);
const gridOn = this.grid && z >= 6 * Math.max(1, this.dpr * 0.75);
const cell = gridOn ? z * Math.max(1, Math.round(base / z)) : Math.max(2, base); // snap to whole pixels when the grid shows
```

Tokenise the grid as `--pe-grid`: dark `rgba(0,0,0,.18)`, light `rgba(0,0,0,.07)`. Read it with `cssVar` like the checker.

### 4. MUST: Four different "on" treatments. The One Blue Rule is broken inside a single capsule

**Evidence** ([33-dark](shots/design/33-ctx-states-2x-dark.png), [04](shots/design/04-desktop-layers-animate-dark.png), [07](shots/design/07-export-dialog-dark.png)):

| Control | "On" treatment | Source |
|---|---|---|
| Active tool | Deep blue fill + white | `styles.ts:297` |
| Pixel-perfect / Filled toggles | Blue tint + label | `:538` |
| Layers / Animate | Grey `fill` | `:195` |
| Export scale chips | Blue tint + 600 weight | `:437` |
| Segmented control | Raised white | — |

On first run, the lit "Pixel-perfect" pill is the second-loudest thing on screen after Export ([01](shots/design/01-desktop-first-run-dark.png)), for an option a newcomer does not need. HIG Toolbars (2025-12-16): "Reduce the use of toolbar backgrounds and tinted controls."

**Fix:** keep two states only.
- **Selection in a set** (tool, segmented, scale): the existing deep fill for tools, the raised segment for everything else.
- **Binary toggles** (Pixel-perfect, Filled, mirror, onion, Layers, Animate):
  ```css
  button[aria-pressed="true"]:not(.rail button) { background: var(--pe-fill); }
  button[aria-pressed="true"] svg { color: var(--pe-accent); }
  ```
  The text stays `--pe-label`.
- Delete `button.toggle[aria-pressed="true"] { background: var(--pe-accent-tint) }` and `dialog .presets button[aria-pressed="true"]`, and render the scale presets with `.seg` (see item 9).

### 5. MUST: Undo jumps 15 px when the document becomes dirty

**Evidence:** measured in `detail.json`. The lead capsule grows from 182 to 197 px on the first stroke, and **Undo moves from x = 121 to x = 136**, out from under a pointer that was about to press it ([01](shots/design/01-desktop-first-run-dark.png) against [04](shots/design/04-desktop-layers-animate-dark.png)). This is the deferred "reserved slot" item, and it is a real defect.

**Fix** (`styles.ts`, CSS only):

```css
.doc-btn .dot[hidden] { display: block; visibility: hidden; }
```

The 7 px dot plus its 4 px margin is always reserved. macOS draws the edited state inside the close button for the same reason: nothing moves.

### 6. MUST: The chrome flickers on every click

**Evidence:**
- `.app.stroking .float { opacity: .5; transition: opacity 200ms }` (`styles.ts:393`) starts on pointer-down.
- Pixel art is mostly single clicks of under 150 ms, so every click dims all the chrome partway and brings it back. It is visible while dotting pixels.
- Procreate does not fade at all. Freeform hides its toolbar only during sustained drawing.

**Fix** (`styles.ts`):

```css
.float { transition: opacity 160ms var(--pe-ease); }
.app.stroking .float { opacity: .5; pointer-events: none; transition: opacity 240ms var(--pe-ease) 350ms; } /* only strokes longer than ~350 ms dim the chrome */
```

Reduced motion already zeroes `--pe-dur`. Also zero the delay there: `@media (prefers-reduced-motion: reduce) { .app.stroking .float { transition: none; } }`.

### 7. MUST: The Document menu has a double separator (desktop) and an orphan separator (touch); toggle wording does not match

**Evidence:**
- [06](shots/design/06-document-menu-dark.png): the gap above "Keyboard shortcuts" is 32 px against 20 px for every other group. Two `<hr>` elements are stacked there.
- [28](shots/design/28-phone-document-menu.png): a trailing rule with nothing under it. The cause is the stand-alone `"sep"` at `workspace.ts:1432` followed by a spread that starts with another `"sep"`.
- "Show layers / Hide layers" sits next to "Animate / Hide animation".
- HIG Menus (updated 2026-06-08) asks for "a single, toggled menu item that communicates the current state" ([menus](https://developer.apple.com/design/human-interface-guidelines/menus), read 2026-11-22).

**Fix** (`workspace.ts`):
- Delete line 1432's `"sep",`.
- In `menu()`, drop leading, trailing and consecutive `"sep"` entries (`items.filter((it,i,a)=> it!=="sep" || (i>0 && i<a.length-1 && a[i-1]!=="sep"))`).
- Labels: "Show layers / Hide layers" and "Show timeline / Hide timeline".

### 8. MUST: The shortcuts sheet is one column, clipped at the bottom, has no Done button, and disagrees about Redo

**Evidence:**
- [08](shots/design/08-shortcuts-dark.png): one 460 px column runs off the bottom at "Nudge", with no visible way to scroll or close.
- `dialog { max-width: min(460px, …) }` overrides `.scrim > dialog.wide { inline-size: min(100%, 640px) }`, so `columns: 2 230px` never gets room. Iteration 3's E6 is not actually delivered.
- The sheet lists Redo as `Ctrl+Y` (`workspace.ts:1924`), while the tooltip and menu say `Ctrl+Shift+Z`.

**Fix:**
- `styles.ts`: `.scrim > dialog.wide { max-width: min(640px, calc(100% - 24px)); }`.
- Give the sheet a sticky footer: `dialog.wide .actions { position: sticky; bottom: 0; background: var(--pe-surface-solid); border-top: .5px solid var(--pe-separator); }` with one primary **Done** button.
- `workspace.ts:1924`: `["Redo", \`${mod}${shift}Z\`]`. If Ctrl+Y also works, show it as `Ctrl+Shift+Z / Ctrl+Y`.

### 9. MUST: The Export dialog repeats itself and its edges don't line up

**Evidence** ([07](shots/design/07-export-dialog-dark.png), light crop at `research-cache/design/it4/export-crop.png`):
- Scale is set three ways: preset chips, a slider, and a number field.
- The actions row is inset 16 px against the body's 20 px, so "Download" overhangs the File name field by 4 px.
- The chips are 28 px tall while the other controls are 32 px.
- The slider row has no label but is indented as if it did.

**Fix:**
- `workspace.ts` (`openExportDialog`): **remove the range slider**. Render the presets as a `.seg` radiogroup (1×, 2×, 4×, 8×, Custom). The number field appears only when Custom is chosen, on the same row. The size readout ("32 × 32 px") moves to the right of the row in `label-2`.
- `styles.ts`: `dialog .actions { padding: 12px 20px 20px; }`.

### 10. MUST: On compact hosts the colour popover should be a sheet, and its palette grid leaves a hollow column

**Evidence:**
- [27](shots/design/27-phone-colour-popover.png): the popover sits at x = 77–381.5 on a 390 px host (8.5 px right gutter against 12 px everywhere else). It covers the artboard, with no relationship to its anchor.
- The palette is 4 columns, plus a 5th column that holds only "+", leaving an empty column down every other row. The cause is `.palette-row { grid-template-columns: minmax(0,1fr) auto }` with the add button as a sibling of `.swatches`.
- The same hollow column shows on desktop ([05](shots/design/05-colour-popover-dark.png)).
- HIG Popovers: "Reserve popovers for wide views; for compact views… use… a sheet" ([popovers](https://developer.apple.com/design/human-interface-guidelines/popovers), read 2026-11-22). HIG Sheets (updated 2026-03-24) recommends a medium detent and a grabber.

**Fix:**
- `workspace.ts` (`openColors`): append the add button as the last child of `grid` (`.swatches`). Drop `.palette-row`'s second column. Keep "···" in the "Palette" title row.
- `styles.ts`, at `@container pe (max-width: 640px)`: present `.pop:has(.colors)` as a bottom sheet:
  ```css
  left: 12px; right: 12px; bottom: var(--pe-edge-b); top: auto !important;
  border-radius: 20px; max-height: 70%;
  ```
  Use `.colors { width: 100% }`, add a 36 × 5 grabber in `label-3`, and run the swatches 7 per row at 40 px.

### 11. MUST: The hue and opacity tracks are 28 px tall on touch, below the 44 px target

**Evidence:**
- `detail`/`metrics-all.json` `phone-colours.smallTargets`: Hue 279 × 28 and Opacity 279 × 28.
- `styles.ts:147ff` sets `.hue, .alpha { height: 28px }`.
- HIG Accessibility lists 44 × 44 pt as the iOS/iPadOS default ([accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility), read 2026-11-22). Iteration 3's B8 claimed this was fixed.

**Fix:** keep the 28 px visual and extend the hit area, inside `@media (pointer: coarse)`:

```css
.hue::before, .alpha::before { content: ""; position: absolute; inset: -8px 0; }
```

The pointer listeners are already on `.hue` and `.alpha`, so the pseudo-element counts as a hit. Also, the knob sits flush against the popover's right edge in light mode ([16](shots/design/16-desktop-panels-colour-light.png)). Add `padding-inline: 8px` to `.picker`, so the 24 px knob never meets the sheet edge.

### 12. MUST: The start hint covers the artboard on small hosts and sits off-centre in landscape

**Evidence:**
- [21](shots/design/21-phone-landscape-844x390.png): the hint is centred on the stage, not the artboard, and covers a third of a 240 px artboard.
- [35](shots/design/35-embed-320x320.png): it covers half the artboard.
- [19](shots/design/19-phone-320x568.png): it covers the artboard's lower edge.
- In every case it is a floating card on top of the work. Procreate shows nothing. Pixelmator Pro on iPad shows nothing over an open canvas.

**Fix** (simpler = better):
- Replace the card with a caption **below** the artboard: one line in `label-2`, 12 px, no surface, no shadow, reading "Draw anywhere · drop an image to open it".
- Position it from the viewport's artboard rect. `viewport.ts` already knows `panY + dh`. Expose it as `--pe-art-bottom` on `.stage` and use `top: calc(var(--pe-art-bottom) + 14px)`.
- Hide it when the room below the artboard is under 28 px.
- Delete the `.start-hint` card styles (this also removes one of the stray radii, 12 px).

### 13. MUST: Small embeds and 320 px phones are mostly chrome; the options capsule wraps onto three rows

**Evidence:**
- [19](shots/design/19-phone-320x568.png): `.bar.ctx` is 160 × 146 px (`ctx-wrap`), with orphaned vertical separators and a lone round toggle.
- [35](shots/design/35-embed-320x320.png) (320 × 320 embed): the chrome covers about 70 % of the box, and the artboard is about 96 px.
- An `options-more` pill ("Options", which opens a popover) already exists in `workspace.ts:150`, but it is used only under `ctx-collapsed`.

**Fix:** in the measured layout, prefer `ctx-collapsed` over `ctx-wrap` whenever wrapping would produce more than one row, or when the host height is ≤ 420 px. Delete the `.app.ctx-wrap` rule (`styles.ts:522`, also a stray 22 px radius). The pill then sits centred above the dock.

### 14. MUST: Bar heights are not equal; options and the side groups nearly collide on iPad landscape

**Evidence:**
- Bars measure 44 px; the zoom capsule measures 40 px (`zoombar` 246 × 40 in `metrics-all.json`). On touch the bars are 56 px and the zoom capsule 52 px, so the bottom-right capsule reads as a different family.
- At 1180 × 820 ([24](shots/design/24-ipad-landscape-1180x820.png)), the options capsule ends at x = 847.3 and the trailing capsule starts at x = 856: an **8.7 px** gap against the 12 px gutter used everywhere else.

**Fix:**
- `styles.ts:309`: `.zoombar { height: calc(var(--pe-ctl) + 12px); padding: 0 6px; }`.
- `workspace.ts`, measured layout: set `ctx-below` when the clearance on either side is `< 12` (the `--pe-gap` value), not when the groups touch.

### 15. NICE (high): Remove the zoom capsule on coarse compact hosts, and fold Fit into the percentage

**Evidence:**
- [20](shots/design/20-phone-390x844-light.png): on a phone the zoom capsule takes a whole second row under the top-right bar (206 × 52) and shows "1067%".
- Pinch already zooms, and Fit is in the Document menu.
- The Fit glyph (corner brackets) reads as "full screen", which is a deferred item.

**Fix:**
- `@container pe (max-width: 640px) { @media (pointer: coarse) { .zoombar { display:none } } }`.
- While pinching, show a transient centred HUD capsule ("250 %", fading after 600 ms, reusing `.notice` styling).
- On desktop, **delete the Fit icon button**. The `%` button's existing View menu already lists Fit (key `0`). That is one control fewer, and the ambiguous glyph goes with it.

### 16. NICE: Replace the two mirror toggles with one "Symmetry" control

**Evidence:** [09](shots/design/09-shapes-options.png). The two unlabeled glyphs look like an hourglass and a bow tie. Only one of them has a shortcut in its tooltip. Procreate puts symmetry behind a single Drawing Guide. **Fix:** use one icon toggle (`mirror`) that opens a 4-segment `.seg` (Off · Left–right · Top–bottom · Both). `Shift+S` cycles through the segments. The options capsule loses one control and one separator.

### 17. NICE: Thin out the Layers panel

**Evidence:** [11](shots/design/11-layers-panel-crop.png). "100%" appears under every layer name, which adds noise when nothing has changed. The header carries 4 icon buttons (+, duplicate, ···, ×). **Fix:**
- Show the sub-line only when it carries information: an opacity below 100 %, "Hidden" or "Locked".
- Move **Duplicate** into the ··· menu, next to its siblings.
- The header becomes + · ··· · ×.

### 18. NICE: The colour well has no active state and its shapes are mixed

**Evidence:**
- The well swatches are 6 px rounded squares, while the palette swatches, targets and tools are all circles ([31-dark](shots/design/31-well-rail-2x-dark.png), [05](shots/design/05-colour-popover-dark.png)).
- Nothing on the well shows that its popover is open.
- HIG Color wells: "When people click a color well, it receives a highlight" ([color-wells](https://developer.apple.com/design/human-interface-guidelines/color-wells), read 2026-11-22).

**Fix:**
- `.well .a, .well .b { border-radius: 50%; }`
- `.well[aria-expanded="true"] { background: var(--pe-fill); }`, with `aria-expanded` set in `openColors` and in close.

### 19. NICE: Icon semantics

- **Export:** the menu "Export…" uses `download` while the bar uses `share`. Use `share` (the Apple export glyph) in both.
- **Rename:** "Rename…" uses `pencil`, the same glyph as the Pencil tool. Use Lucide `text-cursor-input`.
- **Onion skin:** the `ghost` glyph is cute but has no convention behind it. Lucide `layers-2` (stacked offsets) reads better. Keep it if the team prefers the ghost.

### 20. NICE: Tooltips are hover-only native `title` attributes

**Evidence:** `detail.json` `titles`: 17 icon-only controls rely on `title`. On touch they never appear. On desktop they take about 1 s and are unstyled. **Fix:** add a single help-tag element in the shadow root (`surface-solid`, 12 px, name plus a `kbd` chip). Show it after 500 ms of hover or focus-visible, and after a 450 ms long-press on coarse pointers. Hide it on pointer-down. Delete `title` from controls that get the tag.

### 21. NICE: Close the gaps in the first five minutes on touch

- Two-finger tap = Undo, three-finger tap = Redo, as in Procreate ([help.procreate.com interface](https://help.procreate.com/procreate/handbook/interface-gestures/interface), read 2026-11-22). Today the only gesture handling is pan and zoom (`viewport.ts`).
- The GIF progress copy says "press Esc to cancel" on touch devices (`workspace.ts:1906`). Use "Encoding GIF… Tap Cancel to stop" on coarse pointers, or just "Encoding GIF…" when the dialog's Cancel button is visible.

### 22. NICE: Clean up the radius scale

The detector flags 11 radii. Collapse them onto **7 · 8 · 10 · 14 · 16 · 20 · capsule** and update DESIGN.md:

| Element | Current | Proposed |
|---|---|---|
| Switch tracks | 11 / 15 | 999 |
| Drop zone | 18 | 16 |
| Start hint | 12 | deleted (item 12) |
| Well | 12 | 50 % (item 18) |
| Anchor cells | 6 | 7 |
| Frame thumbnails | 5 | 6. This is concentric inside a 10 px tile with 4 px padding; add 6 to the scale as `thumb`. |
| Two-column rail | 22 | `calc(var(--pe-tool)/2 + 4px)`, concentric with the circles |
| `ctx-wrap` | 22 | deleted (item 13) |
| 360 px dock | 24 | 999 |

### 23. NICE: The phone dock and the options capsule have different widths

**Evidence:** [20](shots/design/20-phone-390x844-light.png). The options capsule is 366 px full-bleed; the dock below it is 318 px and centred. They are two stacked capsules of unequal width with offset ends. **Fix:** at 640 px and below, `.bar.ctx { left: 50%; right: auto; transform: translateX(-50%); width: auto; max-width: calc(100% - 24px); }`, so both hug their content and share a centre line.

## Removals proposed (simplicity)

- Export scale slider (item 9).
- `ctx-wrap` (item 13).
- The start-hint card (item 12).
- The Fit button, and the zoom capsule on coarse phones (item 15).
- One of the two mirror toggles (item 16).
- The always-on "100%" sub-lines and the header Duplicate button (item 17).
- Native `title` tooltips (item 20).
- 4 of the 11 off-scale radii (item 22).

## Checked and fine

- No element paints outside the host at any of the 14 sizes (`overflow: []` throughout `metrics-all.json`).
- Coarse targets are all ≥ 44 px, except the two colour tracks (item 11).
- 4K at 1×: the chrome stays crisp and anchored.
- Reduced-motion and reduced-transparency hooks exist.
- The Tab order follows the DOM: document, options, panels, rail, canvas, zoom.

## Sources (read 2026-11-22)

- Apple HIG [Toolbars](https://developer.apple.com/design/human-interface-guidelines/toolbars) (updated 2025-12-16), [Menus](https://developer.apple.com/design/human-interface-guidelines/menus) (2026-06-08), [Popovers](https://developer.apple.com/design/human-interface-guidelines/popovers), [Sheets](https://developer.apple.com/design/human-interface-guidelines/sheets) (2026-03-24), [Color wells](https://developer.apple.com/design/human-interface-guidelines/color-wells), [Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility) (2025-06-09). Fetched through the HIG JSON data endpoints; extracts are in `research-cache/design/it4/hig-*.json`.
- [Pixelmator Pro for iPad interface](https://support.apple.com/guide/pixelmator-pro-ipad/pix96e754af4/ipados) and [release notes](https://support.apple.com/en-gb/126259): 4.0 (2026-01-28) was the touch overhaul and added Liquid Glass. It uses a tools sidebar plus a contextual tool pane, and toolbar items for Layers, add layer and Export.
- [Procreate Handbook: Interface](https://help.procreate.com/procreate/handbook/interface-gestures/interface): size, opacity and undo/redo sit in the side bar, and gestures carry undo and redo.

Questions skipped: subagent run with no interactive channel; findings are handed to the orchestrator for triage.

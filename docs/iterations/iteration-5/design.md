# Iteration 5 · Design direction review (final iteration)

**Role:** design director (fresh Claude). **Build reviewed:** `dist-app/` and `dist/` at HEAD `2b13411`, served by `node test/e2e/serve.mjs 4501` on 2026-11-22.

**Method:**
- `/impeccable critique` in analysis mode. Assessment B (the detector plus a browser overlay) ran as a separate sub-agent.
- **Assessment B finished before Assessment A was written, and I read its summary first.** It contains only radius and colour-token advisories, so it overlaps with item 13 only.
- Chromium via Playwright at 1×, 2×, 2.5× and 3×, with touch emulation, `prefers-color-scheme` light and dark (the standalone app runs `theme="auto"`), and 4 embed boxes loaded through `/lib/`.

**Evidence:**
- 37 screenshots in `shots/design/`.
- Drivers in `research-cache/design5/`: `shots.mjs`, `shots2.mjs`.
- Raw measurements: `metrics.json`, `metrics2.json`.
- Detector output: `detect.json`.
- HIG pages fetched today: `hig-*.json`.

Nothing under `src/`, `app/` or `test/` was edited.

## Verdict

At desktop sizes, in dark mode and on phones in portrait, Studio is finished work. Shots [01](shots/design/01-desktop-1440-dark-first-run.png), [23](shots/design/23-phone-390x844-light.png), [25](shots/design/25-phone-colour-sheet-dark.png) and [11](shots/design/11-export-dialog-light.png) would not look out of place next to Pixelmator Pro.

I re-measured iteration 4's sections C, D and F on the rendered build. **Most of it holds. Four claims do not:**
- **D3:** Undo still moves.
- **D1:** in the app's own `auto` theme the grid is still the dark-theme value.
- **C3:** a 320 × 320 embed still gets a 96 px artboard.
- **C4:** a phone in landscape still shows the zoom capsule, and its artboard is 128 px.

Each has a CSS-sized fix. Below them are consistency debts in menus and the shortcuts sheet, including one shortcut that does not exist (**F3**). After that, what remains is optional polish.

| Iteration 4 decision | Holds in the build? | Evidence |
|---|---|---|
| C2 Export word ≥ 641 px, share glyph below | **Yes** | [19](shots/design/19-ipad-portrait-820x1180-light.png) at 820 shows "Export…", and [23](shots/design/23-phone-390x844-light.png) shows the share circle. No empty buttons at any size (`emptyButtons: []`). |
| C3 Options never wrap; collapse when the artboard would be under 112 px | **Partly** | Nothing wraps anywhere, and 320 × 568 collapses ([22](shots/design/22-phone-320x568-dark.png)). But the 320 × 320 embed renders a **96 px** artboard with the bar expanded ([31](shots/design/31-embed-320x320-dark.png); `data-view` zoom 3 × 32). See item 1. |
| C4 Zoom capsule hides on short and coarse phone hosts | **Partly** | Phone portrait: yes. **Phone landscape 844 × 390: no** ([24](shots/design/24-phone-landscape-844x390-dark.png)). See item 1. |
| C5 Dialogs clamp and scroll | Yes | [30](shots/design/30-phone-320-gestures-sheet-light.png) |
| C6 Colour bottom sheet; add button in the title row | Yes | [25](shots/design/25-phone-colour-sheet-dark.png). Knob clearance is item 10. |
| C7 Equal bar heights; 12 px gutter | Mostly | Zoom capsule 44/56 = bars. One 8 px gap at 720 × 300 (item 11). |
| D1 Snapped checker; lighter grid in light | **Partly** | The checker is snapped ([40](shots/design/40-light-auto-grid-strength-crop.png)). The grid token is wrong under `theme="auto"`. See item 3. |
| D2 Two "on" styles | Yes | [02](shots/design/02-top-bars-2x-crop.png), [29](shots/design/29-phone-320-options-popover-light.png) |
| D3 Unsaved dot slot reserved; Undo never moves | **No** | Undo x = 121 → 136 after the first stroke ([41](shots/design/41-undo-shift-before-after.png)). See item 2. |
| D4 Dim only after 350 ms | Yes (code: `styles.ts:397-399`) | |
| D5 No stray separators; Show/Hide pairs | Yes | [04](shots/design/04-document-menu-dark.png), [26](shots/design/26-phone-document-menu-dark.png) |
| D6 Shortcuts sheet: two columns, sticky Done, ⌘⇧Z | Yes, with alignment defects | [37](shots/design/37-shortcuts-desktop-dark.png). See item 8. |
| D7 Export dialog | Yes | [11](shots/design/11-export-dialog-light.png) |
| D8 44 px colour tracks on touch | Yes (the `::before` hit area) | |
| D9 First-run caption under the artboard | Yes, at every size | |
| D10 Round well, active state, sub-line only when meaningful | Yes | [03](shots/design/03-desktop-1440-dark-panels.png), [39](shots/design/39-ipad-landscape-colour-popover-dark.png) |
| F1 Mirror glyphs | Yes. "Mirror left and right" draws the vertical axis. | [02](shots/design/02-top-bars-2x-crop.png) |
| F2 44 px dialog controls on touch | Yes | |
| F3 Touch help | Yes, but the sheet is titled "Keyboard shortcuts" (item 8) | [30](shots/design/30-phone-320-gestures-sheet-light.png) |
| F4 Well plate | Yes | |
| F5 Phone colour sheet Done | Yes | [25](shots/design/25-phone-colour-sheet-dark.png) |
| F10 Duplicate in Layer actions | Yes | [34](shots/design/34-layer-actions-menu-light.png) |

**Checked and fine:** at 20 host sizes, no element paints outside the host (`overflow: []`). The colour sheet's `.colors` scroller is the only exception, and it is intentional. No coarse target is under 44 px. Icon sizes are 16, 17, 18, 20 and 21, all at 1.75 px stroke. 4K, ultrawide and portrait-monitor layouts anchor correctly ([16](shots/design/16-4k-3840x2160-dark.png), [17](shots/design/17-ultrawide-3440x1440-light.png), [18](shots/design/18-portrait-monitor-1080x1920-dark.png)).

### Nielsen (Operate)

| # | Heuristic | Score | Key issue |
|---|---|---|---|
| 1 | Status | 3 | Undo shifts when the unsaved state appears (item 2) |
| 2 | Real world | 3 | "Fit to window" and "Fit to screen" are one command with two names |
| 3 | Control | 3 | Good: undo everywhere, Cancel on every dialog, Escape |
| 4 | Consistency | 2 | A phantom F3 shortcut; mixed icon and no-icon menu rows; sheet title differs from its menu item |
| 5 | Error prevention | 3 | Good |
| 6 | Recognition | 3 | "Filled" reuses the Fill tool's bucket glyph |
| 7 | Efficiency | 3 | Strong shortcuts. The sheet leads with Touch on desktop. |
| 8 | Minimalism | 3 | Phone landscape is mostly chrome |
| 9 | Recovery | 3 | Good |
| 10 | Help | 3 | The touch help exists, under a keyboard title |

**Total: 29/40 (Good).** That is up from 26 in iteration 4.

**Design specificity:** high. The named tool capsule, the crop-mark artboard, the circular rail with its well, and the bottom-dock and colour-sheet adaptation all belong to this product. Nothing generic needs replacing.

**Cognitive load:** 1 failure. The phone-landscape layout shows 5 groups around a 128 px artwork.

**Persona red flags:**
- **Jordan (first-timer, phone held sideways):** the drawing area is a postage stamp under two rows of controls.
- **Alex (Aseprite user):** presses F3 as the View menu says, and nothing happens.
- **Sam (low vision):** the hint text in the Canvas size dialog is about 3.1:1 in light mode.

---

## Ranked list

### 1. MUST: Phones in landscape and small embeds are still mostly chrome, and the C3/C4 promises do not hold there

**Evidence**

Phone landscape, 844 × 390 on a coarse pointer ([24](shots/design/24-phone-landscape-844x390-dark.png)):
- Lead and trail bars (56 px), then the options capsule on a second row (`ctx-below`, 56 px), then the zoom capsule (286 × 56) bottom right.
- The artboard is **128 px** (`data-view` zoom 12 device px at 3× → 4 css px × 32). That is 33 % of the height on the device that most needs the room.
- The C4 rule `@media (pointer: coarse) { @container pe (max-width: 640px) { .zoombar{display:none} } }` (`styles.ts:591`) only fires in portrait, and `max-height: 360px` (`:589`) misses a 390 px-high phone.

320 × 320 embed ([31](shots/design/31-embed-320x320-dark.png)):
- The artboard is **96 px** (`data-view` zoom 3).
- The `< 112` test at `workspace.ts:392` measures the insets but evidently does not count the artboard's own corner-mark and caption margins, so it never trips.

Pixelmator Pro for iPad and Procreate both keep the canvas dominant in every orientation. Procreate has no zoom control at all, and pinch is the zoom.

**Fix** (CSS plus one comparison):
1. `styles.ts`, next to line 591: `@media (pointer: coarse) { @container pe (max-height: 500px) { .zoombar { display: none; } } }`. Pinch, the wheel and Document › Fit to window remain, the same reasoning C4 already used for portrait.
2. `workspace.ts:392`: change `ar.height - ins.top - ins.bottom < 112` to `ar.height - ins.top - ins.bottom < Math.max(112, ar.height * 0.5)`.

Expected effects:
- Hosts whose artwork room is under half their height collapse the options into the existing **Options** pill.
- 844 × 390: the room goes from about 162 px to about 298 px. The pill sits top centre between lead and trail, which already works on wide hosts.
- 320 × 320: the options leave the second row, and the artboard roughly doubles.

Hosts that must not change, which I measured: 390 × 844 (room 618 of 844), the fold, iPad, 480 × 400 and 720 × 300. All stay above 50 %.

Add the 844 × 390 coarse case to the device suite, with the assertion that the artboard is at least 45 % of the host height.

### 2. MUST: Undo still jumps 15 px when the document becomes dirty (D3 is not delivered)

**Evidence:**
- [41](shots/design/41-undo-shift-before-after.png).
- Undo's left edge moves from x = 121.0 to x = 136.0 on the first click (`metrics2.json` `undoShift`), and the lead capsule grows from 182 to 197 px.

**Cause:**
- `styles.ts:171` has `[hidden] { display: none !important; }`.
- Line 280, `.doc-btn .dot[hidden] { display: block; visibility: hidden; }`, has no `!important`, so it always loses.

**Fix** (`styles.ts`):

```css
/* :280 */ .doc-btn .dot[hidden] { display: block !important; visibility: hidden; }
/* :596 */ .doc-btn .name, .doc-btn .dot, .doc-btn .dot[hidden] { display: none !important; }
```

Line 596 needs the `!important` because, without it, the new line 280 would outrank it at 440 px and below.

Regression test: the Undo button's x is unchanged after one stroke.

### 3. MUST: In the app's default `auto` theme, the light canvas still uses the dark grid value (D1 is not delivered there)

**Evidence:**
- Computed `--pe-grid` on the standalone app in light mode is `rgba(0, 0, 0, 0.18)` (`metrics.json` `lightTokens`).
- [40](shots/design/40-light-auto-grid-strength-crop.png): grey rules frame every white checker cell. The grid is on by default.
- `:host([theme="light"])` sets `--pe-grid: rgba(0,0,0,.07)` (`styles.ts:108`). The duplicated `@media (prefers-color-scheme: light) :host([theme="auto"])` block (`:115–146`) was never given that line.
- Every standalone user in light mode sees the heavy grid.

**Fix** (`styles.ts`): inside the auto block, after `--pe-check-b: #e9e9ee;` (`:140`), add `--pe-grid: rgba(0, 0, 0, 0.07);`. Also re-indent line 123 (`--pe-seg-on`), which is cosmetic.

**Test:** assert that every custom property set in `:host([theme="light"])` is also set in the auto block. Compare the two property lists from `STYLES`. That stops this drift for good.

### 4. MUST: The View menu advertises F3 for onion skin, and F3 does nothing

**Evidence:**
- `workspace.ts:1484` shows `kbd: "F3"` ([32](shots/design/32-view-menu-light.png)).
- There is no F3 handler anywhere in `src/` (grep).
- The real key is **O** (`:663`), which is what the timeline button tooltip (`:237`), the Frame actions menu (`:1665`) and the shortcuts sheet say.

**Fix:** `workspace.ts:1484`: `kbd: "O"`.

### 5. MUST: Body text in `label-3` fails WCAG AA contrast in light mode

**Evidence:**
- The Canvas size hint ("Adds or trims space around the art…", `workspace.ts:1891`) and the "px" suffix in New (`:1846`) use `color: var(--pe-label-3)` ([36](shots/design/36-canvas-size-dialog-light.png)).
- In light mode, label-3 (`rgba(60,60,67,.56)`) on white is about #929295, which is **≈3.1:1**. In dark mode it is about 4.3:1.
- Both fail 1.4.3 (4.5:1) at 13 px.
- DESIGN.md reserves label-3 for disabled controls and the dot.

**Fix:** both inline styles change to `var(--pe-label-2)`. That gives about 5.9:1 in light and about 7:1 in dark.

### 6. MUST: Menus mix icon and no-icon rows in one group, the text column is ragged by 2 px, and disabled icons are not dimmed

**Evidence:**
- [32](shots/design/32-view-menu-light.png) (View): in one group, "Actual size" has no icon among Zoom in, Zoom out and Fit. In another, "Show rulers" and "Focus mode" have none beside grid and onion.
- [34](shots/design/34-layer-actions-menu-light.png) (Layer actions): Rename and Lock transparency have none, while Duplicate has one. Move up and Move down have none, while Merge down has one.
- The placeholder is `h("span", { style: "width:16px" })` (`workspace.ts:1426`), but icons are 18 px (`.menu button svg`). Labels in icon-less rows therefore start 2 px left of their neighbours (4 device px in the 2× shots).
- Disabled rows grey the text (`label-3`) but leave the glyph at `label-2` ([34](shots/design/34-layer-actions-menu-light.png): the Merge down icon is darker than its label).
- HIG Menus (updated 2026-06-08): "provide icons for all menu items in a group, or none of them" ([menus](https://developer.apple.com/design/human-interface-guidelines/menus), read 2026-11-22; extract in `research-cache/design5/hig-menus.json`).

**Fix** (removal, which is the simpler path):
- `openViewMenu` (`:1476–1486`) and `openLayerMenu` (`:1692–1708`): drop every `icon:`, so these two menus have no icons. Keep the Document menu's icons, where every row has one.
- `:1426`: `h("span", { style: "width:18px;flex:none" })`. This still matters for any future mixed menu.
- `styles.ts` after `:415`: `.menu button:disabled svg { color: var(--pe-label-3); }`.

### 7. MUST: One command has two names: "Fit to window" and "Fit to screen"

**Evidence:**
- The zoom capsule and the Document menu say "Fit to window" (`workspace.ts:213`, `:1465`). The View menu says "Fit to screen" (`:1479`).
- This was flagged in iteration 3 (research.md:223) and iteration 4 (research.md:229), and has not been fixed.
- In an embed, "screen" is also wrong.

**Fix:** `:1479`: `label: "Fit to window"`.

### 8. MUST: The shortcuts sheet is mis-inset, its columns start at different heights, it leads with Touch on desktop, and on touch its title contradicts its menu item

**Evidence** ([37](shots/design/37-shortcuts-desktop-dark.png) desktop; [30](shots/design/30-phone-320-gestures-sheet-light.png) at 320):
- The title text is inset 20 px, but the rows start at **41 px** (`metrics2.json` `sheetInset`). `dialog .body` pads 20 px and `.sheet` pads another 20 px (`styles.ts:492`). At 320 px this squeezes the rows to about 190 px, so "Cancel a stroke / Second finger" wraps into a two-line jumble.
- The first column's heading sits 14 px lower than the second's. The `h3` top margin applies at the top of column 1 but is truncated at the column break.
- On a mouse-and-keyboard desktop, the first group is **Touch** (Pinch, Two-finger drag).
- On coarse pointers, the menu says "Gestures & shortcuts" (`:1470`), but the dialog opens as "Keyboard shortcuts" (`:1999`).

**Fix:**
- `styles.ts:492`: `.sheet { columns: 2 230px; column-gap: 28px; padding: 0 0 8px; }`.
- `styles.ts:498`: `.sheet h3 { margin: 0 0 4px; }`, plus `.sheet section { padding-bottom: 14px; }`.
- `workspace.ts` `openShortcuts`:
  ```ts
  const coarse = matchMedia("(any-pointer: coarse)").matches;
  // filter the "Touch" group when !coarse
  this.dialog(coarse ? "Gestures & shortcuts" : "Keyboard shortcuts", ...)
  ```

### 9. NICE (high): "Filled" uses the Fill tool's paint-bucket glyph

**Evidence:**
- [29](shots/design/29-phone-320-options-popover-light.png): in the Shapes options, the Filled toggle shows the same bucket as the Fill tool in the dock below it (`workspace.ts:861`, icon `"fill"`).
- On compact hosts, where toggles are icon-only, it reads as "switch to Fill".

**Fix:**
- Add an icon `shapeFilled` to `icons.ts`: Lucide `square` with the shape filled, that is `<rect width="16" height="16" x="4" y="4" rx="2" fill="currentColor" />`, at the same 1.75 stroke.
- Use it at `:861`. Its off state is visibly the outline `rect` glyph beside it.

### 10. NICE: The opacity knob meets the sheet edge on touch

**Evidence:**
- [25](shots/design/25-phone-colour-sheet-dark.png) and [39](shots/design/39-ipad-landscape-colour-popover-dark.png): at 100 % alpha, the 24 px coarse knob overhangs the track by 12 px, but `.picker` pads only 8 px (`styles.ts:477`). The ring therefore sits about 1 px from the sheet's edge.
- The fine-pointer knob (16 px) is fine.

**Fix:** in the `@media (pointer: coarse)` block (`:149`), add `.picker { padding-inline: 12px; }`.

### 11. NICE: Wide-but-short embeds: the rail sits 8 px under the options capsule

**Evidence:**
- [31 720 × 300](shots/design/31-embed-720x300-dark.png): the `bar ctx` bottom is 362 and the `rail` top is 370, an **8 px** gap against the 12 px gutter (`metrics.json` `overlaps`).
- The rail-top clamp (`workspace.ts:368`) computes `below = max(lead.bottom, ctx.bottom) - ar.top + 8`, an 8 px gap rather than the 12 px gutter.

**Fix:** `workspace.ts:368`: change `+ 8` to `+ 12`. This is the `gap` value set two lines above.

### 12. NICE: The New dialog presets row ignores the label column (deferred item "New dialog alignment")

**Evidence:**
- [35](shots/design/35-new-dialog-light.png): the size fields start at x = 621, while the 16²…256² capsules start at x = 531 (`metrics2.json` `newDialog`), under the "Size" label.
- This is the one dialog row that breaks the label | control grid.

**Fix:**
- `styles.ts`: `dialog .body > .presets { padding-left: 90px; }` (the 80 px label plus the 10 px gap), and `@container pe (max-width: 440px) { dialog .body > .presets { padding-left: 0; } }`.
- The 7 presets still wrap inside 288 px.

### 13. NICE: Radius cleanup (the detector's 6 real findings), using concentric values

**Evidence:** `detect.json`. All entries are advisory. My verdicts:
- The 7 colour hits on the hue and alpha strips are false positives (data, not decoration).
- `.switch` 11/15 px are capsules written in px.

| Selector (`styles.ts`) | Now | Proposed | Why |
|---|---|---|---|
| `.well` :301 | 12 | **20** | Concentric: the rail radius is 26 minus the 6 px rail padding |
| `.app.rail-2col .rail` :299 | 22 | `calc(var(--pe-tool) / 2 + 6px)` | Same family as the single rail (26 / 28 px) |
| `.drop` :247 | 18 | 16 | `dialog` token |
| `.frame canvas` :376 | 5 | 6 | Concentric in the 10 px tile with 4 px padding. Add `thumb: 6px` to DESIGN.md. |
| `.anchor-grid button` :444 | 6 | 7 | `segment-inner` |
| `.switch::before` :218 / :224 | 11 / 15 | 999px | No visual change; silences the detector |

### 14. NICE: The Options pill is a different height and has no open state

**Evidence:**
- [22](shots/design/22-phone-320x568-dark.png), [29](shots/design/29-phone-320-options-popover-light.png): on touch the pill is 44 px, the bars are 56 px, and the dock is 50 px at 320 px.
- While its popover is open, nothing on the pill changes. The colour well does get an active state (D10).

**Fix:**
- `.options-more { height: calc(var(--pe-ctl) + 12px); padding: 0 18px 0 14px; }`.
- Set `aria-expanded` in `openOptionsPopover` and on close, and style it with `.options-more[aria-expanded="true"] { background: var(--pe-fill); }` (the same pattern as `.well`).
- The carried-over "dock width parity" item ([23](shots/design/23-phone-390x844-light.png): 299 px capsule over a 318 px dock) is a taste call. I would leave it: equalising them would add a width rule for little gain.

### 15. NICE: DESIGN.md has drifted from the shipped tokens (documentation only)

These change `DESIGN.md`, not `src/`:
- `check-a` and `check-b` in dark mode are documented as #3a3a3e / #303034, but ship as **#5e5e63 / #56565b** (`styles.ts:47,49`).
- The selected layer row is documented as a deep-blue fill with white text. It ships as `accent-tint` ([03](shots/design/03-desktop-1440-dark-panels.png)). The tint is the better choice, so update the doc.
- Add `thumb: 6px` and the concentric well (item 13).
- Change the "Below 640 × 520 the zoom capsule hides" line to match item 1.

---

## Areas with nothing practical left

- **4K at 1×** ([16](shots/design/16-4k-3840x2160-dark.png)): the chrome is small but crisp and anchored. Real 4K setups run at 150–200 % OS scaling, which the build already handles at 2×. Hosts that want bigger chrome can already set `pixel-editor { --pe-ctl: 40px; --pe-tool: 48px; }`, because outer styles override `:host`. Document that in `public-api.md` rather than build a density option.
- **Motion:** sheets fade and scale over 200 ms, switches slide, and the chrome dims after 350 ms. Reduced motion zeroes everything. Nothing to add.
- **Export dialog, colour sheet, phone portrait, rail, Layers panel, timeline:** clean at every size measured.
- **Custom tooltips, Symmetry merge, and two- or three-finger tap:** still worth doing, but each is a new component or gesture with its own risk. They stay future work in the final iteration.

## Removals proposed

- Icons from the View and Layer actions menus (item 6).
- The zoom capsule on coarse short hosts (item 1).
- The Touch group from the desktop shortcuts sheet (item 8).
- One of the two names for Fit (item 7).
- The phantom F3 shortcut (item 4).

## Sources (read 2026-11-22)

- Apple HIG [Menus](https://developer.apple.com/design/human-interface-guidelines/menus) (alert 2026-06-08, "Updated guidance for menu item icons"): "provide icons for all menu items in a group, or none of them"; a single toggled item communicates state.
- Apple HIG [Sheets](https://developer.apple.com/design/human-interface-guidelines/sheets): Done dismisses after a task; grabber and detents.
- Apple HIG [Toggles](https://developer.apple.com/design/human-interface-guidelines/toggles) and [Layout](https://developer.apple.com/design/human-interface-guidelines/layout).

  These were fetched as JSON through `developer.apple.com/tutorials/data/design/human-interface-guidelines/*.json` and are stored in `research-cache/design5/hig-*.json`.
- [Pixelmator Pro for iPad release notes](https://support.apple.com/en-gb/126259): 4.2 (2026-04-09) made the tools fully optimised for touch and added a customisable Tools sidebar. 4.4 (2026-09-29) added selection and mask controls. The canvas stays dominant in both orientations.
- [Procreate Handbook: Interface and gestures](https://help.procreate.com/procreate/handbook/interface-gestures/interface): no zoom control, pinch zooms (supports item 1).
- [WCAG 2.2 SC 1.4.3 Contrast (Minimum)](https://www.w3.org/TR/WCAG22/#contrast-minimum) (item 5).

Questions skipped: this was a subagent run with no interactive channel. The findings go to the orchestrator for triage.

# Iteration 3 · Design direction review

**Role:** design director (Claude, fresh team member). **Build reviewed:** `dist-app/` rebuilt from `4330a22` on 2026-11-22 and served at `http://localhost:4401/pixel-editor/`. **Engines:** Chromium (all sizes, 1×/2×/3×, touch emulation) and WebKit (1024 × 768 @2×, `theme="auto"`, light). **Evidence:** `shots/design/01–30`, drivers and raw measurements in `research-cache/design/` (`shots.mjs`, `phone2.mjs`, `m3.mjs`, `metrics-all.json`). **Mockup:** [`mockups/refinements.html`](mockups/refinements.html), rendered as [`shots/design/30-mockup-refinements.png`](shots/design/30-mockup-refinements.png).

> ⚠️ DEGRADED: single-context. `/impeccable critique` and `polish` ran in analysis mode inside this subagent, without the two isolated sub-assessments the critique reference asks for. My design review was written before I read the detector output. Nothing under `src/`, `app/` or `test/` was edited.

## Verdict

Studio is the right world. The matte, the named tool capsule, the circular rail and the single filled primary action already read as an Apple pro editor at 1440 × 900 ([01](shots/design/01-desktop-first-run-dark.png)). The defects that remain sit at the moments a newcomer meets first:

- the first stroke is nearly invisible;
- the colour well looks empty;
- the phone dock and options capsule break their own grid;
- short landscape hides the colour well.

Polish debt carried over from iteration 2 sits in menus, Layers and dialogs. The biggest opportunity is the transparency board and default ink. Fixing those two makes the first mark, the well, the layer thumbnails and the frame thumbnails readable in one change.

**Nielsen scores (Operate mode):** status 3 · real-world match 3 · control/freedom 3 · consistency 2 · error prevention 3 · recognition 3 · efficiency 3 · minimalist 3 · recovery 3 · help 2. **Total 28/40** (good; polish-limited).

**Detector (`impeccable detect --json src/ui`):** 13 advisories and 0 errors. There are 6 radius values outside the scale (switch 11/15 px, drop zone 18 px, well 12 px, frame thumbnail 5 px, anchor cell 6 px) and 7 colour literals. The colour literals are hue-gradient stops and false positives. Items 15 and 18 address the radius drift.

## Ranked list

### 1. MUST: The first mark is nearly invisible on the dark transparency board

**Evidence:**
- The default primary colour is `#14121c` (well aria-label, [06](shots/design/06-colour-popover-dark.png)). It sits at **1.4:1** against `--pe-check-b #303034` and **1.6:1** against `--pe-check-a #3a3a3e`.
- The first stroke in [03](shots/design/03-desktop-layers-animate-dark.png) is barely visible.
- Layer and frame thumbnails look blank ([04](shots/design/04-layers-panel-crop.png), [05](shots/design/05-timeline-crop.png)).
- The primary disc in the colour well sits at **1.2:1** against the rail `#26262a` and reads as a hole ([18](shots/design/18-phone-390x844.png)).
- The iteration-2 proposal for a "calmer" board (`#38383c/#333337`) would make this worse.

The board is calm when its two cells differ only slightly. Its overall darkness does not make it calmer. Pixelmator Pro and Aseprite keep transparency on a neutral board that does not follow the UI theme.

**Fix** (`src/ui/styles.ts`, `:host` dark tokens):

```css
--pe-check-a: #5e5e63;   /* ink #14121c → 2.9:1, white → 6.5:1 */
--pe-check-b: #56565b;   /* ~3 % luminance step: calm, not busy */
```

Leave light `#fff/#e9e9ee` as it is. Mockup panel 1 shows the before and after. Also clean up the well. In `.well .a`, keep the existing `--pe-swatch-ring` and add `0 0 0 1px rgba(255,255,255,.18)` outside the 2.5 px surface ring, so a near-black primary still reads as a disc.

### 2. MUST: The phone dock and options capsule break 44 px targets and clip

**Evidence** (390 × 844, coarse, [18](shots/design/18-phone-390x844.png)):
- The rail buttons measure **42 × 42** (`metrics-all.json` → `smallTargets`). The goal and the HIG ([Accessibility, control size 44×44 pt](https://developer.apple.com/design/human-interface-guidelines/accessibility), read 2026-11-22) both require 44.
- The options capsule's `scrollWidth` is **381 px** against a `clientWidth` of **364 px**. The Pixel-perfect switch's right edge is at x=386, beyond the capsule edge at x=378, so the switch is cut by the capsule border.

**Fix** (`styles.ts`, `@container pe (max-width: 640px)`):

```css
.rail { padding: 4px; }                                   /* was 4px 6px */
.rail button, .rail .well { width: var(--pe-tool); height: var(--pe-tool); }   /* drop min(…, 42px) */
.bar.ctx { padding: 0 6px 0 14px; gap: 6px; }
```

At ≤ 440 px, show the switch label visually hidden. Better, replace the switch in the capsule with a toggle button (item 12): `<button class="toggle" aria-pressed>` with an icon and the short label "Perfect". In numbers, 8 × 44 + 8 = 360 px, which fits inside the 366 px dock (mockup panel 5).

### 3. MUST: Short landscape hides three tools and the colour well behind a hidden scroll

**Evidence:** at 844 × 390 (phone landscape, [19](shots/design/19-phone-landscape-844x390.png)), the rail's `scrollHeight` is **414** against a `clientHeight` of **228**. Shapes, Select, Move and the well sit off-screen, and the scrollbar is hidden (`scrollbar-width: none`). That leaves no affordance that anything is there. The artboard is 240 px.

**Fix** (`styles.ts`, new block after the 640 px query):

```css
@container pe (min-width: 641px) and (max-height: 500px) {
  .rail { display: grid; grid-template-columns: repeat(2, var(--pe-tool)); gap: 4px;
          max-height: none; overflow: visible; border-radius: 26px; }
  .rail .rule { grid-column: 1 / -1; width: 100%; margin: 0; }
  .rail .well { grid-column: 1 / -1; justify-self: center; }
}
```

With 7 tools in 4 rows plus the well, the rail is about 5 × 44 + 4 × 4 + 12 = 248 px tall. That leaves room under the 68 px top row.

### 4. MUST: The colour popover runs past the host bottom on tablets

**Evidence:** WebKit at 1024 × 768 ([29](shots/design/29-webkit-1024x768-auto-light-colours.png)). The Hex row is clipped at the host's bottom edge.

`openPopover` measures `pop.getBoundingClientRect()` while the `pe-in` animation still applies `scale(0.98)`. The popover therefore reads about 2 % shorter than it is (about 10 px), and the bottom clamp `vh - pr.height - 8` lands short.

**Fix** (`src/ui/workspace.ts` · `openPopover`, around line 1095):
- Use the untransformed layout size: `const pr = { width: pop.offsetWidth, height: pop.offsetHeight };`
- Re-run the clamp from a `ResizeObserver` on `pop`, because content such as the palette grow can change height after mount.
- Add `max-height: calc(100% - 16px)` to `.pop`. It is already there; keep it.

### 5. MUST: White is invisible in the light theme's well and palette

**Evidence:** In [16](shots/design/16-desktop-panels-colour-light.png) and [29](shots/design/29-webkit-1024x768-auto-light-colours.png), the secondary colour (white) disappears from the well, and the white swatch is a ghost. The light `--pe-swatch-ring` is `rgba(60,60,67,.36)`, about **1.6:1** on white. WCAG 1.4.11 asks 3:1 for the boundary that identifies a control.

**Fix:**
- Light `--pe-swatch-ring: inset 0 0 0 1px rgba(60, 60, 67, 0.6);` (≈3.5:1). Apply it in `:host([theme="light"])` and in the `auto` media block.
- Dark: keep `.42`, which is ≈3.5:1 on `#26262a`.

### 6. MUST: The standalone app ignores the system appearance

**Evidence:** `app/main.ts:40` hard-codes `el.setAttribute("theme", "dark")`. The shell also pins `meta theme-color #161618` and `body{background:#161618}`. The light theme exists and looks right ([15](shots/design/15-desktop-first-run-light.png)), but a Mac or iPad in Light mode never sees it.

**Fix:**
- Set `theme` to `"auto"` in `app/main.ts`.
- In `app/index.html`:
  - Use two metas: `<meta name="theme-color" content="#ececf0" media="(prefers-color-scheme: light)">` and `<meta name="theme-color" content="#161618" media="(prefers-color-scheme: dark)">`.
  - Add `@media (prefers-color-scheme: light){html,body{background:#ececf0}.boot{color:#3c3c4399}}`.

The embed default (`dark`) stays the integrator's choice.

### 7. MUST: The Document menu has duplicates and mismatched toggle wording, and fails the HIG's all-or-none icon rule

**Evidence** ([07](shots/design/07-document-menu-dark.png), [27](shots/design/27-phone-document-menu.png)):
- It lists **Save** and **Download project file**. In the standalone app both write the project.
- **Redo** is there without Undo.
- The toggles read "Hide layers" and "Hide animation" on desktop but "Show layers" and "Animate" on phone.
- "Rename…" has no icon, so its text sits 2 px left of the others (x=62 against 64).
- Touch phones show `Ctrl+Alt+N` captions.

The HIG ([Menus](https://developer.apple.com/design/human-interface-guidelines/menus), read 2026-11-22) says to "provide icons for all menu items in a group, or none of them" and to "Use menu item icons sparingly".

**Fix** (`workspace.ts` document-menu items, about lines 1176–1190; `styles.ts .menu`):
- Remove "Download project file" when `onSave` exists.
- Remove Redo, which belongs to the bar. Keep it only when `.app.tight` has hidden the Redo button.
- Turn the panel toggles into `role="menuitemcheckbox"` items named **Layers** (F7) and **Animation**, with a leading check mark.
- Apply this CSS:

```css
.menu button { display: grid; grid-template-columns: 16px minmax(0, 1fr) auto; gap: 8px; padding: 0 10px; }
.menu button svg { width: 16px; height: 16px; }
.menu .kbd { padding-left: 16px; font-size: 11px; color: var(--pe-label-2); }  /* was label-3 */
.menu hr { margin: 4px 10px; }
.menu { min-width: 232px; }
@media (hover: none) { .menu .kbd { display: none; } }
```

Always render an empty 16 px slot when a row has no icon. Mockup panel 3 shows the result.

### 8. MUST: The selected layer row's solid blue breaks "one accent, one meaning"

**Evidence:** In [03](shots/design/03-desktop-layers-animate-dark.png), three saturated blue fills compete at the same time: Pencil, the Layer 2 row and Save. The row also carries white 11 px text on blue. Pixelmator Pro's Layers sidebar uses a quieter selection than its tool and primary chrome. The design system says solid blue marks the selected control and *the single* primary action.

**Fix** (`styles.ts`):

```css
.layer.selected { background: var(--pe-accent-tint); color: var(--pe-label);
                  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--pe-accent) 45%, transparent); }
.layer.selected .sub { color: var(--pe-label-2); }
.layer.selected button.icon { color: var(--pe-label-2); }
.layer .thumb { width: 36px; height: 36px; border-radius: 8px; }   /* concentric with the 10px row */
```

Mockup panel 4 shows the change.

### 9. MUST: The shortcuts sheet opens scrolled to the middle in one cramped column

**Evidence:** [10](shots/design/10-shortcuts-dark.png). The title and the first groups have scrolled out of view. Focus goes to Close at the bottom, which scrolls the dialog. The sheet's `columns: 2 230px` never runs as two columns, because `.scrim > dialog` caps the width at 420 px.

**Fix:**
- Give this dialog `class="wide"`.
- Add `.scrim > dialog.wide { inline-size: min(100%, 640px); }` and `dialog h2 { position: sticky; top: 0; z-index: 1; background: var(--pe-surface-solid); }`.
- After `show()`, call `body.scrollTop = 0` and focus the dialog itself (`tabindex="-1"`), not Close.

### 10. NICE: Coarse-pointer type is desktop-sized

**Evidence:** All text measures 13 px on phone and iPad ([18](shots/design/18-phone-390x844.png), [20](shots/design/20-ipad-portrait-820x1180.png)). The HIG puts the default type on iOS and iPadOS at **17 pt**, with an 11 pt minimum ([Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility)).

**Fix:**

```css
@media (pointer: coarse) {
  :host { font-size: 15px; line-height: 20px; }
  .menu button { font-size: 16px; }
  .zoombar .zoom-btn, .zoombar .coords { font-size: 13px; }
}
```

Keep 11 px only for frame numbers.

### 11. NICE: The first mark has no hint

**Evidence:** This is carried over from iteration 2. [01](shots/design/01-desktop-first-run-dark.png) and [18](shots/design/18-phone-390x844.png) show a blank board with no cue.

**Fix:**
- Add a stage overlay: `<div class="first-hint" aria-hidden="true">Draw anywhere to start</div>`, with the screen-reader copy carried in the canvas label.
- Style it: `position:absolute; left:50%; top:50%; transform:translate(-50%,-50%); padding:6px 10px; border-radius:999px; background:var(--pe-surface-solid); border:.5px solid var(--pe-border); box-shadow:var(--pe-shadow); color:var(--pe-label-2); pointer-events:none; animation: pe-in var(--pe-dur) var(--pe-ease)`.
- Centre it on the artboard rectangle, not the host.
- Remove it on the first in-bounds stroke or on document load, and never bring it back on undo.

Mockup panel 2 shows the hint.

### 12. NICE: Replace the green switch in the tool capsule with a toggle button

**Evidence:** In [01](shots/design/01-desktop-first-run-dark.png), the green Pixel-perfect switch is the loudest element in the top row. It also causes the phone clipping in item 2. Toolbars in Pixelmator Pro and Freeform use toggle buttons, not switches. The HIG says to "minimize the number of groups" in a toolbar ([Toolbars](https://developer.apple.com/design/human-interface-guidelines/toolbars), updated 2025-12-16, read 2026-11-22).

**Fix:** In `workspace.ts` `renderOptions`, use `<button class="toggle" aria-pressed="true|false">` with an icon (Lucide `spline` or a stair glyph) and the label "Pixel-perfect" (≥ 1000 px) or "Perfect" (< 640 px). Style it:

```css
.toggle[aria-pressed="true"] { background: var(--pe-accent-tint); color: var(--pe-label); }
.toggle[aria-pressed="true"] svg { color: var(--pe-accent); }
```

Keep the switch for dialogs only.

### 13. NICE: Stop the chrome flickering on every tap

**Evidence:** `.app.stroking .float { opacity: .5 }` starts immediately. A one-pixel tap fades all five groups and brings them back within 200 ms, which reads as flicker. Procreate keeps its chrome steady.

**Fix:** `.app.stroking .float { transition: opacity 160ms var(--pe-ease) 350ms; }`. Restore instantly with `.float { transition: opacity 120ms var(--pe-ease); }`. This way only sustained strokes recede.

### 14. NICE: The palette grid's right edge is ragged, and the alpha and hue knobs overflow their tracks

**Evidence:**
- [06](shots/design/06-colour-popover-dark.png) and [26](shots/design/26-phone-colour-popover.png): "+" sits in its own column, so every row but the first ends early.
- The alpha knob at 100 % hangs half outside its track and over the popover border (x=301 against a 302 px edge on desktop, and the right edge on phone).

**Fix:**
- Make "+" the last cell inside `.swatches`.
- Drop the `.palette-row` 2-column grid.
- Use `.swatches { grid-template-columns: repeat(auto-fill, var(--pe-swatch)); justify-content: space-between; }`.
- In `colorpicker.ts`, place knobs at `left: calc(8px + v * (100% - 16px))` so the 16 px knob stays inside the track.

### 15. NICE: Shrink the radii to a concentric scale

**Evidence:** The detector flags 5/6/11/12/15/18 px values.

**Fix:** Use the following, which leaves four radii (999, 14/16, 10, 8) plus `50%`:

| Element | New radius | Why |
|---|---|---|
| `.frame canvas` (was 5 px) | 6 px | 10 px tile minus 4 px padding |
| `.well` (was 12 px) | 50% | |
| `.drop` (was 18 px) | 16 px | |
| `.anchor-grid button` (was 6 px) | 8 px (`--pe-r-ctl`) | |
| Switch track | 999 px | |

### 16. NICE: Reserve space for the unsaved dot so the leading capsule does not jump on the first stroke

**Evidence:** The `.bar.lead` width grows from **182 to 197 px** when the dot appears (`metrics-all.json`: `desktop-first` against `desktop-panels`). The title shifts at the very moment the user makes their first mark.

**Fix:**
- Stop toggling `hidden` on `.dot`. Use `.doc-btn .dot { visibility: hidden; } .doc-btn.dirty .dot { visibility: visible; }`.
- Or overlay the dot on the chevron's leading edge: `position:absolute; right:22px`.

### 17. NICE: Export dialog alignment (carried over)

**Evidence:** In [09](shots/design/09-export-dialog-dark.png):
- The Format select ends at x=785 while File name ends at x=908.
- There is no Cancel button.
- "Copy image" is offered under GIF.

**Fix:** Use the iteration-2 values:
- `dialog .body { grid-template-columns: 72px minmax(0,1fr); column-gap: 12px; }`
- Make the select full width.
- Add a quiet Cancel button.
- Label the action "Copy current frame" when there is more than one frame.

### 18. NICE, a removal: Drop the zoom capsule on coarse compact hosts

**Evidence:** On phones, the zoom capsule floats in the top-right below the bars ([18](shots/design/18-phone-390x844.png)) and covers 366 × 56 px of the stage. Pinch already zooms, and Fit is in the Document menu. Procreate shows no zoom UI.

**Fix:**

```css
@container pe (max-width: 640px) { @media (pointer: coarse) { .zoombar { display: none; } } }
```

Show a transient percentage notice while pinching (`.notice`, 600 ms).

### 19. NICE: The Fit glyph reads as full screen

**Evidence:** The `fit` icon (`src/ui/icons.ts:55`) is Lucide `maximize`, the conventional Enter Full Screen glyph. It appears in the zoom bar and the menu ([01](shots/design/01-desktop-first-run-dark.png)).

**Fix:** In `scripts/vendor-icons.mjs`, vendor Lucide `shrink` for "Fit to window". Alternatively, label the button "Fit" as text (12 px/600, like the zoom percentage) and drop the icon.

### 20. NICE: Give the colour well an active state while its popover is open

**Evidence:** The HIG ([Color wells](https://developer.apple.com/design/human-interface-guidelines/color-wells), read 2026-11-22) says a colour well "receives a highlight" while it is active. In [06](shots/design/06-colour-popover-dark.png) the well looks the same whether the popover is open or closed.

**Fix:**
- Set `aria-expanded="true"` on `.well` while the popover is open.
- Add `.well[aria-expanded="true"] { background: var(--pe-fill); }`.

## Sources

All sources were read on 2026-11-22.

- Apple HIG: [Toolbars](https://developer.apple.com/design/human-interface-guidelines/toolbars) (updated 2025-12-16 for Liquid Glass), [Menus](https://developer.apple.com/design/human-interface-guidelines/menus), [Popovers](https://developer.apple.com/design/human-interface-guidelines/popovers), [Color wells](https://developer.apple.com/design/human-interface-guidelines/color-wells), [Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility). These were read through the HIG JSON data feed and are cached in `research-cache/design/web/`.
- Pixelmator Pro for iPad interface: [Apple support guide](https://support.apple.com/en-ca/guide/pixelmator-pro-ipad/pix96e754af4/ipados) and [release notes](https://support.apple.com/en-ae/126259). Version 4.0 (January 2026) reworked the tools for touch, and grouped tools carry a "More" badge.
- Procreate Handbook: [Interface](https://help.procreate.com/procreate/handbook/interface-gestures/interface). It covers the sidebar, the size and opacity sliders, and the option to hide the sidebar.
- Freeform on iPad: [Draw or handwrite](https://support.apple.com/guide/ipad/draw-or-handwrite-ipadf825a0bd/ipados). Tapping a tool a second time reveals its options.

---
name: Pixel editor (codename pixeldoll)
description: A canvas-first pixel-art studio whose controls float in a few quiet, precise groups above the artwork.
colors:
  matte: "#161618"
  matte-light: "#ececf0"
  surface: "rgba(38, 38, 42, 0.94)"
  surface-light: "rgba(255, 255, 255, 0.95)"
  surface-solid: "#26262a"
  surface-solid-light: "#ffffff"
  surface-2: "#2f2f34"
  surface-2-light: "#f2f2f6"
  border: "rgba(255, 255, 255, 0.1)"
  border-light: "rgba(0, 0, 0, 0.09)"
  separator: "rgba(255, 255, 255, 0.1)"
  separator-light: "rgba(60, 60, 67, 0.16)"
  fill: "rgba(118, 118, 128, 0.24)"
  fill-light: "rgba(118, 118, 128, 0.16)"
  fill-2: "rgba(118, 118, 128, 0.16)"
  fill-2-light: "rgba(118, 118, 128, 0.1)"
  hover: "rgba(255, 255, 255, 0.08)"
  hover-light: "rgba(0, 0, 0, 0.05)"
  press: "rgba(255, 255, 255, 0.14)"
  press-light: "rgba(0, 0, 0, 0.1)"
  label: "rgba(255, 255, 255, 0.92)"
  label-light: "rgba(0, 0, 0, 0.88)"
  label-2: "rgba(235, 235, 245, 0.68)"
  label-2-light: "rgba(60, 60, 67, 0.78)"
  label-3: "rgba(235, 235, 245, 0.46)"
  label-3-light: "rgba(60, 60, 67, 0.56)"
  accent: "#0a84ff"
  accent-light: "#007aff"
  accent-fill: "#0062cc"
  accent-fill-hover: "#0a6fe0"
  accent-fill-hover-light: "#0055b3"
  accent-tint: "rgba(10, 132, 255, 0.22)"
  accent-tint-light: "rgba(0, 122, 255, 0.14)"
  on-accent: "#ffffff"
  danger: "#ff6961"
  danger-light: "#d70015"
  success: "#30d158"
  success-light: "#248a3d"
  check-a: "#3a3a3e"
  check-a-light: "#ffffff"
  check-b: "#303034"
  check-b-light: "#e9e9ee"
  mark: "rgba(255, 255, 255, 0.36)"
  mark-light: "rgba(0, 0, 0, 0.32)"
  artboard-shadow: "rgba(0, 0, 0, 0.5)"
  artboard-shadow-light: "rgba(30, 30, 70, 0.16)"
typography:
  body:
    fontFamily: "-apple-system, BlinkMacSystemFont, \"SF Pro Text\", system-ui, \"Segoe UI Variable Text\", \"Segoe UI\", Roboto, \"Helvetica Neue\", Arial, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: "18px"
    letterSpacing: "-0.006em"
    fontFeature: "tnum"
  label:
    fontFamily: "-apple-system, BlinkMacSystemFont, \"SF Pro Text\", system-ui, \"Segoe UI Variable Text\", \"Segoe UI\", Roboto, \"Helvetica Neue\", Arial, sans-serif"
    fontSize: "13px"
    fontWeight: 600
    lineHeight: "18px"
    letterSpacing: "-0.006em"
    fontFeature: "tnum"
  title:
    fontFamily: "-apple-system, BlinkMacSystemFont, \"SF Pro Text\", system-ui, \"Segoe UI Variable Text\", \"Segoe UI\", Roboto, \"Helvetica Neue\", Arial, sans-serif"
    fontSize: "15px"
    fontWeight: 600
    lineHeight: "20px"
  label-small:
    fontFamily: "-apple-system, BlinkMacSystemFont, \"SF Pro Text\", system-ui, \"Segoe UI Variable Text\", \"Segoe UI\", Roboto, \"Helvetica Neue\", Arial, sans-serif"
    fontSize: "12px"
    fontWeight: 600
    fontFeature: "tnum"
  caption:
    fontFamily: "-apple-system, BlinkMacSystemFont, \"SF Pro Text\", system-ui, \"Segoe UI Variable Text\", \"Segoe UI\", Roboto, \"Helvetica Neue\", Arial, sans-serif"
    fontSize: "11px"
    fontWeight: 400
    lineHeight: "14px"
    fontFeature: "tnum"
rounded:
  segment-inner: "7px"
  ctl: "8px"
  segment: "9px"
  row: "10px"
  panel: "14px"
  dialog: "16px"
  timeline: "20px"
  capsule: "999px"
  round: "50%"
spacing:
  hairline-gap: "2px"
  xs: "4px"
  sm: "6px"
  md: "8px"
  row-gap: "10px"
  gap: "12px"
  dialog-inset: "20px"
  swatch: "28px"
  ctl: "32px"
  tool: "40px"
  touch: "44px"
components:
  button-primary:
    backgroundColor: "{colors.accent-fill}"
    textColor: "{colors.on-accent}"
    typography: "{typography.label}"
    rounded: "{rounded.capsule}"
    padding: "0 14px"
    height: "{spacing.ctl}"
  button-primary-hover:
    backgroundColor: "{colors.accent-fill-hover}"
  button-secondary:
    backgroundColor: "{colors.fill}"
    textColor: "{colors.label}"
    typography: "{typography.label}"
    rounded: "{rounded.capsule}"
    padding: "0 14px"
    height: "{spacing.ctl}"
  button-plain:
    backgroundColor: "transparent"
    textColor: "{colors.label}"
    typography: "{typography.body}"
    rounded: "{rounded.ctl}"
    padding: "0 10px"
    height: "{spacing.ctl}"
  button-plain-hover:
    backgroundColor: "{colors.hover}"
  button-plain-pressed:
    backgroundColor: "{colors.fill}"
  tool-button:
    backgroundColor: "transparent"
    textColor: "{colors.label}"
    rounded: "{rounded.round}"
    size: "{spacing.tool}"
  tool-button-active:
    backgroundColor: "{colors.accent-fill}"
    textColor: "{colors.on-accent}"
  field:
    backgroundColor: "{colors.fill-2}"
    textColor: "{colors.label}"
    typography: "{typography.body}"
    rounded: "{rounded.ctl}"
    padding: "0 10px"
    height: "{spacing.ctl}"
  capsule-bar:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.label}"
    rounded: "{rounded.capsule}"
    padding: "0 6px"
    height: "44px"
  panel:
    backgroundColor: "{colors.surface-solid}"
    textColor: "{colors.label}"
    rounded: "{rounded.panel}"
    width: "272px"
  dialog:
    backgroundColor: "{colors.surface-solid}"
    textColor: "{colors.label}"
    rounded: "{rounded.dialog}"
    width: "420px"
  menu-row:
    backgroundColor: "transparent"
    textColor: "{colors.label}"
    rounded: "{rounded.segment-inner}"
    padding: "0 10px"
    height: "30px"
  menu-row-hover:
    backgroundColor: "{colors.accent-fill}"
    textColor: "{colors.on-accent}"
  layer-row-selected:
    backgroundColor: "{colors.accent-fill}"
    textColor: "{colors.on-accent}"
    rounded: "{rounded.row}"
    height: "52px"
  swatch:
    rounded: "{rounded.round}"
    size: "{spacing.swatch}"
  segmented:
    backgroundColor: "{colors.fill-2}"
    rounded: "{rounded.segment}"
    padding: "2px"
  segmented-selected:
    backgroundColor: "{colors.surface-2}"
    textColor: "{colors.label}"
    rounded: "{rounded.segment-inner}"
---

# Design System: Pixel editor (codename pixeldoll)

## Overview

**Creative North Star: "The Quiet Studio"**

The artwork rests on a full-bleed neutral matte, and every control floats above it in a few near-opaque groups, after the conventions of Apple's pro editors on Mac and iPad: one tool column on the left, the active tool's name and options in a capsule at the top centre, document and history top-left, toggled panels and the single primary action top-right, zoom bottom-right. Nothing is docked to an edge. The chrome is deliberately colourless so that the only saturated thing on screen is the user's pixels, plus one system blue that marks what is selected, focused, or the one action to take.

Density is desktop-pro and compact (13px type, 32px controls, 12px insets from the host edge) and grows to Apple's 44pt minimum on coarse pointers. The same chrome runs full-window and inside a host's box down to 320x320; it adapts with container queries, never viewport media queries, because the editor lives in someone else's page. Every token is a `--pe-` custom property on the host element so integrators can retheme it without piercing the shadow root. Dark is the default theme; light and auto (follows the OS) are first-class.

The world refuses generic SaaS chrome: no cards on cards, no decorative gradients, no glass blur, no uppercase micro-labels, no Apple assets (SF Symbols and SF Pro files are never shipped; the system stack resolves to SF only where the OS provides it).

**Key Characteristics:**
- Full-bleed neutral matte; artboard centred with a soft resting shadow and crop-style corner marks.
- Floating capsules and a circular tool rail; panels, popovers and dialogs are solid sheets.
- One system-blue accent in two strengths: an indicator blue for rings and outlines, a deeper fill behind white text.
- System font, 13px, hierarchy by weight (400/600), tabular numerals, sentence case.
- Lucide line icons at 1.75px stroke, drawn at 20 to 21px.
- Chrome recedes to 50% opacity while a stroke is in progress.

## Colors

A near-achromatic, Apple-system palette in which a single blue carries all meaning and the user's artwork supplies all other colour.

### Primary
- **System Blue (indicator)** (`accent`, light `accent-light`): focus rings (2px outline), the current-frame ring in the timeline, selected-swatch and colour-target rings, the drop-zone dash, range-slider accent, and the canvas focus inset. Never behind text.
- **Deep System Blue (fill)** (`accent-fill`, hover `accent-fill-hover`): every filled "this is selected" state that carries white text or an icon: the active tool button, the selected layer row, the highlighted menu row, the checked anchor cell, the hovered ruler column, and the primary button (Save, dialog confirm). Chosen so white on it clears AA (about 5.5:1).
- **Blue Tint** (`accent-tint`): the current frame tile's wash, the drop-zone wash, and text selection.

### Secondary
- **System Green** (`success`, light `success-light`): the on-state track of switches. Nowhere else.

### Tertiary
- **System Red** (`danger`, light `danger-light`): error notices, inline error text, and destructive menu items.

### Neutral
- **Studio Matte** (`matte`, light `matte-light`): the full-bleed stage behind the artboard; also the app background.
- **Floating Surface** (`surface`, light `surface-light`): capsule bars, tool rail, zoom capsule, timeline. Near-opaque (94 to 95%), no blur.
- **Solid Sheet** (`surface-solid`, light `surface-solid-light`): panels, popovers, menus, dialogs, notices, the ruler strips, and the 2.5px gap ring that separates stacked swatches.
- **Raised Segment** (`surface-2`, light `surface-2-light`): the selected segment of a segmented control.
- **Hairline** (`border`) and **Separator** (`separator`): 0.5px edges on every floating group and sheet; dividers in bars (1x18px), panel footers, menu rules, the shortcuts sheet.
- **Fills** (`fill`, `fill-2`): `fill` for pressed toggles, secondary buttons and the off-switch track; `fill-2` for text fields, selects, segmented tracks, preset chips and the add-swatch button.
- **State washes** (`hover`, `press`): hover and press backgrounds on plain buttons (hover only where the device can hover).
- **Labels** (`label`, `label-2`, `label-3`): primary text; secondary text (hints, sub-lines, frame numbers, section titles, row captions); tertiary for disabled controls and the unsaved-document dot.
- **Checkerboard** (`check-a`, `check-b`): transparency behind the artboard, layer thumbnails, frame tiles and the timeline preview; 8px cells, aligned to the document origin.
- **Corner Mark** (`mark`): the four crop-style marks just outside the artboard.
- **Artboard Shadow** (`artboard-shadow`): colour of the single canvas-drawn shadow under the artboard.

### Named Rules
**The One Blue Rule.** Blue means selected, focused, or the one primary action, and nothing else. Use the indicator blue for rings and outlines; use the deep fill whenever text or an icon sits on it.

**The Signal Colour Rule.** Green appears only on a switch that is on; red appears only for danger and errors. Neither is decoration.

**The Colourless Chrome Rule.** The matte and surfaces stay neutral grey; the artwork owns chroma. Do not tint the chrome toward a brand hue.

## Typography

**Display Font:** none; the editor has no display role.
**Body Font:** the system stack (`-apple-system`, `SF Pro Text`, `system-ui`, `Segoe UI Variable Text`, `Segoe UI`, Roboto, Helvetica Neue, Arial, sans-serif). No font is shipped.
**Label/Mono Font:** the same family; numerals are tabular everywhere (`font-variant-numeric: tabular-nums`).

**Character:** platform-native and invisible: SF on Apple devices, Segoe on Windows, Roboto on Android, so the editor feels like a native tool on each.

### Hierarchy
- **Title** (600, 15px, 20px): dialog titles only.
- **Label** (600, 13px, 18px): tool name in the options capsule, document title, labelled buttons, panel titles, values in steppers and sliders, the current frame number.
- **Body** (400, 13px, 18px, -0.006em): controls, menu items, field text, hints. Layer names step to 500.
- **Label Small** (600, 12px): zoom percentage, colour-popover section titles, shortcut-sheet group headings.
- **Caption** (400, 11px, 14px): layer opacity sub-line, frame numbers.
- Canvas rulers draw their numerals at 600, 10px in the same family.

### Named Rules
**The Weight-Not-Size Rule.** Hierarchy comes from weight (400 vs 600) and label tier (`label` / `label-2`), within a 11 to 15px band. No size above 15px appears in the chrome.

**The Sentence Case Rule.** Every label, title and menu item is sentence case. No uppercase, no tracking-widened micro-labels.

## Layout

Canvas first: the stage fills the host (`position: absolute; inset: 0`) and the artboard is fitted inside the insets left by the chrome. Floating groups sit 12px (`gap`) from the host edge:

- Top-left capsule: Document button (title, unsaved dot, chevron), separator, Undo, Redo.
- Top-centre capsule: the active tool's name and options; empty when the tool has none.
- Top-right capsule: Layers, Animate, separator, Export..., Save (host only).
- Left, vertically centred: the tool rail (circular tools, rules between groups, colour well last).
- Bottom-right: zoom capsule (coords or size, minus, percentage, plus, fit).
- Panels (Layers) open below the top-right capsule, 272px wide; the timeline is a 76px-tall capsule centred at the bottom.

Bars are the control height plus 12px (44px fine pointer). Inside groups the rhythm is 2px between bar buttons, 4px between rail tools and frame tiles, 8 to 12px between grouped fields; dialogs inset 20px.

Responsive behaviour is driven by container queries on the editor's own box (`container: pe / size`) plus a measured layout:
- Below 1000px wide: top-right labels collapse to icons; tool hints hide.
- Below 640px wide: the rail becomes a horizontal bottom dock (tools max 42px), the options capsule sits above it, zoom moves top-right, panels and the timeline become full-width sheets.
- Below 640 x 520: the zoom capsule hides (pinch, wheel and the Document menu cover it).
- Below 440px wide: the document title collapses to a glyph button.
- Below 520px tall: the colour spectrum shortens to 96px and the palette scrolls.
- Measured: when the options capsule would touch a side group it drops to a second row (`ctx-below`); when side groups would collide they shed secondary buttons that also live in the Document menu (`tight`).
- Chrome modes for hosts: `minimal` hides the bars, `none` hides all floating chrome; focus mode leaves only an exit capsule.

Coarse pointers raise controls to 44px, tools to 44px, swatches to 36px, menu rows to 44px, and switches to a 50x30 track.

## Elevation & Depth

A hybrid: the chrome floats on soft, two-layer ambient shadows and a 0.5px hairline, while the canvas itself carries one soft drawn shadow that makes the artboard read as a sheet resting on the matte. There is no backdrop blur: floating surfaces are near-opaque, and blur over a live canvas would cost frames for no visible effect. `prefers-reduced-transparency` and `prefers-contrast: more` swap every surface to its solid value; high contrast also strengthens borders to `label-3` and raises `label-2` to `label`.

### Shadow Vocabulary
- **Float** (`box-shadow: 0 8px 28px rgba(0,0,0,.38), 0 1px 3px rgba(0,0,0,.32)`; light `0 8px 28px rgba(20,20,50,.12), 0 1px 3px rgba(0,0,0,.08)`): every floating group and notice.
- **Pop** (`box-shadow: 0 18px 50px rgba(0,0,0,.5), 0 2px 6px rgba(0,0,0,.35)`; light `0 18px 50px rgba(20,20,50,.2), 0 2px 6px rgba(0,0,0,.1)`): popovers, menus and dialogs, which sit above the floating layer.
- **Artboard** (canvas shadow, blur 36px, offset-y 10px, colour `artboard-shadow`): the artwork's single resting shadow.
- **Raised segment** (`0 1px 3px rgba(0,0,0,.25), 0 0 0 .5px border`; light 0.12): the selected segment of a segmented control, iOS style.
- **Swatch ring** (`inset 0 0 0 1px rgba(235,235,245,.42)`; light `rgba(60,60,67,.36)`): hairline that keeps any swatch colour visible on any surface; selection adds a 2px surface gap and a 4px accent ring.

### Named Rules
**The Near-Opaque Rule.** Floating groups are 94 to 95% opaque with no blur; panels, popovers, menus and dialogs are fully solid. Depth comes from shadow and hairline, never from frosted glass.

**The Recede Rule.** While a stroke is in progress, all floating chrome fades to 50% and stops taking pointer events, so the artwork owns attention.

## Shapes

Round, concentric, Apple-system geometry. Bars, the zoom capsule, notices, primary and secondary buttons and every button inside a bar are capsules (999px). Tool buttons and swatches are circles. The rail's radius is half a tool plus its 6px padding, so it reads as a capsule around circles. Sheets step up with size: controls 8px, list rows and frame tiles 10px, panels and popovers 14px, dialogs 16px, the timeline 20px. Nested shapes are concentric: the segmented track is 9px around 7px segments with 2px padding. Edges are 0.5px hairlines. On the canvas, marks are straight 1px crop ticks, 12px long, 6px off each artboard corner.

### Named Rules
**The Concentric Rule.** An inner radius equals the outer radius minus the padding between them. Never put a sharper corner inside a softer one at a different centre.

## Components

### Buttons
Quiet until needed: plain buttons have no background at rest.
- **Shape:** 8px in sheets (`ctl`), capsule (999px) inside any bar and in dialog actions.
- **Primary:** deep blue fill, white 600 text, 0 14px, capsule. One per context (Save, the dialog's confirm).
- **Secondary:** `fill` background, 600 text, capsule. Dialog cancel uses `fill` at 500.
- **Plain / icon:** transparent, 32px square for icons with 20px Lucide glyphs; `hover` wash on hover-capable devices, `press` on active, `fill` when `aria-pressed`.
- **Disabled:** text drops to `label-3`; no hover.
- **Focus:** 2px `accent` outline, 1px offset (0 for fields, 4px for swatches).

### Tool rail
- **Style:** vertical floating capsule, 6px padding, 4px gap; 40px circular tool buttons with 21px icons; 22px separator rules between groups.
- **Active:** the selected tool fills with deep blue and white icon.
- **Colour well:** last in the rail; primary colour 26px circle overlapping a 22px secondary circle, each with the swatch ring.

### Capsule bars
- **Style:** `surface`, 0.5px hairline, float shadow, 44px tall, 6px padding, 2px gaps, 1x18px separators.
- **Options capsule:** tool name (600) then its options (steppers, segmented controls, switches) and a secondary-label hint; scrolls horizontally rather than wrapping.

### Segmented control and switch
- **Segmented:** `fill-2` track, 2px padding; the checked segment rises on `surface-2` with the raised-segment shadow.
- **Switch:** iOS style; a full-size 46x32 target drawing a 38x22 track (`fill` off, `success` on) and an 18px white thumb that slides 16px in 200ms.

### Inputs / Fields
- **Style:** borderless, `fill-2` background, 8px radius, 32px tall, 0 10px, tabular numerals. Selects get a 16px chevron icon, not the native arrow.
- **Focus:** 2px `accent` outline, no offset.
- **Range:** native slider with `accent-color` set to the indicator blue.
- **Error:** inline text in `danger`.

### Panels and lists (Layers)
- **Corner Style:** 14px.
- **Background:** `surface-solid`, hairline border, float shadow.
- **Header:** 600 13px title, capsule icon buttons. **Footer / props:** 0.5px separator above.
- **Rows:** 52px tall, 10px radius, 38px pixelated checkerboard thumbnail, name (500) over a caption sub-line; visibility and lock icon buttons in `label-2`. Hover shows the `hover` wash; the selected row fills with deep blue and all its text and icons turn white.

### Timeline
- **Style:** floating 76px capsule (20px radius) with a 52px live preview, transport icons, frame tiles and a duration field.
- **Frames:** 50x60 tiles with 38px checkerboard thumbnails and a caption number; the current frame gets the blue tint and a 1.5px inset indicator ring.

### Menus and popovers
- **Popover:** `surface-solid`, 14px radius, pop shadow, 6px padding, anchored to its trigger.
- **Menu rows:** 30px (44px coarse), 7px radius, 18px icon in `label-2`, right-aligned shortcut text; hover and keyboard focus fill the row with deep blue and turn its text, icon and shortcut white (macOS menu highlight).

### Dialogs
- **Style:** sheet-like, `surface-solid`, 16px radius, pop shadow, up to 420px inside a 32% black scrim local to the editor host. Title 15px/600 at 20px inset; rows label (`label-2`, min 80px) then control; capsule actions right-aligned, primary filled.
- **Preset chips:** 28px capsules on `fill-2`.

### Colour popover (signature)
- Primary and secondary 30px circular targets (checked target ringed in accent), swap and palette-pin actions; a swatch grid of 28px circles with the swatch ring (hover scales 1.06; selected gets the 2px gap + accent ring; add-swatch is a `fill-2` circle with a plus); a 132px saturation/value field (10px radius), 16px hue and alpha strips (8px radius) with 16px white-ringed knobs; a 32px preview chip and hex field.

### Notices
- Capsule on `surface-solid` with float shadow, 500 weight, centred below the top bars; error tone switches the text to `danger`.

### Canvas furniture
- **Artboard:** checkerboard (8px screen-fixed cells) with the artboard shadow, four crop-style corner marks in `mark`.
- **Brush preview:** the next stroke's pixels at 85% opacity with a two-tone (black/white) footprint outline so it reads on any colour.
- **Rulers (optional, off by default):** `surface-solid` strips 18px tall and 26px wide with `separator` hairlines and `label-3` numerals; once pixels are countable each column and row gets its own cell, and the hovered column and row fill with deep blue and carry white numerals.

### Icons
Lucide (ISC), vendored: 24-unit grid, `currentColor` stroke at 1.75px, round caps and joins; 20px by default, 21px in the rail, 16 to 18px in menus and small controls.

## Do's and Don'ts

### Do:
- **Do** keep the artwork the most saturated thing on screen; chrome stays on the neutral matte and surfaces.
- **Do** use `accent` (#0a84ff / #007aff) for rings, outlines and indicators, and `accent-fill` (#0062cc) for any filled state that carries text or an icon.
- **Do** make every bar a capsule and every tool and swatch a circle; keep nested radii concentric.
- **Do** give every floating group a 0.5px hairline and the float shadow, and every popover, menu and dialog the pop shadow on a solid sheet.
- **Do** size controls from `--pe-ctl` and `--pe-tool` (32/40px, 44px on coarse pointers) and inset groups 12px from the host edge.
- **Do** adapt with container queries on the editor's box, and shed secondary buttons into the Document menu before letting groups collide.
- **Do** expose any new colour, size or radius as a `--pe-` custom property on the host, with dark, light and auto values.
- **Do** use Lucide line icons at 1.75px stroke; draw new icons on the same grid.
- **Do** fade floating chrome to 50% while a stroke is in progress, and set every duration to 0 under reduced motion.

### Don't:
- **Don't** use green or red for anything but the switch on-state and danger/errors.
- **Don't** add backdrop blur or glass effects; surfaces are near-opaque or solid.
- **Don't** dock panels or toolbars to the host edges; controls float.
- **Don't** use uppercase or letter-spaced micro-labels, or type sizes above 15px in the chrome.
- **Don't** add decorative gradients; gradients exist only where they are the data (the colour spectrum, hue and alpha strips).
- **Don't** ship Apple assets (SF Symbols, SF Pro font files); rely on the system stack and Lucide.
- **Don't** animate tool switches, painting or zoom; motion is reserved for sheets appearing (fade and scale from 0.98 in 200ms, `cubic-bezier(0.2, 0, 0, 1)`) and switches sliding.
- **Don't** smooth pixels: thumbnails, frame tiles and previews render with `image-rendering: pixelated`.

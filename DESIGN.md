---
name: Pixiful
description: A sheet of pixel paper and a box of colors. A few quiet controls float above the artwork and show only what the moment needs.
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
  canvas-check-a: "#53535a"
  canvas-check-a-light: "#ffffff"
  canvas-check-b: "#49494f"
  canvas-check-b-light: "#f0f0f4"
  canvas-edge: "rgba(255, 255, 255, 0.16)"
  canvas-edge-light: "rgba(30, 30, 70, 0.22)"
  grid: "rgba(255, 255, 255, 0.16)"
  grid-light: "rgba(0, 0, 0, 0.07)"
  tip: "#3d3d43"
  tip-light: "#26262b"
  on-tip: "rgba(255, 255, 255, 0.94)"
  on-tip-light: "#ffffff"
  artboard-shadow: "rgba(0, 0, 0, 0.55)"
  artboard-shadow-light: "rgba(30, 30, 70, 0.18)"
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
  quick: "30px"
  quick-dot: "22px"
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
    width: "208px"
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
    backgroundColor: "{colors.accent-tint}"
    textColor: "{colors.label}"
    rounded: "{rounded.row}"
    height: "52px"
  palette-bar:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.capsule}"
    height: "44px"
  palette-swatch:
    rounded: "{rounded.round}"
    size: "{spacing.quick-dot}"
  tooltip:
    backgroundColor: "{colors.tip}"
    textColor: "{colors.on-tip}"
    rounded: "{rounded.row}"
    padding: "6px 10px"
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

# Design System: Pixiful

`src/ui/styles.ts` is the source of truth for every token. This page describes what ships after iteration 6.

## Overview

**Creative North Star: "Pixel paper and a box of colors"**

The artwork rests on a sheet of pixel paper, framed by a full-bleed neutral matte. A few near-opaque groups float above it: tools on the left, the palette at the bottom, the active tool's one main option at the top center, the document top-left, panels, Export and Save top-right (a host's Close in its own capsule beside them), zoom bottom-right. Nothing is docked to an edge. The chrome is colorless, so the only color on screen is the user's palette and their drawing, plus one blue that marks what is selected, focused, or the one action to take (and two signal colors used only as signals: green for a switch that is on, red for danger).

Two words decide every choice:

- **Minimal** means few controls at a time, not fewer features. Each moment shows what it needs. The rest is one step away and has a name and a one-line explanation when it appears.
- **Immersive** means the artwork has a clear place on screen in both themes. The controls stay steady while you draw. Motion answers the person; the canvas itself never animates.

The tone is casual and friendly. The craft is professional: precise geometry, real contrast, no decoration.

Density is compact on fine pointers (13px type, 32px controls, 12px insets) and grows to 44px targets on coarse pointers. The same chrome runs full-window and inside a host's box down to 280x280. It adapts with container queries on the editor's own box and a measured layout, never viewport media queries, because the editor lives in someone else's page. Every token is a `--pixiful-` custom property on the host element, so integrators can retheme it without piercing the shadow root. Dark is the default theme; light and auto (follows the OS) are first-class.

The world refuses generic SaaS chrome: no cards on cards, no decorative gradients, no glass blur, no uppercase micro-labels, no Apple assets (the system font stack resolves to SF only where the OS provides it).

**Key characteristics:**
- Transparency uses a soft two-tone checker. View → Canvas background offers Match theme, Light and Dark; View → Theme offers Match system, Light and Dark. View also has an optional pixel grid. The canvas has a subtle edge and a soft shadow.
- A palette bar: the color well and the palette's swatches are always on screen.
- Tool options in two levels: the bar shows the tool icon and one main option. The icon opens the full options popover.
- Floating capsules and a circular tool rail; panels, popovers and dialogs are solid sheets.
- One system-blue accent in two strengths. Save is the one filled action in the chrome.
- System font, 13px, hierarchy by weight (400/600), tabular numerals, sentence case, plain words.
- Lucide line icons at 1.75px stroke.
- Tooltips with a name, a shortcut and one plain line.

## Colors

A near-achromatic chrome in which a single blue carries all meaning. The palette and the artwork supply all other color.

### Primary
- **System Blue (indicator)** (`accent`, light `accent-light`): focus rings (2px outline), the selected-swatch ring, the current-frame ring, the drop-zone dash, the range-slider accent, the mirror guide lines on the canvas. Never behind text.
- **Deep System Blue (fill)** (`accent-fill`, hover `accent-fill-hover`): every filled "this is selected" state that carries white text or an icon: the active tool, the checked anchor cell, the hovered ruler column, and the primary button (Save in the top-right bar, a dialog's confirm). White on it clears AA (about 5.5:1).
- **Blue Tint** (`accent-tint`): the selected layer row, the current frame tile, the drop-zone wash, text selection.

### Secondary
- **System Green** (`success`): the on-state of a switch. Nowhere else.

### Tertiary
- **System Red** (`danger`): error notices, inline error text, destructive actions.

### Neutral
- **Matte** (`matte`): the full-bleed stage behind the paper; also the app background.
- **Paper**: a low-contrast checker under the artwork. Checks span 8 artwork pixels at normal editing zoom. Small sprites use smaller checks, and the checks grow in artwork pixels when the canvas is zoomed far out. Layers, Animate, and Export use the same colors and scale the artwork-aligned checker to the preview. Color and opacity controls use those colors with a fixed checker size.
- **Pixel Grid** (`grid`): optional hairlines between pixels at editing zoom. The grid starts off.
- **Floating Surface** (`surface`): capsule bars, tool rail, palette bar, zoom capsule, timeline. Near-opaque (94 to 95%), no blur.
- **Solid Sheet** (`surface-solid`): panels, popovers, menus, dialogs, notices, ruler strips, and the gap ring around the color well.
- **Raised Segment** (`seg-on`): the selected segment of a segmented control.
- **Hairline** (`border`) and **Separator** (`separator`): 0.5px edges on floating groups and sheets; dividers in bars.
- **Fills** (`fill`, `fill-2`): `fill` for pressed toggles, secondary buttons and the off-switch track; `fill-2` for fields, segmented tracks, preset chips and the export preview's stage.
- **State washes** (`hover`, `press`): hover (only where the device can hover) and press backgrounds on plain buttons.
- **Labels** (`label`, `label-2`, `label-3`): primary text; secondary text (hints, explanations, captions); disabled controls.
- **Tooltip** (`tip`, `on-tip`): a solid plate darker or lighter than the surface, so it reads as a different layer.
- **Artboard Edge and Shadow**: a hairline just outside the artwork and a canvas-drawn shadow beneath it.

### Named Rules
**The One Blue Rule.** Blue means selected, focused, or the one primary action, and nothing else.

**The Signal Color Rule.** Green appears only on a switch that is on; red only for danger and errors.

**The Colorless Chrome Rule.** The matte and surfaces stay neutral gray. The only chroma in the chrome is the user's own palette in the palette bar.

**Artboard contrast.** The transparency background follows the editor theme until the artist chooses light or dark in View. Background and grid choices affect only the editing view.

## Typography

**Body font:** the system stack (`-apple-system`, `SF Pro Text`, `system-ui`, `Segoe UI Variable Text`, `Segoe UI`, Roboto, Helvetica Neue, Arial, sans-serif). No font is shipped. Numerals are tabular everywhere.

### Hierarchy
- **Title** (600, 15px, 20px): dialog titles only.
- **Label** (600, 13px, 18px): the tool name in the options bar and popover, the document title, labeled buttons, panel titles, stepper values.
- **Body** (400, 13px, 18px): controls, menu items, field text, hints. Option labels and layer names step to 500.
- **Label Small** (600, 12px): the zoom readout, section titles, shortcut-sheet group headings, tooltip names.
- **Caption** (400, 11 to 12px, 14 to 16px): option explanations, tooltip descriptions, layer sub-lines, frame numbers.

### Named Rules
**The Weight-Not-Size Rule.** Hierarchy comes from weight and label tier within an 11 to 15px band.

**The Sentence Case Rule.** Every label, title and menu item is sentence case.

**The Plain Words Rule.** Labels use everyday words: "Clean lines", "Mirror left–right", "This area / Everywhere", "Box / Same color", "New drawing". A technical term may follow in the explanation ("pixel-perfect"), never lead. Zoom and export size use the same word: a multiplier ("20×", "8×").

## Layout

The stage fills the host. Fit grows the safe area from the stage center: it takes the clear rectangles around the floating controls that contain the center, and the artwork fills the limiting axis of the one that fits it largest, aiming for the stage center on each axis and moving only as far as needed to stay inside. Bars above and below the center never push it into a taller gap beside them. A smaller rectangle wins only by placing the artwork far nearer the center, and the artwork leaves the center only when a panel covers it or the room around it is a sliver; it then lands as near the center as it can. The calculation uses the same 12px host gutter and display cutout insets as the panels, plus the standard 8px clearance around floating controls. Fractional scales use nearest-neighbor rendering. The Zoom menu's “Fit to whole pixels” command uses the same positioning with the largest whole-device-pixel scale that fits. It uses exact Fit when the artwork needs to be smaller than one display pixel per source pixel. Manual zoom controls still step through presets.

Panel registration marks the panel as floating chrome. Fit uses the live bounds of visible floating groups directly under the workspace. A panel reserves artwork space by default. A surface configured as an overlay can cover the artwork and still clears other docked panels. Changes to membership, size, and position are batched on animation frames. Menus and open panel dialogs can temporarily cover the artwork. See [Artwork safe area and Fit](docs/architecture/architecture.md#artwork-safe-area-and-fit) and [Fitted safe area and artwork placement](docs/architecture/safe-area.md).

Wide hosts (more than 640px):
- Top-left capsule: Document (title, unsaved dot, chevron), then Screen (the same menu as View → Screen: Zen mode, full screen). Undo and Redo join it with the first edit and then stay.
- Top-center capsule: the active tool icon, its main option, and any option that is switched on. The icon's chevron opens the full options. When the capsule would touch a side capsule it slides along the top row, as near the center as it fits.
- Top-right capsule: Layers, Animate, Panels, separator, Export, Save. Save is a filled icon button and the bar's one primary action; its label is the accessible name and tooltip. A host's Close sits alone in its own capsule at the right edge, 12 px from the rest, so it reads as separate and is hard to hit by mistake; it turns red on hover or focus. Layout places such end bars from the right edge and moves the capsule left of them, and the artwork fits around them like any group ([safe area](docs/architecture/safe-area.md)). Its own visibility row, Quick actions, sits with the other panels and is disabled in the capsule's menu so only View → Panels can hide the capsule.
- Left, vertically centered: the tool rail (seven circular tools, one rule between the drawing tools and the rest).
- Bottom center: the palette bar (color well, up to twelve swatches, more by scrolling). It sits under the middle of the paper and keeps clear of the rail and the zoom capsule. With the timeline open the two share the bottom row when both fit (colors on the left, the timeline on the right, the pair centered together under the paper); otherwise the palette bar sits above the timeline, both centered on the same line (nudged only as far as the wider timeline needs).
- Bottom-right: zoom capsule (minus, multiplier, plus). Press the multiplier to open Zoom. Fit shows in it while the view is not the fitted one, and goes again after a fit. The pointer position joins it while rulers are on.
- Layers opens below the top-right capsule. On first open it fits the longest layer name, up to the preferred initial maximum of 208px (288px with a coarse pointer). Hosts can set `--pixiful-panel-initial-max-w` to choose the cap. Later opens keep the fitted or manually resized width, even if a layer name changes. Drag its left edge to change its width, or focus the handle and use Left and Right. The right edge stays in place. The grip appears on panel hover or keyboard focus, and stays visible on touch. On compact hosts, Layers opens as a right-aligned sheet with resizing available on touch. The Layers button opens and closes it. Its header is as tall as a bar. The opacity footer puts the label and percentage above a full-width slider at every panel width. Short editors offer opacity in Layer actions. A layer caption shows “Locked · Hidden” when both states apply. Hide and Lock appear on hover or focus with a fine pointer and stay in view on touch. A name too long for its room fades out at its end, like the swatch strip. The minimum width fits the thumbnail and both actions. The timeline is a capsule at the bottom center, exactly as tall as the palette bar.

Compact hosts (640px or less): a bottom stack, bottom to top:
1. The timeline, when open.
2. The palette row: color well, a scrolling swatch strip, the Options button.
3. The tool dock.
4. Selection actions, only while a selection is active.

Tool options stay in the top row, between the side capsules, whenever they fit there (with labels, else icons only); the Options button then steps back. Only when the top row has no room do they open from the Options button.

When two rows would squeeze the paper, or the dock would wrap, the dock shows only the current tool (pressing it opens all tools) and shares one row with the palette. Zoom tries the bottom edge and then the next occupied row. When neither row has room, the readout can join Colors and still opens the full Zoom menu.

Docking checks the rectangles that intersect a panel's preferred position. Enabled panels can switch to a compact presentation as the host shrinks. Layers and Animate can use launchers that open their live controls. A scrollable controls dock provides access in hosts too short for separate docks.

Measured rules, in order: side groups shed secondary buttons into the Document menu when they would collide (`export-tight`, then `tight` to `tiniest`, and last a host's toolbar Fit, which the zoom menu keeps, as `fit-tight`; if Close still does not fit, Quick actions drops below it at the right edge); the options capsule slides along the top row, then shows icons only there, then drops to a second row (`ctx-below`), then shows icons only (`ctx-icons`), then collapses to one Options button (`ctx-collapsed`) on wide-but-short hosts.

Chrome modes for hosts: `minimal` hides the top bars (the options, rail and palette stay), `none` hides all floating chrome. [Zen mode](docs/design/zen-mode.md) (F) leaves the Main menu and Screen buttons. Hidden groups keep their docked places and return over the artwork from their edge.

Coarse pointers raise controls and tools to 44px, palette-bar swatches to 44px targets with 30px dots, menu rows to 44px.

## Elevation & Depth

The chrome floats on soft two-layer ambient shadows and a 0.5px hairline. The canvas carries one soft drawn shadow that makes the paper read as a sheet on the matte. There is no backdrop blur. `prefers-reduced-transparency` and `prefers-contrast: more` swap every surface to its solid value; high contrast also strengthens borders and raises `label-2` to `label`.

### Shadow Vocabulary
- **Float** (`--pixiful-shadow`): every floating group, notice and tooltip.
- **Pop** (`--pixiful-shadow-pop`): popovers, menus and dialogs.
- **Artboard** (canvas shadow, blur 36px, offset-y 10px, `artboard-shadow`): the paper's single resting shadow.
- **Raised segment**: the selected segment of a segmented control.
- **Swatch ring** (`--pixiful-swatch-ring`): a hairline that keeps any swatch color visible on any surface; selection adds a 2px surface gap and a 4px accent ring.

### Named Rules
**The Near-Opaque Rule.** Floating groups are 94 to 95% opaque with no blur; sheets are solid.

**Drawing over controls.** A stroke stays on the canvas when it crosses a control. Controls keep their usual opacity. Zen mode still hides controls during a stroke.

## Shapes

Round, concentric geometry. Bars, the palette bar, the zoom capsule, notices and every button inside a bar are capsules. Tool buttons, the color well and swatches are circles. Sheets step up with size: controls 8px, rows and tooltips 10px, the export stage 12px, panels and popovers 14px, dialogs 16px. The timeline is a capsule like the palette bar. Every bar is equally thick: each horizontal bar (document, tool options, panels and Export, a host's Close, colors, timeline, zoom, the compact dock) is one control plus 12px tall (44px, 56px on touch), and the vertical tool rail is exactly that wide. Only the Layers panel is larger. Nested shapes are concentric. Edges are 0.5px hairlines.

## Motion

Motion answers the person and then stops. All of it is off under `prefers-reduced-motion`.

- **Press:** icon buttons, tools, segments, the well and frame tiles scale to 0.92 while pressed (140ms).
- **Pop:** the icon of a newly active tool, a picked swatch and the color well when its color changes scale to 1.22 and back (300ms).
- **Settle:** panels, popovers, menus and dialogs fade and scale in from 0.96 with a small overshoot (`--pixiful-spring`, 200ms). A switch thumb slides with the same curve.
- **Breathe:** the first-run cue under the paper dims twice, then rests. It is fully visible from the first frame.

**The Still Canvas Rule.** Painting, tool switches on the canvas and zoom never animate. Every pixel lands at once.

## Components

### Buttons
- **Primary:** deep blue fill, white 600 text, capsule. One per context.
- **Secondary:** `fill` background, capsule. Dialog cancel and "Copy image".
- **Plain / icon:** transparent, 32px; hover wash, press wash, `fill` when pressed on.
- **Focus:** 2px `accent` outline.

### Tool rail
A vertical floating capsule, 6px padding, 4px gap; 40px circular tools with 21px icons. The selected tool fills deep blue. On compact hosts it is a horizontal dock.

### Palette bar (signature)
- **Color well:** a 40px button showing the main color as a large circle with the second color tucked behind it. It opens the color popover.
- **Swatch strip:** the document palette in order. Each swatch is a 30px-wide target with a 22px dot (44 / 30 on touch). The current color carries the accent ring. Click picks the main color; right-click picks the second color. The strip is a listbox with one tab stop. Where it continues off the edge it fades.
- **Options button** (compact hosts only): opens the tool options popover.
- The default palette is ordered like a box of crayons: twelve basics first, then twelve shades.

### Tool options
- **Bar:** tool icon with a chevron, separator, the main option (size stepper, shape or mode segments), a chip for each enabled mirror, and selection actions when a selection exists. Clean lines starts off and lives in the popover.
- **Popover:** the tool name, then every option as a row. Steppers and segments sit to the right of a 500-weight label. On/off options are switch rows: label, one explanation line in `label-2`, and a 38x22 switch (`fill` off, `success` on).
- A selection adds its actions (flip, rotate, crop, erase, Deselect, Done) to whatever tool is active.

### Tooltips
A solid plate (`tip`), 10px radius, 12px text: name in 600, the shortcut dimmed, and one plain line below. It shows after a 500ms hover (80ms when moving along a toolbar) or at once on keyboard focus, beside the rail's tools and below or above everything else. Touch has no tooltips; every control keeps its accessible name. No native `title` attributes remain on controls.

### Segmented control and fields
- **Segmented:** `fill-2` track, 2px padding; the checked segment rises on `seg-on`.
- **Field:** borderless, `fill-2` background, 8px radius, 32px tall, tabular numerals. Selects use the same trailing 14px chevron as dropdown buttons.
- **Range:** native slider with the indicator blue.

### Panels and lists (Layers)
`surface-solid`, 14px radius, float shadow. Rows are at least 40px high (52px on touch) with a frame-sized thumbnail, a name and room for a caption. The selected row takes the blue tint.

### Animate
A floating capsule as tall as the palette bar (44px, 56px on touch), with transport icons, frame tiles and a frame-time field. A frame tile is its thumbnail edge to edge, 4px taller than a control (36px, 48px on touch), with the frame number on a small dark badge in the bottom-left corner, which reads on any thumbnail. The current frame gets a 2px blue ring, and its badge turns the same blue and tucks into the ring's corner; the frame on screen during playback gets an outline. Onion skin is off by default. Turn it on with O, the timeline control or the Animate menu to show neighboring frames beneath the current frame.

### Menus and popovers
- **Menu design:** Follow the [menu design guidelines](docs/design/menu-guidelines.md) when naming, ordering, grouping, or adding commands.
- **Popover:** `surface-solid`, 14px radius, pop shadow, anchored to its control. The color popover opens above the well; kept open (pinned), it steps aside into the matte beside the paper when there is room.
- **Menu rows:** 30px (44px coarse), with an 18px leading icon. Shortcuts, submenu chevrons and selection checkmarks occupy the trailing edge. Single-key shortcuts are centered in the same width as a chevron. Hover and focus fill the row deep blue.
- **Main menu:** New, Open, Save and Export lead the menu. Edit, Drawing, View, registered panel groups, Palette and AI (when AI is available) organize commands. Panel context menus use the same command groups. Help contains the build version, shortcuts, and external links. A menu taller than its host scrolls. See the [menu inventory](docs/design/design-system.md#menu-inventory).

### Dialogs
Sheet-like, `surface-solid`, 16px radius, pop shadow, up to 420px inside a scrim local to the editor host. Rows: a `label-2` label (min 64px) then the control. Actions are capsules, right-aligned, wrapping on narrow hosts.
- **Export:** a preview on a `fill-2` stage (this frame, the animation playing, or the whole sheet), a size segment (1×, 2×, 4×, 8×, Custom) that starts at the largest size within 512px, the resulting pixel size, and the file name.

### Color popover
Main and second color targets, swap, keep open; the palette grid; a 132px saturation/value field, hue and opacity strips, a preview chip and a hex field.

### Notices
Every toast is built by `Toast.render()` (`src/ui/toast.ts`) and shares one look: a capsule on `surface-solid` with the Float shadow, 36px on one row (52px on touch), with a radius of half that height. The message (`label`, 500, start-aligned) comes first. When it has a title line (600), a second line in `label-2` says what is happening, or in `danger` why something stopped. Its actions (filled capsules, 600) sit on a row of their own 8px below it, on the left, 14px from the bottom edge, the same as the side inset. A quiet icon-only Close sits at the right: a 44px-wide target on desktop and touch alike that reaches the toast’s top, right and bottom edges, with its icon level with the first line. A toast without actions is a single row. Only an action that matters most, such as the app’s Update now, takes the accent fill. Errors turn the text `danger`.

All toasts sit in one place: centered under the top bars, clear of every dock, 8px apart. The app’s own lane (Update and recovery messages) comes first, because it lives outside the editor and keeps working while a dialog has the editor blocked. The editor’s notices stack below it. When there is no free slot, the editor’s notice waits and the app’s toast takes the top edge.

### Canvas furniture
- **Paper:** the checker and grid described above, with the artboard shadow.
- **Brush preview:** the next stroke's pixels at 85% opacity with a two-tone outline.
- **Mirror guides:** dashed accent lines on the axes while a mirror is on.
- **Selection:** a two-tone marching outline.
- **Rulers (off by default):** `surface-solid` strips with `label-3` numerals; the hovered column and row fill deep blue.

### Icons
Lucide (ISC), vendored: 24-unit grid, 1.75px stroke, round caps and joins. One icon is authored for this project on the same grid: `filled` (a solid rounded square for the Filled option).

## Do's and Don'ts

### Do:
- **Do** keep the artwork boundary visible in both themes.
- **Do** show one main option per tool in the bar, and give every other option a label and one plain line in the popover.
- **Do** show a mirror in the bar while it is on, so a setting that changes every stroke is never out of sight.
- **Do** keep main-menu paths stable as toolbar controls adapt to the host.
- **Do** let a control arrive when it has something to do: Undo and Redo after the first edit (they then stay), Fit while the view is not fitted.
- **Do** use `accent` for rings and indicators and `accent-fill` for filled states that carry text or an icon.
- **Do** give every control a `data-tip` (name, shortcut, one plain line) and an accessible name.
- **Do** adapt with container queries and measurement on the editor's box.
- **Do** expose any new color, size or radius as a `--pixiful-` custom property with dark, light and auto values.
- **Do** set every duration to 0 under reduced motion.

### Don't:
- **Don't** show a control to someone who has not drawn yet unless they need it to draw.
- **Don't** use tool jargon as a label when a plain word exists.
- **Don't** use green or red for anything but the switch on-state and danger.
- **Don't** add backdrop blur, glass effects or decorative gradients.
- **Don't** dock panels or toolbars to the host edges.
- **Don't** animate painting, the canvas or zoom.
- **Don't** make visibility depend on an animation having run: every element is visible in its resting state.
- **Don't** add native `title` tooltips; use `data-tip`.
- **Don't** ship Apple assets; rely on the system stack and Lucide.
- **Don't** smooth pixels: thumbnails, tiles and previews render with `image-rendering: pixelated`.

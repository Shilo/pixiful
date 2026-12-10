# Design system — "Pixel paper"

> Updated for iteration 6. The full, current description is [DESIGN.md](../../DESIGN.md); this page is the short token reference for integrators.

The artwork rests on a sheet of pixel paper on a full-bleed neutral matte. A few near-opaque groups carry the controls. See [styles.ts](../../src/ui/styles.ts) for the current tokens and [ADR-0008](../architecture/adr/0008-studio-redesign.md) for the layout rationale.

## Theming

Every token is a CSS custom property on the host element, so integrators can restyle without piercing the shadow root:

```css
pixiful-editor {
  --pixiful-accent: #ff375f;          /* indicators, focus */
  --pixiful-accent-fill: #c9184a;     /* filled buttons (keep ≥ 4.5:1 with white) */
  --pixiful-font: "Inter", system-ui;
}
```

`theme="dark"` (default), `"light"`, or `"auto"` (follows `prefers-color-scheme`).

## Color

| Token | Dark | Light | Use |
|---|---|---|---|
| `--pixiful-matte` | `#161618` | `#ececf0` | Stage behind the artboard |
| `--pixiful-surface` | `rgba(38,38,42,.94)` | `rgba(255,255,255,.95)` | Floating bars, rail, timeline |
| `--pixiful-surface-solid` | `#26262a` | `#ffffff` | Panels, popovers, menus, dialogs |
| `--pixiful-label` / `-2` / `-3` | white 92 / 68 / 46 % | black 88 %, `#3c3c43` 78 / 56 % | Primary / secondary / tertiary text |
| `--pixiful-accent` | `#0a84ff` | `#007aff` | Focus rings, selection outlines, current frame |
| `--pixiful-accent-fill` | `#0062cc` | `#0062cc` | Active tool, selected layer, primary button (white text ≥ 5.5:1) |
| `--pixiful-success` | `#30d158` | `#248a3d` | Switch "on" only |
| `--pixiful-danger` | `#ff6961` | `#d70015` | Errors only |
| `--pixiful-canvas-check-a/b` | `#53535a`/`#49494f` | `#fff`/`#f0f0f4` | Shared transparency colors for artwork previews and color controls in Match theme |
| `--pixiful-canvas-edge` | white 16% | `rgba(30,30,70,.22)` | Hairline outside the artwork |
| `--pixiful-grid` | white 16% | black 7% | Optional pixel grid lines |
| `--pixiful-tip` / `--pixiful-on-tip` | `#3d3d43` / white 94 % | `#26262b` / `#fff` | Tooltips |

`--pixiful-mark` (artboard corner marks) was removed in iteration 6 with the marks themselves; setting it has no effect.

One accent, one meaning: blue marks what is selected or focused and the single primary action, and nothing else.

## Type

System stack (`-apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, "Segoe UI Variable Text", …`): SF on Apple devices, Segoe on Windows, Roboto on Android. No font is shipped.

| Role | Size / weight |
|---|---|
| Body, controls | 13 px / 400 |
| Labels, tool name, panel titles | 13 px / 600 |
| Secondary (layer opacity, frame numbers, zoom) | 11–12 px / 400–600 |
| Dialog titles | 15 px / 600 |

Sentence case everywhere, with no uppercase micro-labels. Numerals are tabular.

## Shape & space

| Element | Value |
|---|---|
| Gap from the host edge | 12 px |
| Control height | 32 px (fine pointer) / 44 px (coarse) |
| Tool button | 40 px circle (44 px coarse; 42 px in the compact dock) |
| Bars, zoom, timeline | Capsules (radius 999) |
| Panels, popovers | 14 px radius; dialogs 16 px |
| Controls inside panels | 8 px radius; segmented 9/7 px (concentric) |
| Swatches | 28 px circles (44 px coarse) with a hairline ring; palette-bar swatches are 22 px dots in 30 px targets (`--pixiful-quick-dot`, `--pixiful-quick`; 30 / 44 px coarse) |

## Depth & materials

Floating groups are 94–95 % opaque with a 20 px backdrop blur, a 0.5 px hairline border and a soft two-layer shadow. Panels, popovers and dialogs are fully opaque. `prefers-reduced-transparency` and `prefers-contrast: more` turn all surfaces opaque and strengthen borders. The artboard casts one soft shadow onto the matte.

## Components

- **Bars:** File (title, unsaved dot, chevron) · Undo/Redo; the active tool icon and options; Layers · Animate · Panels · Export · Save (filled icon, the primary action); a host's Close in its own capsule at the right edge. Dropdown buttons use a 14 px trailing chevron and a 4 px gap after text or icons.
- **Tool rail:** circular tool buttons; the selected tool is filled with the accent; a color well sits at the end.
- **Segmented control:** iOS style, with the selected segment raised on a surface.
- **Switch:** iOS style, green when on.
- **Stepper:** for integer values (− 4 px +).
- **Color popover:** Primary/Secondary targets, swap, pin, the palette grid with add and actions, then spectrum, hue, alpha and hex.
- **Layers panel:** rows with a thumbnail, name and opacity/state, plus visibility and lock; the active row is filled with the accent.
- **Animate:** live preview, transport, onion skin, frame tiles (the current one ringed in the accent), add/delete and duration.
- **Menus:** 30 px rows (44 px coarse), a leading icon, and a shared trailing column for shortcuts, chevrons and checkmarks. Hover and focus fill the row with the accent.
- **Dialogs:** sheet-like, with pill actions; the primary action is filled.

## Menu inventory

Use the [menu design guidelines](menu-guidelines.md) for changes to this inventory. The [menu review](menu-review.md) shows the recommended order and wording alongside the audited source.

The top-left drawing button opens the main menu at every layout size. The order below is the display order. Groups are separated by a single divider when both groups have commands.

| Menu | Groups in order |
|---|---|
| **Main** | New, Open, Save, optional Download project file, Export → host document actions and standalone recovery → Edit, Drawing, View, Panels, AI (when AI is available) → Help |
| **AI** | Generate…, AI providers (when a provider takes a key) → Use AI (checkmark, "On this device") |
| **Edit** | Undo, Redo, with the available history action named → Cut, Copy, Paste, Erase selection → Select all, Select everything else, Deselect |
| **Drawing** | Rename, Canvas size |
| **View** | Zoom → Pixel grid, Rulers → Theme (unless the host turns it off), Canvas background → Screen (Zen mode, Enter/Exit full screen) |
| **View → Zoom** | Zoom in, Zoom out → Fit, Fit to whole pixels, Actual size |
| **View → Theme** | Match system, Light, Dark, with a checkmark on the active choice |
| **View → Canvas background** | Match theme, Light, Dark, with a checkmark on the active choice |
| **Panels** | A note that holding a panel moves it or opens its menu → available default-on panels → available default-off panels → each panel's own group: Document, Tools, Tool options, Colors, Zoom, Quick actions, Layers, Animate |
| **Panels → Layers** | New layer, Duplicate layer → Rename layer, Opacity → Hide layer, Lock layer, Draw only on existing pixels → Move up, Move down → Merge with layer below, Delete layer |
| **Panels → Animate** | Play or Pause, Previous frame, Next frame → Onion skin → New frame, Duplicate frame, Frame duration → Move earlier, Move later → Delete frame |
| **Panels → Colors** | Colors (the picker) → Load palette, Save palette → Replace with artwork colors, Restore default palette → where it sits |
| **Help** | Pixiful build version → Pixiful.app website when on another site, Source code on GitHub → app actions, including Install Pixiful when offered → Shortcuts and gestures, Report a problem |

The **zoom readout** opens the Zoom group, including when folded into Colors. **Holding any panel** (Document, Tools, Tool options, Colors, Zoom, Quick actions, Layers, Animate, or a registered one) for a moment lifts it, with a mouse, a finger or a pen: let go without moving and its menu opens, toward the artwork; move instead and it follows to another edge, where a bar turns into a column (left, right) or a row (top, bottom). A secondary click, or the context-menu key or Shift+F10 on a control in it, opens the same menu at once. A tap or click shorter than the hold is the control's own, a swipe still scrolls a strip, and fields, sliders, layer rows and frames never lift their panel. Each panel's menu is one group: its own commands (the palette rows for Colors, the zoom rows for Zoom, the panel checkboxes for Quick actions, the Main commands for Layers and Animate, omitting actions already available inline, such as a layer row's visibility and lock buttons), then where it sits (Place on each side it can use), Float over artwork, Reset size once resized, and Hide (not for Document, which holds the Main menu). The same group is the panel's submenu under Main › Panels. Layers and Animate also keep their **handle** (icon, name, chevron) in their header: a click opens the group, a drag moves the panel at once. Tool options stay a row (their sliders and the Generate prompt need the width), so they move between the top and the bottom only. Phone layouts keep their own placement apart from wide ones. **Palette actions** shares the Colors group. External links have a trailing arrow and an accessible new-tab description. A host's document capabilities govern which commands appear. History and position-dependent commands show disabled when the current drawing cannot use them.

Tool choices and controls with live values stay in their own popovers. The collapsed tool dock shows the available drawing and host tools. Tool Options contains brush size, tip, Clean lines and mirrors for Pencil; size, tip and mirrors for Eraser; area or everywhere and mirrors for Fill; shape, Filled and mirrors for Shapes; box or same color for Select. Eyedropper, Move and Hand offer contextual guidance. Selection controls offer flips, rotation, crop, erase, deselect and placement as applicable. The color picker contains color targets, swap, pin, swatches, add color, palette actions, saturation/value, hue, opacity and hex.

Direct project actions keep common work one step away. Sections make the remaining commands predictable across sizes. A submenu opens beside its parent on click or after a short mouse hover when there is room inside the editor. In tight spaces and on touch, activation replaces the parent at the same position with a Back row. Returning restores focus to the parent item. Keyboard navigation supports arrows, Home, End, letter search and Escape. Zoom, Theme and Canvas background group the related commands under View; Panels holds each panel's group. [Apple menu guidance](https://developer.apple.com/design/human-interface-guidelines/menus) · [GNOME menu guidance](https://developer.gnome.org/hig/patterns/controls/menus.html) · [Microsoft menu guidance](https://learn.microsoft.com/en-us/windows/win32/uxguide/cmd-menus) · [WAI-ARIA menu keyboard pattern](https://www.w3.org/WAI/ARIA/apg/patterns/menubar/)

Main › Panels and the top-right Panels button open the same menu: the checkboxes, which stay open for multiple changes, then each panel's group. Panels use registration defaults for ordering, with a divider when both default groups have available rows. The top-right bar gives those panels shortcuts in the same order. The bar itself is the **Quick actions** row: its own menu disables that row, so only Panels in the Main menu (or the bar's own hold menu) can hide it. The tool icon opens its detailed options, and Palette actions keeps the color panel visible when there is room. The Screen button right of the Main menu opens the same menu as View → Screen: [Zen mode](zen-mode.md) and full screen. Zen mode (F, or a four-finger tap) hides the workspace controls and leaves the Main menu and Screen buttons. The hidden groups return over the artwork when the pointer rests on their edge, or when a touch handle at that edge is tapped or dragged inward, and stay while the pointer is within reach of them. Leaving restores the previous panel choices. Host Save, Close and selectors stay reachable. Report a problem opens Pixiful's GitHub issue form.

## Icons

Lucide icons (ISC), 24-unit grid, 1.75 px stroke, round caps. Generated into `src/ui/icons.ts` by `scripts/vendor-icons.mjs`.

## Motion

Panels, popovers and dialogs fade and scale from 0.98 in 200 ms with `cubic-bezier(0.2, 0, 0, 1)`. Switches slide over the same duration. There is no motion on tool switches, painting or zoom. While a stroke is in progress the floating chrome fades to 50 %. In zen mode, hidden groups fade in over 180 ms and out over 240 ms, and the controls that stay rest at 35 % after 2.5 s without pointer movement. Reduced motion sets every duration to 0.

## Layout rules (container queries, not viewport)

- < 1000 px: tool capsule hints hide.
- < 640 px: tools become a bottom dock with the tool capsule above it and panels become full-width sheets. Zoom starts at the bottom right and fits around the visible controls. It drops the coordinates, Fit, and then the step buttons as room runs out. The readout opens the full Zoom menu.
- ≤ 440 px: File becomes the same hamburger button used in zen mode.

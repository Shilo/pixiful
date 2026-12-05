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

## Colour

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
| `--pixiful-canvas-check-a/b` | `#53535a`/`#49494f` | `#fff`/`#f0f0f4` | Artwork transparency in Match theme |
| `--pixiful-preview-check-a/b` | `#e4e4e9`/`#dbdbe1` | `#fff`/`#f0f0f4` | Transparency in layer, frame and export previews |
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

- **Bars:** Document (title, unsaved dot, chevron) · Undo/Redo; the named tool capsule; Layers · Animate · Export… · (Save).
- **Tool rail:** circular tool buttons; the selected tool is filled with the accent; a colour well sits at the end.
- **Segmented control:** iOS style, with the selected segment raised on a surface.
- **Switch:** iOS style, green when on.
- **Stepper:** for integer values (− 4 px +).
- **Colour popover:** Primary/Secondary targets, swap, pin, the palette grid with add and actions, then spectrum, hue, alpha and hex.
- **Layers panel:** rows with a thumbnail, name and opacity/state, plus visibility and lock; the active row is filled with the accent.
- **Timeline:** live preview, transport, onion skin, frame tiles (the current one ringed in the accent), add/delete and duration.
- **Menus:** 30 px rows (44 px coarse) with an accent-filled hover/focus row and right-aligned shortcuts.
- **Dialogs:** sheet-like, with pill actions; the primary action is filled.

## Icons

59 Lucide icons (ISC), 24-unit grid, 1.75 px stroke, round caps, drawn at 20–21 px. Generated into `src/ui/icons.ts` by `scripts/vendor-icons.mjs`. SF Symbols are not used: they are licensed for Apple platforms only.

## Motion

Panels, popovers and dialogs fade and scale from 0.98 in 200 ms with `cubic-bezier(0.2, 0, 0, 1)`. Switches slide over the same duration. There is no motion on tool switches, painting or zoom. While a stroke is in progress the floating chrome fades to 50 %. Reduced motion sets every duration to 0.

## Layout rules (container queries, not viewport)

- ≥ 1000 px wide: labelled Layers and Animate buttons; hints show in the tool capsule.
- < 1000 px: those labels collapse to icons and hints hide.
- < 640 px: tools become a bottom dock with the tool capsule above it; panels become full-width sheets; zoom moves to the top right.
- < 440 px: the document title collapses to its menu chevron.

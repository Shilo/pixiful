# Workspace layout

> **Superseded for visuals by iteration 2** — see [ADR-0008](../architecture/adr/0008-studio-redesign.md) and [iteration2-debate.md](iteration2-debate.md). The layout analysis below (canvas share, progressive disclosure) still holds; the docked bars of concept A became floating groups.

Status: decided 2026-11-22 (ADR-0004). Inputs: `docs/research/ux-research.md` (live editor sessions), `docs/research/competitive-analysis.md`, the Impeccable direction contract in `.impeccable/surfaces/src-ui-workspace-ts.md`.

## Constraints that shape every option

- The same layout must work full-window (standalone, 1280–2560px wide) **and** inside a host's box (embedded, as small as ~480×400).
- Experienced users expect Aseprite-style shortcuts; first-timers need visible tools.
- The canvas is the product. Measured canvas share in the editors we used ranges from roughly half to three quarters of the viewport (see ux-research.md); the target is ≥ 80% at 1440×900.

## Four concepts

### A. Canvas-first with contextual bars (draft notation)

```
┌ doc name · undo redo │ tool options (contextual) │ zoom · export ┐  40px
│▌│                                                          │      │
│▌│                     canvas on loom bed                   │ lay- │
│▌│                                                          │ ers  │  220px drawer,
│▌│                                                          │      │  collapsible
├▌┴── colour key: fg/bg · palette chips ───────────────────────┴──────┤  36px
└──────── frames strip (only when >1 frame or opened) ────────────────┘
```

- 44px tool rail (7 tools), top bar whose centre is the selected tool's options, bottom colour key, right layers drawer.
- **Canvas share:** ~83% at 1440×900 with the drawer open, ~95% with it closed.
- **Discoverability:** all 7 tools visible with tooltips + shortcut hints; options appear exactly where the eye already is (top centre).
- **Risk:** four edges carry chrome; must keep each one thin and quiet.

### B. Floating palette islands (immersive)

- Full-bleed canvas; tools, colours and layers as small floating islands the user can drag; everything auto-hides while drawing.
- **Canvas share:** 100% nominal, but islands cover artwork, which in pixel art is often exactly where you are working (small canvases are centred).
- **Discoverability:** poor for first-timers once islands hide; dragging panels is configuration the brief warns against. Rejected: it hides the essentials and overlays the work.

### C. Single right inspector (document-app style)

- Top toolbar holds tools; one right column (280px) stacks colour, palette, layers, frames in collapsible sections.
- **Canvas share:** ~76%.
- **Discoverability:** good, but the column is a wall of panels at first open (the "dashboard" look we must avoid), and tools at the top are farther from the canvas for left-hand-on-keyboard users. In an embedded 480px box the column consumes 58% of width. Rejected for the default; its "everything in one column" idea survives as the compact embedded fallback for layers.

### D. Command-first minimal (palette + keyboard)

- Only canvas and a slim status line; tools via a command palette (⌘K) and shortcuts.
- **Canvas share:** ~97%.
- **Discoverability:** excellent for experts, opaque for the beginners the brief prioritises. Its useful part — a searchable command list — is kept as the `?` shortcut sheet rather than the primary model.

## Comparison

| | A canvas-first | B islands | C inspector | D command |
|---|---|---|---|---|
| Canvas share @1440×900 | 83% (95% drawer closed) | 100% (occluded) | 76% | 97% |
| Visible controls at start | ~22 | ~15 | ~35 | ~4 |
| Beginner: find pencil/colour | immediate | immediate until hidden | immediate | needs instruction |
| Embedded at 480×400 | works (drawer auto-collapses) | islands collide | column too wide | works |
| Long sessions | calm, stable | panels drift | heavy | calm |
| Fits direction contract | yes (draft notation framing) | no | partial | no |

## Decision

**Concept A.** It is the only option that keeps every essential visible for a newcomer while giving the canvas more than four fifths of the screen, and it degrades cleanly into a host's box. Progressive disclosure rules:

1. **Always visible:** 7 tools, primary/secondary colour, palette chips, undo/redo, zoom readout, export.
2. **Appears with context:** tool options (top centre) for the selected tool; selection actions (crop, flip, rotate, delete) only while a selection exists; floating-block hint ("Enter to place · Esc to cancel") only while moving.
3. **One click away:** layers drawer (open by default ≥ 1100px wide, collapsed below), frames strip (auto-shows when a document has more than one frame; otherwise one "Animate" affordance in the bottom bar), canvas size, palette import/export, project save/open (document menu).
4. **Keyboard only, listed in the `?` sheet:** temporary tools (Space hand, Alt eyedropper), nudge with arrows, frame stepping, onion-skin toggle, focus mode (Tab hides all chrome).
5. **Never by default:** blend modes, tolerance sliders, symmetry, tilemap modes, filters.

Signature move: the draft rulers — thin threading/treadling strips at the canvas top and left edge marking the hovered column and row in weld yellow with coordinates.

## Responsive behaviour

- ≥ 1100px: drawer open, full top bar.
- 700–1099px: drawer collapsed to a toggle; tool options collapse to the essential control plus an overflow.
- < 700px (embedded small / phones): tool rail stays; top bar keeps undo/redo/export; colour key scrolls horizontally; frames strip overlays the bottom when open.

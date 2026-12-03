# Design principles

These come from PRODUCT.md, the live research (ux-research.md), the Apple design research (apple-design-research.md) and the Impeccable direction contract. Each one names the decision it settles. Iteration 2 ("Studio", ADR-0008) replaced the iteration-1 visual world; the principles below are written for it.

1. **The artwork is the interface.** The canvas opens fitted (not a 32 px postage stamp, as in 3 of 7 editors tested) on a full-bleed neutral matte so colours read true. Controls float above it in a few quiet groups and fade back while a stroke is in progress.
2. **Essentials visible, the rest discoverable.** Seven tools, the colour well, undo/redo, zoom and Export are always on screen. The active tool's name and options appear at the top centre; selection actions only when something is selected; Layers and Animate are named toggles, and each opens itself the first time a second layer or frame appears. Everything else lives one click away in a menu, or in the `?` shortcut sheet.
3. **One accent, one meaning.** System blue marks what is selected or focused and the single primary action; green only means "on"; red only means danger.
4. **Instant and exact.** Integer device-pixel zoom; no blur; strokes rasterised between samples so fast movement never gaps; the brush footprint is previewed on the canvas before you click; undo is one keystroke and never surprises.
5. **Familiar hands, fewer surprises.** Aseprite-style single-key tools (B, E, G, I, U, M, V), right-click for the second colour, Alt for a temporary eyedropper, Space to pan, wheel to zoom at the cursor. No confirmation dialogs except before discarding unsaved work.
6. **Explain refusals.** Drawing on a locked or hidden layer shows why and how to fix it. Errors say what happened and what to do next; saving failures keep the work dirty.
7. **A guest in someone else's app.** Shadow DOM, `--pixiful-` tokens for theming, container queries (adapts to its box, not the window), no globals, no network, host-owned data.
8. **Motion explains, never decorates.** Panels and popovers fade and scale in 200 ms; nothing animates while painting or zooming; reduced motion turns it all off.

# Design principles

These come from PRODUCT.md, the live research (ux-research.md) and the Impeccable direction contract. Each one names the decision it settles.

1. **The artwork is the interface.** The canvas opens fitted (not a 32 px postage stamp, as in 3 of 7 editors tested) on a neutral grey "loom bed" so colours read true. Chrome is thin, flat, and recedes slightly while a stroke is in progress.
2. **Essentials visible, the rest discoverable.** Seven tools, two colours, a palette, undo/redo, zoom and export are always on screen. Tool options appear where the eye already is (top centre) only for the selected tool; selection actions only when something is selected; layers when a second layer exists; frames when a second frame exists. Everything else lives one click away in a menu, or in the `?` shortcut sheet.
3. **One colour, one meaning.** Weld yellow marks *where you are now* — active tool or mode, current frame, the hovered ruler cell, the selected palette chip — and nothing else. Madder red marks destructive actions and errors only.
4. **Instant and exact.** Integer device-pixel zoom; no blur; strokes rasterised between samples so fast movement never gaps; the brush footprint is previewed on the canvas before you click; undo is one keystroke and never surprises.
5. **Familiar hands, fewer surprises.** Aseprite-style single-key tools (B, E, G, I, U, M, V), right-click for the second colour, Alt for a temporary eyedropper, Space to pan, wheel to zoom at the cursor. No confirmation dialogs except before discarding unsaved work.
6. **Explain refusals.** Drawing on a locked or hidden layer shows why and how to fix it. Errors say what happened and what to do next; saving failures keep the work dirty.
7. **A guest in someone else's app.** Shadow DOM, `--pe-` tokens for theming, container queries (adapts to its box, not the window), no globals, no network, host-owned data.
8. **Motion is stepped, never eased.** Popovers hinge open in two 55 ms steps; selection "ants" advance in steps; reduced motion turns all of it off.

# Iteration 5 — goals (final iteration)

Product: a canvas-first, Apple-studio-style pixel-art editor ("Studio" design, owner-approved), shipped both as a standalone app and as an embeddable `<pixel-editor>` web component. The owner's bar is that it be **as intuitive, minimalistic, modern, immersive and polished as possible**. Minimal means fewer controls and the canvas in focus, while the controls themselves are extremely pretty and professional. It must work visually and functionally on **every resolution, aspect ratio, orientation and device**.

This is the **last iteration** (the owner capped the loop at five). Iteration 4 shipped 44 MUST fixes (`docs/iterations/iteration-4/decisions.md`). This team starts fresh, verifies that work in real browsers, and must not assume it is right. Prefer fixes that are safe to ship now; anything large is recorded as future work with a clear rationale. Say plainly if you find nothing practical left in an area.

Strive for:

1. **Craft at the 1 px level.** Optical alignment, consistent radii and spacing rhythm, icon weight and size parity, every state (hover, pressed, focus, disabled, selected, mixed), menus, popovers, dialogs and sheets. The bar is Pixelmator Pro, Procreate and Apple's Human Interface Guidelines (2025–2026, including Liquid Glass-era conventions where they fit the matte Studio look).
2. **The first five minutes.** A first-time user draws, changes colour, erases, undoes, adds a layer, adds a frame, plays it and exports, all without instructions. Every label, tooltip, empty state and error is clear.
3. **Every device, proven.** Phones (including 320 px wide), foldables, tablets, laptops, 4K, ultrawide, portrait monitors and small embed boxes, at 1×, 2× and 3× density, in both orientations, with mouse, trackpad, touch, pen and keyboard. Nothing clips, overlaps or becomes unreachable. Targets are at least 44 px on touch. Pinch, two-finger pan and palm-safe pen behaviour all work.
4. **Correct and fast.** Correct pixels in every tool, including mirror and pixel-perfect. Reliable undo, no lost work, smooth on large documents (1024² × 8 layers, 64 frames). No jank during playback or zoom.
5. **Effortless integration.** The embed API, events, sizing, theming and examples feel natural, and the docs match the code.
6. **Accessibility.** WCAG 2.2 AA, keyboard-only use, screen readers, reduced motion and transparency, increased contrast and forced colours.
7. **Simplicity.** Propose removals as eagerly as additions.

Carried over from iteration 4 (the deferred list in `docs/iterations/iteration-4/decisions.md`):
- a single Symmetry control; custom tooltips (with touch long-press); two- and three-finger tap for undo and redo;
- radius-scale cleanup; dock width parity; the toolbar arrow-key model; forced-colours button borders;
- the pen eraser end; Safari gesture events; per-corner fit on wide-but-short hosts;
- a 4K density option; the document name in the window title; New dialog alignment.

Rules for every team member: run `/impeccable` (the command that fits your role), research online with current sources, challenge every existing decision, and do not modify `src/`. Write findings as a ranked list, each marked **MUST** or **NICE**, with the evidence and an exact proposed fix.

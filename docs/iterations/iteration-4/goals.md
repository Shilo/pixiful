# Iteration 4 — goals

Product: a canvas-first, Apple-studio-style pixel-art editor ("Studio" design, owner-approved), shipped both as a standalone app and as an embeddable `<pixel-editor>` web component. The owner's bar is that it be **as intuitive, minimalistic, modern, immersive and polished as possible**. Minimal means fewer controls and the canvas in focus, while the controls themselves are extremely pretty and professional. It must work visually and functionally on **every resolution, aspect ratio, orientation and device**.

Iteration 3 shipped 50 MUST fixes (see `docs/iterations/iteration-3/decisions.md`). This team starts fresh and must not assume that work is right.

Strive for:

1. **Craft at the 1 px level.** Optical alignment, consistent radii and spacing rhythm, icon weight and size parity, every state (hover, pressed, focus, disabled, selected, mixed), menus, popovers, dialogs and sheets. The bar is Pixelmator Pro, Procreate and Apple's Human Interface Guidelines (2025–2026, including Liquid Glass-era conventions where they fit the matte Studio look).
2. **The first five minutes.** A first-time user draws, changes colour, erases, undoes, adds a layer, adds a frame, plays it and exports, all without instructions. Every label, tooltip, empty state and error is clear.
3. **Every device, proven.** Phones (including 320 px wide), foldables, tablets, laptops, 4K, ultrawide, portrait monitors and small embed boxes, at 1×, 2× and 3× density, in both orientations, with mouse, trackpad, touch, pen and keyboard. Nothing clips, overlaps or becomes unreachable. Targets are at least 44 px on touch. Pinch, two-finger pan and palm-safe pen behaviour all work.
4. **Correct and fast.** Correct pixels in every tool, including mirror and pixel-perfect. Reliable undo, no lost work, smooth on large documents (1024² × 8 layers, 64 frames). No jank during playback or zoom.
5. **Effortless integration.** The embed API, events, sizing, theming and examples feel natural, and the docs match the code.
6. **Accessibility.** WCAG 2.2 AA, keyboard-only use, screen readers, reduced motion and transparency, increased contrast and forced colours.
7. **Simplicity.** Propose removals as eagerly as additions.

Carried over from iteration 3 (deferred NICE items in `docs/iterations/iteration-3/decisions.md`):
- larger touch type; a calmer chrome fade; radius-scale cleanup;
- a reserved slot for the unsaved dot; Export dialog alignment;
- the colour well's active state; whether the zoom bar belongs on phones; the Fit glyph;
- examples that run straight from local routes; clipboard and GIF-import wording.

Known issue: the WebKit foldable rotation check (673×841) occasionally fails under full parallel load and passes in isolation. Find the root cause.

Rules for every team member: run `/impeccable` (the command that fits your role), research online with current sources, challenge every existing decision, and do not modify `src/`. Write findings as a ranked list, each marked **MUST** or **NICE**, with the evidence and an exact proposed fix.

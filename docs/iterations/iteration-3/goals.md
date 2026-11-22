# Iteration 3 — goals

Product: a canvas-first, Apple-studio-style pixel-art editor ("Studio" design, owner-approved), shipped both as a standalone app and as an embeddable `<pixel-editor>` web component. The owner's bar is that it be **as intuitive, minimalistic, modern, immersive and polished as possible**. Minimal means fewer controls and the canvas in focus, while the controls themselves are extremely pretty and professional. It must work visually and functionally on **every resolution, aspect ratio, orientation and device**.

Strive for:

1. **Apple-grade polish.** Optical alignment, spacing rhythm, icon weights, states (hover, pressed, focus, disabled, selected), motion, menus, dialogs, the first-run moment and empty states. Compare against Pixelmator Pro (Mac and iPad), Procreate, Freeform and Apple's Human Interface Guidelines.
2. **Intuitiveness and discoverability.** A first-time user draws, changes colour, adds a layer, animates and exports without instructions. Experts get fast shortcuts and gestures.
3. **Every device.** Phones, tablets, laptops, desktops, ultrawides and portrait monitors, at 1×, 2× and 3× density, in both orientations, inside small embed boxes, with mouse, trackpad, touch, pen and keyboard. Nothing clips, overlaps, hides or becomes unreachable. Touch targets are at least 44 px.
4. **Functional excellence.** Correct pixels, reliable undo, no lost work, fast on large documents, and the essential pixel-art features with nothing gratuitous. Identify what working pixel artists actually miss.
5. **Effortless integration.** The embed API, events, sizing and theming feel natural to developers.
6. **Accessibility.** WCAG 2.2 AA, keyboard-only use, screen readers, reduced motion, reduced transparency and increased contrast.

Carried over from iteration 2 (the NICE items in `docs/design/iteration2-codex-review.md`):
- an optical grid for menus and correct keyboard entry and exit;
- aligned export-dialog fields;
- a first-mark hint and a calmer checkerboard and grid;
- visible Shapes variants and tactile selected states.

Rules for every team member: run `/impeccable` (the command that fits your role), research online with current sources, challenge every existing decision, and do not modify `src/`. Write findings as a ranked list, each marked **MUST** or **NICE**, with the evidence and an exact proposed fix.

# Accessibility

Target: WCAG 2.2 AA for the editor chrome. The artwork itself is a visual medium; the editor makes it reachable and operable without a pointer, but does not describe pixel content.

## What is in place

- **Automated checks.** axe (WCAG 2.0/2.1 A and AA) runs on the workspace in dark and light themes, and with dialogs and menus open (`test/e2e/a11y.spec.ts`). It must report zero violations.
- **Keyboard.** Every command has a keyboard path. Toolbars use a roving tabindex (one Tab stop, arrow keys inside). On a focused canvas the arrow keys move a crosshair (Shift moves 8 pixels), and Enter applies the tool, places a shape endpoint, or anchors and finishes a selection. Dialogs trap focus and return it to their opener.
- **Names and roles.** The canvas is `role="application"` with `aria-roledescription="drawing canvas"`, and its label carries the document size. Icon buttons have accessible names that include their shortcut. Toggles use `aria-pressed` and segmented controls use `radiogroup`.
- **Announcements.** A polite live region reports tool changes, undo and redo (with what was undone), zoom changes from the keyboard, layer and frame additions and deletions, transparency lock, playback state, selection sizes and errors. A repeated message is re-announced.
- **Touch targets.** Controls are at least 44 px on coarse pointers, including dialog buttons, swatches, and the hit areas of the hue and alpha tracks.
- **Contrast and themes.** Text meets 4.5:1 in both themes; `label-3` is reserved for disabled states and decoration. A forced-colours mode keeps primary actions, focus rings and input borders visible.
- **Tooltips and descriptions.** Controls carry no native `title`. A tooltip (name, shortcut, one plain line) shows on hover and on keyboard focus; the same shortcut and line are the control's accessible description (`aria-description`), so assistive technology gets what the tooltip shows.
- **Focus never falls out of the editor.** When Undo or Redo disables itself while focused, focus moves to the other history button or the canvas, so shortcuts keep working (iteration 6).
- **Motion.** Transitions and the press, pop and settle animations respect `prefers-reduced-motion`. Nothing is hidden until an animation runs.

## Limits

- No session with a real screen reader (NVDA, JAWS, VoiceOver, TalkBack) was run. Output was verified at the accessibility-tree and live-region level only.
- Pixel content is not described to assistive technology; the selection size and canvas size are.
- See [known issues](../project/known-issues.md) for the full list.

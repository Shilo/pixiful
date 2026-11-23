# Iteration 5: triage and decisions (final iteration)

**Inputs:**

| Report | MUST | NICE |
|---|---|---|
| [design.md](design.md) | 8 | 7 |
| [engineering.md](engineering.md) | 10 | 2 |
| [qa.md](qa.md) | 2 | 7 |
| [research.md](research.md) | 13 | 20 |

Overlapping findings are merged. **Adopted** means built in this iteration, with a regression test where it can be automated (`test/e2e/iteration5.spec.ts`, `test/unit/iteration4.test.ts`, and the device matrix). The owner capped the loop at five iterations, so everything not adopted here is recorded in [known issues and future work](../../project/known-issues.md).

## A. Data safety and correctness

| # | Decision | Source |
|---|---|---|
| A1 | **Adopted.** Project snapshots for save and recovery contain committed pixels only; a floating paste preview is never written. | eng 1 |
| A2 | **Adopted.** A recovery record keeps its identity and sequence through a reload, so saving the recovered document clears it. Each save captures its own session and sequence when it starts, so replacing the document mid-save can neither orphan nor misattribute it. | eng 2, 5 |
| A3 | **Adopted.** Export Download moves focus to Cancel before disabling itself, so Escape still reaches the dialog and aborts; the signal is checked again before the file is written. | eng 3 |
| A4 | **Adopted.** `getState()` is `null` and every setter throws `InvalidStateError` until the initial load settles, not merely until the shadow DOM exists. | eng 4 |
| A5 | **Adopted.** Pointers are typed: pinch starts only from two touches, a mouse plus a finger never zooms, and a pen's eraser end erases for that stroke only. | eng 8 |
| A6 | **Adopted.** The pen hover preview clears when any pointer leaves the canvas, not only a mouse. | research 13 |
| A7 | **Adopted.** "New frame" (the `+` and Alt+N) adds a blank frame; "Duplicate frame" (timeline button, Frame actions, Shift+Alt+N) copies the current one. | research 6 |
| A8 | **Deferred.** Smooth playback of 1024² × 8 layers × 64 frames in every engine. The playback cache helps but does not remove skipped frames under load; a real fix needs pre-compositing in a worker. | eng 7 |
| A9 | **Rejected.** Remove the synchronous GIF fallback. Under a strict CSP without `worker-src blob:` it is the only path that still encodes, and it is cancellable. | eng 11 |

## B. Embed API

| # | Decision | Source |
|---|---|---|
| B1 | **Adopted.** Strict CSP: the stylesheet is a constructable sheet adopted into the shadow root, and element styles go through the CSSOM. The editor now runs with `style-src 'self'` and no violations; an e2e test loads it under that policy in all three engines. | research 11 |
| B2 | **Adopted.** `chrome="minimal"` keeps the tool options (it hides only the document, layers and export bars), and changing the `name` attribute repaints the title and its accessible name. | research 12 |
| B3 | **Deferred.** Setters for mirror, pixel-perfect, fill mode and shape (`setSettings`). `getState()` reports them; writing them waits for a deliberate API design. | research 12, NICE 13 |
| B4 | **Adopted.** Docs drift: `getState()` shape, sprite-sheet default, 1–64× export, `.gpl` load-only, CSP guidance. | research NICE 20 |

## C. Layout on every device

| # | Decision | Source |
|---|---|---|
| C1 | **Adopted.** Hosts 420 px tall or less: the compact Layers sheet measures the room above the dock and options, and covers them only when there is no room; the panel never spills rows over controls. | QA 1 |
| C2 | **Adopted.** The narrowest hosts (a 280×280 embed): a dock that would wrap shows only the current tool, and pressing it opens all tools in a popover; Layers hides at the tiniest size (it stays in the Document menu). | QA 2, design 1 |
| C3 | **Adopted.** Menus open beside the tool rail on wide hosts instead of covering it. | research 10 |
| C4 | **Adopted.** The first-run cue shows at every size: with little room under the artboard it sits on its lower edge on a plate, and on touch it says "Open… adds an image" instead of "drop". | research 2 |
| C5 | **Adopted.** The phone colour sheet is capped at 60% of the host, so the artwork stays visible, and keeps the Primary/Secondary label; Done is always on screen at 320 and returns focus to the well. | research 3, eng 10 |
| C6 | **Adopted.** Phones show the unsaved state as a badge on the document glyph. | research 9 |
| C7 | **Adopted.** Layer opacity is reachable at every size through Layer actions › Opacity…. | research 4 |
| C8 | **Adopted in part.** The Options popover is labelled (mirror rows read "Mirror left and right", "Mirror top and bottom"). Restructuring the 393 px phone bar to `Pencil · size · Options` is **deferred**: it changes the compact layout everywhere and could not be re-verified across the device matrix within the cap. | research 1 |
| C9 | **No change.** Shortcuts sheet at 1366×768: measured; the dialog scrolls and the File section is reachable below the fold. Nothing is clipped. | research 5 |
| C10 | **Deferred.** Ultrawide and 4K chrome placement, and a UI-scale option. | QA 9, research NICE 17 |

## D. Visual system and copy

| # | Decision | Source |
|---|---|---|
| D1 | **Adopted.** Undo no longer shifts when the document becomes dirty (the dot keeps its slot). | design 2 |
| D2 | **Adopted.** The `auto` theme defines the light grid value. | design 3 |
| D3 | **Adopted.** Onion skin is advertised as O, which is the key that works. | design 4 |
| D4 | **Adopted.** Body text never uses `label-3` (contrast). | design 5 |
| D5 | **Adopted.** Menus: no doubled or edge separators, an aligned text column, dimmed disabled icons; "Fit to window" everywhere. | design 6, 7 |
| D6 | **Adopted.** Shortcuts sheet: inset fixed, Touch only on touch devices, title matches its menu item, Redo is ⌘⇧Z. | design 8 |
| D7 | **Adopted.** Copy: New-sprite presets read "16 × 16" (four presets, the matching one selected); "Secondary colour"; Fill mode "All matching"; Select mode "By colour"; the selection trash is "Delete pixels"; the Eyedropper hint does not mention right-click on touch. | research 8, NICE 15 |
| D8 | **Adopted.** Export: presets above the browser limit are disabled; Custom goes up to 64×; while the typed value is out of range, Download and Copy are disabled and the size says "up to N× for this image". The export never uses a scale the field does not show. | eng 9, research 7 |
| D9 | **Adopted.** The Options pill matches the bar height and shows its open state. | design 14 |
| D10 | **Deferred.** The "Filled" glyph, radius cleanup, the opacity knob inset on touch, the rail gap under the options on wide-but-short embeds, the colour well overlap, custom tooltips, and the DESIGN.md token refresh. All are cosmetic and low-risk to leave. | design 9–13, 15, research NICE 1, 3 |

## E. Accessibility

| # | Decision | Source |
|---|---|---|
| E1 | **Adopted.** The first Enter on a focused canvas shows the crosshair at the centre. | QA 3 |
| E2 | **Adopted.** Zoom keys, layer and frame changes, tool changes, undo/redo labels and playback are announced; a repeated message is re-announced. | QA 4, 5 |
| E3 | **Adopted.** The axe leftovers: the rail is `div role=toolbar`, and the standalone app wraps the element in a `main` landmark. | QA 6 |
| E4 | **Adopted.** Forced colours: Export keeps its Highlight fill and inputs have borders. | QA 7 |
| E5 | **Not testable here.** Trackpad pinch on real hardware, real screen readers. | QA 8 |

## F. Product scope (research NICE 4–12, 14, 16, 18)

**Deferred** as future work, not defects: selection add/subtract, image and selection scaling, palette lock and recent colours, dither and outline tools, frame tags and sheet JSON, sprite-sheet import and tiled preview, touch paths for grid and rulers, undo-row labels, the document title in the browser tab, explaining pixel-perfect, one name for the animation panel. Lospec network import stays **rejected**: the editor makes no network requests.

## Stop

This is the last iteration (owner cap: five). The remaining items are listed in [known issues and future work](../../project/known-issues.md).

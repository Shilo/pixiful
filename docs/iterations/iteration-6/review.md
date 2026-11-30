# Iteration 6: fresh-context review and what was done about it

A fresh subagent (Claude Opus 5.5) with no earlier context reviewed the finished work against the owner's intent. It compared the before and after screenshots, read the decision log and the code changes since `a06d95d`, and exercised the running app with scripts (keyboard only, mouse, touch through the Chromium DevTools protocol, 280 × 280 and 390 × 844, light and dark).

**Its verdict:** the result meets the intent better than the starting point. The light paper fixes the invisible ink, swatches are on screen, the bar shows fewer controls, and labels and tooltips use plain words. It found five problems to fix before reporting and eight smaller ones. All five and seven of the eight were fixed; each is listed here with the maintainer's decision.

## Must fix

| # | Finding | Decision |
|---|---|---|
| R1 | **Cancelling a stroke with a second finger also undid the stroke before it.** The new two-finger tap fired whenever two fingers lifted within 400 ms, even when the first finger had been drawing. | **Fixed.** A tap counts only when the fingers land together (within 180 ms, the first finger not yet moved). A second finger that joins a stroke under way cancels that stroke and nothing else. Test: "a second finger during a stroke cancels that stroke and nothing else". |
| R2 | **More options did not take keyboard focus, and Tab left it.** Its first control ("Smaller") is disabled at 1 px, so focusing it failed; the next Tab went to Layers. | **Fixed.** A popover focuses its first control that can take focus, and Tab stays inside it until it closes (a pinned colour popover lets focus leave). Test: "More options takes keyboard focus and keeps Tab inside until it closes". |
| R3 | **The options popover was about 110 px wider than its content.** | **Fixed** (`width: 280px; max-width: 100%`). The same test checks the width. |
| R4 | **"Copy image" was ambiguous with several frames**: it copies the current frame whatever format is chosen. | **Fixed.** With more than one frame the button reads "Copy this frame". |
| R5 | **The docs said "an option that is switched on appears in the bar", but Clean lines never does.** | **Docs corrected.** The rule is about mirrors: a mirror that is on shows in the bar, because it changes every stroke. Clean lines is on by default and stays in the popover. |

## Should consider

| # | Finding | Decision |
|---|---|---|
| R6 | Segments with words had a different accessible name from their visible text (WCAG 2.5.3, label in name). | **Fixed.** A segment with words is named by its words; the longer line is its tooltip and description. Test: "segments are named by the words they show". |
| R7 | Several "after" screenshots were out of date (the 280 px cue, the shape tool). | **Fixed.** The set was regenerated after the last code change. The stale shape-tool shot also exposed R14 below. |
| R8 | The brush outline followed the pointer across the matte, off the paper. | **Fixed.** There is no preview when the whole brush is off the paper. |
| R9 | At 280 × 280 the Document menu is taller than the host and nothing showed that it scrolls. | **Fixed.** A scrolling popover shows a soft shadow at the edge it continues past. |
| R10 | The onion ghost was a strong mid-grey that a newcomer might take for real pixels. | **Fixed.** The ghosts are fainter (24% and 12%, from 32% and 18%). |
| R11 | Export stays filled blue after undoing back to an empty canvas. | **Left.** Checking for emptiness on every history step means scanning every cel; the cost is not worth a button colour. |
| R12 | The swatch hover transition ran under reduced motion. | **Fixed.** |
| R13 | The `--pe-mark` theming token was removed silently. | **Recorded** in `docs/design/design-system.md` and in the report. Setting it has no effect. |

## Found while acting on the review

| # | Finding | Decision |
|---|---|---|
| R14 | **A key typed straight after Escape closed a dialog was lost.** The editor became usable again only when the dialog's `close` event arrived, one task later; until then the key went to the closed dialog. (It is why the shape-tool screenshot showed the Pencil.) | **Fixed.** The dialog settles at once when it closes. Test: "a key typed straight after a dialog closes reaches the editor". |
| R15 | A dialog opened from the keyboard returned focus to the last control that had been clicked, however long ago. | **Fixed.** Any key press forgets the last click; the dialog then returns focus to where the keyboard was. Same test. |

## Capabilities

The reviewer listed every capability whose access path changed and concluded that **no capability was removed**. Two pieces of information that had dropped out were restored: the eyedropper's "right-click picks the second colour" hint, and the layer count in the Layers tooltip.

| Capability | Where it is now |
|---|---|
| Undo, Redo | Top-left bar after the first edit (then they stay); Ctrl/⌘+Z as before; Document menu when the buttons are hidden; two- and three-finger tap on touch |
| Fit to window | Zoom control while the view is not fitted; View menu (press the zoom readout); key 0; Document menu when the zoom control is hidden |
| Canvas size readout | Document menu, on the "Canvas size…" row |
| Pointer position | Zoom control while rulers are on (View menu) |
| Mirror left–right, top–bottom | More options; shown in the bar while on; Shift+S |
| Pixel-perfect | More options, as "Clean lines" |
| Brush tip (square or round) | More options, for sizes above 2 px |
| Tool options on compact hosts | The Options button at the end of the palette row |
| Colour well | Palette bar; in the rail on short wide hosts |
| Layers, Animate at 280 px | Buttons while they fit; otherwise Document menu (Show layers, Show timeline) |

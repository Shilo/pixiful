# Iteration 6 report: one full review pass

Date: 2026-11-30. Branch: `claude/fable-5-2-review-49d374` (local only; nothing was pushed). Starting commit: `a06d95d`.

The editor now opens on a bright sheet of pixel paper with a row of colours under it, and shows about a fifth fewer buttons before the first stroke, none of them jargon. Twelve engine and input defects were fixed, each with a regression test. The full suite passes in three browser engines.

## 1. What changed for the person using the app

### The first screen

*(Screenshot removed from the repository: Before and after: first run on desktop, dark theme. It remains in the git history.)*

- **The paper is light in both themes.** Before, the dark theme drew on a mid-grey checkerboard and the default ink almost disappeared. Now the paper is the brightest thing on screen and a drawing looks the same in both themes.
- **Colours are on screen.** A palette bar under the paper holds the current colour and twelve basic swatches (more by scrolling; every colour in the popover). Before, the only colour control was a small chip at the bottom of the tool rail.
- **Tool options show one thing.** The bar shows the tool's name and its one main option. Mirror and "Clean lines" (was "Pixel-perfect") are in **More options**, each with a label and one line that explains it. A mirror that is on shows in the bar.
- **Controls arrive when they have something to do.** Undo and Redo appear with the first edit. Export is a plain button until there is something to export, then it turns blue. Fit appears when the view has been zoomed or moved.
- **Buttons before the first stroke on desktop: 23 before, 18 now**, plus the row of colours.

*(Screenshot removed from the repository: Before and after: a drawing on desktop. It remains in the git history.)*

*(Screenshot removed from the repository: Before and after: light theme. It remains in the git history.)*

### Help that explains itself

*(Screenshot removed from the repository: After: More options and a tooltip. It remains in the git history.)*

- **Tooltips** give each control a name, its shortcut and one plain line ("Fill · G · Fill an area with your colour"). Screen readers get the same text.
- **Plain words** throughout: "This area / Everywhere" (fill), "Box / Same colour" (select), "New drawing", "Hide controls", "Shortcuts and gestures", zoom as "20×". The full list is in [decisions.md](decisions.md), section D.

### Phone and small embeds

*(Screenshot removed from the repository: Before and after: phone first run, and the 280 px embed. It remains in the git history.)*

- The palette row sits above the tool dock. Tool options open from one button, with labels (before: unlabelled icons).
- A **two-finger tap undoes** and a **three-finger tap redoes**; the first-run line says so.
- At 280 × 280 the colours stay in reach and the first-run cue is two words that fade.

### Export

*(Screenshot removed from the repository: Before and after: the export dialog. It remains in the git history.)*

- The dialog shows the picture (the animation plays for a GIF).
- The first export of a small drawing starts at a sharp size (a 32 × 32 drawing exports at 256 × 256), because a 1× export looks tiny and blurry elsewhere. The embed API default is unchanged (1×).

### Other changes you will notice

- Onion skin now sits under the current frame, so it never tints what you draw. (This iteration turned it on by default; after the merge the owner chose **off by default**. Press O or the timeline's onion button to see the previous frame faintly. The "after" screenshots with two or more frames predate that change and show the ghost.)
- The browser tab shows the drawing's name, with a dot when there is unsaved work.
- The standalone menu says "Save project" (a file to open again) next to "Export" (the picture).
- Hosts can set mirror, clean lines, fill mode and filled shapes with `setToolOptions()`.

## 2. Core systems

Twelve defects fixed, each with a regression test. Details: [engineering.md](engineering.md) and [review.md](review.md).

| Defect | Effect before the fix |
|---|---|
| Layer thumbnails | Selecting, hiding, locking or renaming a layer blanked every layer thumbnail until the next stroke. |
| Redo during a stroke | The redone step was written into the stroke in progress; pixels and history were corrupted. |
| Rotate or flip near the edge | The part that hung over the canvas edge was cut for good. |
| Save during a stroke | The file held the unfinished stroke while the editor marked an earlier state as saved. |
| Shortcuts after Undo | In Chromium and Firefox, clicking Undo until it disabled left every keyboard shortcut dead until the next click. |
| Alt eyedropper | Releasing Alt in the middle of a drag left the eyedropper stuck. |
| Move or wand on an empty layer | Each click kept memory that the history did not know about, and could raise a memory error. |
| Nudge under a paint tool | The move was silently lost when the tool changed. |
| Eyedropper on an empty pixel | The pencil became transparent and drew nothing. |
| Onion skin | The neighbour frames were drawn over the current frame and changed its colours on screen. |
| Narrow host with `chrome="minimal"` | There was no colour control at all. |
| Key typed straight after a dialog closed | The key was lost. |

Also fixed: a resting two-finger touch nudged the view; `NaN` frame times and non-text layer names in a project file; a shape preview that reached toward the previous shape; a test setup that could pass against another checkout's build.

The bug hunt also ran 3,000 random 40-action sessions against the engine. Undoing everything always returned to the start, and redoing everything always came back.

## 3. Test results

One command, `npm run test:all`, on Windows 11 with Chromium, Firefox and WebKit:

| Layer | Result |
|---|---|
| Typecheck | clean |
| Unit | 130 passed (was 110) |
| Build and size budget | ok; editor chunk 57.5 KiB of 60 KiB |
| End-to-end, three engines, including axe | 240 passed, 24 skipped (single-engine checks) |
| Device matrix, 27 profiles, three engines | 261 passed, 36 skipped, no retries |
| Clean-install integration | 21 passed |

Not verified: real Safari, real iOS or Android devices, a real pen, a real screen reader. Touch was tested with synthetic touches in Chromium. The performance suite was re-run in Chromium only.

## 4. Proposals that need your approval

1. **Push this branch or open a pull request.** Nothing has left this machine.
2. **The unused "previous drawing" recovery record.** The standalone app keeps a copy of the drawing before the current one, but nothing reads it. Either remove it, or offer "Recover the previous drawing" in the Document menu. I recommend offering it.
3. **`--pe-mark` is gone.** The corner marks around the artboard were removed, and with them this theming token. A host that set it sees no error and no effect. If any host depends on the marks, they can come back as an option.

No capability was removed. The fresh-context review checked every capability whose place changed; the table is in [review.md](review.md).

## 5. What I chose to leave, and why

- **The blue accent and the system font.** A warm brand colour and a rounded display font were suggested. The editor is a guest in other people's pages; a neutral accent intrudes least, and hosts can change it.
- **Seven tools in the rail.** Grouping Shapes, Select and Move behind one slot would cost experienced users a click every time.
- **"Export" as the word.** It is short and standard, and a host's Save button sits next to it.
- **A long press for help on touch.** It would compete with drawing gestures; it needs its own design.
- **Memory model, playback of very large animations, linked cels.** These are architecture changes, unchanged from the known-issues list.
- **GIF export speed above 255 colours at very large sizes.** Rare in pixel art; export can be cancelled.

The full list of what remains is in [known issues](../../project/known-issues.md).

# Iteration 6: findings and decisions

One maintainer pass over the whole product (Claude Fable 5.2), on the owner's new intent: **simplicity-first, casual, friendly, self-explanatory; minimal (show few controls, keep every capability) and immersive (the artwork is the experience)**. Earlier iterations are treated as history, not rules.

Inputs:

- My own review of the running app at six sizes, light and dark (`shots/before/`, 54 screens).
- [research.md](research.md): online research by a subagent (first run, immersion, beginner complaints).
- [critique.md](critique.md): an independent design critique by a fresh subagent that saw only the screenshots, the source and the new intent. Score: 26/40.
- The Impeccable detector on `src/ui`: only advisory notes (radii outside the documented scale).
- `docs/project/known-issues.md`, re-judged item by item (section F).

Method note: the Impeccable critique flow asks for two isolated subagents and then for questions to the owner. The design review ran in an isolated subagent. I ran the detector myself after that review returned. I did not ask the questions: the handoff tells me to decide and keep working.

## A. What was wrong (evidence)

| # | Finding | Evidence |
|---|---|---|
| A1 | The default ink (`#14121c`) is almost invisible on the dark theme's canvas (a mid-grey checkerboard). The first stroke looks like a hole. | `shots/before/desktop-dark-2-drawn.png`; critique P0 |
| A2 | About 22 controls show before the first stroke on desktop, 18 on a phone. The tool options show two unlabelled mirror icons and "Pixel-perfect" to someone who has not drawn yet. | `desktop-dark-1-first-run.png`; critique P0 |
| A3 | Colour is hidden. The only colour control is a small two-circle chip at the bottom of the tool rail. Opening it lands a full picker (field, hue, opacity, hex) on a beginner. | `desktop-dark-3-colours.png`; research 4 (Dotpict, Piskel and Paint keep swatches visible) |
| A4 | Nothing feels alive. The only motion is a 200 ms scale on popovers. The first-run cue is one line of small grey text. | critique P1 |
| A5 | Words are tool vocabulary: Pixel-perfect, Connected / All matching, Rectangle (two different tools), New sprite, Focus mode, "2000%". | critique, words table |
| A6 | Export reads like a form and defaults to 1×, so a 32 × 32 drawing exports as a tiny image that looks blurry when a viewer enlarges it. This is the most common beginner complaint in other editors. | research 3 |
| A7 | On a phone, Undo is at the top, out of thumb reach, and there is no gesture for it. | research 2 (Procreate's two-finger tap) |
| A8 | Adding a frame shows a blank canvas with no trace of the previous frame. | critique P2 |
| A9 | The Document menu has 11 rows; several repeat controls that are already on screen (Undo, Redo, Fit, Show layers, Show timeline). | `desktop-dark-4-menu.png` |
| A10 | At 280 × 280 the first-run cue sits on top of the artwork. | `embed280-dark-1-first-run.png` |

## B. Direction: what stays, what changes

**Stays.** The structure of the "Studio" direction is right for immersion and the research supports it (Apple's deference principle: content first, controls float). I keep the full-bleed matte, the floating groups, the neutral chrome, system fonts and Lucide icons. I keep the single blue accent. Reason: the editor is embedded in other people's pages, and a neutral, system-like accent is the least intrusive guest; hosts can still change `--pe-accent`.

**Changes.** The mood moves from "quiet pro studio" to "a sheet of pixel paper and a box of colours":

1. **The paper is light in both themes.** The artboard is a bright sheet with a soft checker and a fine pixel grid. In the dark theme it is the brightest thing on screen, so the canvas is the main event and inks look the same in both themes. (Fixes A1.)
2. **Colours are on screen.** A palette bar shows the current colour and the palette's swatches. Apart from the one blue and the two signal colours (a green switch, red for danger), the palette is the only colour in the chrome, and it is the user's own. The default palette is reordered like a crayon box: basics first, shades after. (Fixes A3.)
3. **Tool options show one thing.** Each tool shows its name and its one main option. Everything else is in a "More options" popover with labelled switches and a one-line explanation each. A mirror that is switched on appears in the bar, because it changes every stroke. Clean lines is on by default and stays in the popover. (Fixes A2.)
4. **The primary action waits.** Export is a plain button on an empty canvas and becomes the filled blue button after the first mark.
5. **Motion with a purpose.** Controls press in, a picked swatch pops, sheets settle with a soft overshoot, the first-run cue breathes. All of it is off under reduced motion. (A4.)
6. **Plain words.** See section D.

**Rejected alternatives.**

- *A warmer, coloured accent and a rounded display font* (critique). No font is shipped, and a brand hue in the chrome competes with the art and with host pages.
- *A cheerful default ink* (critique). Pixel art starts with a dark outline, and on light paper the dark ink is crisp. Colours are now one click away.
- *Pixel "pop" animation on the canvas, a burst on export* (critique). Principle 3 is "instant and exact": the canvas itself never animates.
- *Grouping Shapes, Select and Move behind one rail slot* (research 10). Seven clear icons are one group; hiding three of them costs experienced users a click every time. At the narrowest sizes the rail already collapses to the current tool.
- *Renaming Export to "Save image".* "Export" is short and standard (Apple's own apps use it), and a host's own Save button sits next to it. The dialog is where the words needed work.

## C. Decisions: interface

| # | Decision |
|---|---|
| C1 | **Palette bar** (new floating group). Desktop: bottom centre, between the rail and the zoom control; it holds the colour well and the swatches that fit. Compact hosts: a row above the tool dock with the well, a scrolling swatch strip and the Options button. Short or tiny hosts: it steps back and the well returns to the rail or the top bar, as before. |
| C2 | **Tool options, two levels.** Bar: name, main option, any mirror that is on, and a More button. Popover: every option with a label and a short explanation. Compact hosts show the options bar only while a selection is active (its actions and Done must be visible); otherwise options open from the Options button, or by pressing the active tool again. |
| C3 | **Zoom control**: `− 20× + fit`. The pointer position and canvas size leave the bar (the size is in the View menu; position shows while rulers are on). Zoom reads as a multiplier, the same word the export scale uses. |
| C4 | **Document menu** shows only what is not already on screen: Undo, Redo, Fit, Show layers and Show timeline appear only when their buttons are hidden. Undo and Redo rows name the action. |
| C5 | **Export dialog**: a live preview, a default scale that gives roughly 256 to 512 px, plain labels, "Copy image". |
| C6 | **Touch**: two-finger tap is Undo, three-finger tap is Redo. The first-run cue on touch says so. |
| C7 | **Onion skin is on by default**, so a new frame shows the previous one faintly. It only draws when there are two or more frames. **Amended after the merge (owner decision): off by default everywhere**, as in other pixel editors, so no ghost appears that the user did not ask for. O, the timeline's onion button and the View menu turn it on. Host sessions keep their own choice (`controller.setOnionSkin`), off by default. The rendering decisions (drawn under the frame, 24% and 12% ghosts) stand. |
| C8 | **Custom tooltips** on tools and bar buttons: name, shortcut and one plain line of what it does. Native `title` tooltips are removed from those controls. |
| C9 | **First-run cue**: one line under the paper that breathes once; on tiny hosts it fades after a few seconds instead of sitting on the art. |
| C10 | **The eyedropper ignores empty pixels.** Picking "nothing" used to make the pencil transparent, which looks like a broken pencil. |
| C11 | **Controls arrive when they have something to do.** Undo and Redo join the top-left bar with the first edit and then stay. Fit shows in the zoom control while the view is not the fitted one. |
| C12 | **The colour popover steps aside when it is kept open.** Pinned, it moves into the matte beside the paper (when there is room), so the whole drawing stays in view. |
| C13 | **"Save project"** names the standalone Save row, so it is clear that it saves a file to open again later and that Export makes the picture. |

### Controls on screen before the first stroke (desktop, 1440 × 900)

| | Before | After |
|---|---|---|
| Top-left | Document, Undo, Redo | Document |
| Top-centre | size −, size +, mirror, mirror, Pixel-perfect | size −, size +, More options |
| Top-right | Layers, Animate, Export (filled blue) | Layers, Animate, Export (plain) |
| Left | 7 tools, colour chip | 7 tools |
| Bottom | zoom −, zoom %, zoom +, fit (and a position readout) | colour well and 12 swatches; zoom −, zoom ×, zoom + |
| **Buttons** | **23** | **18, plus one row of colours** |

The number of buttons fell only a little. What changed more is what they are: nothing on the first screen is jargon, nothing is disabled, and the one new group is the colours a beginner looks for first.

## D. Words

| Was | Now |
|---|---|
| Pixel-perfect | Clean lines ("Removes the extra corner pixels as you draw") |
| Mirror left and right / top and bottom (icons only) | Mirror left–right / Mirror top–bottom (labelled switches) |
| Connected / All matching | This area / Everywhere |
| Rectangle / By colour (Select) | Box / Same colour |
| New sprite | New drawing |
| Focus mode | Hide controls |
| 2000% | 20× |
| Draw anywhere · drop an image to open it | Click or drag to draw · drop an image to open it |
| Draw anywhere · Open… adds an image | Draw with one finger · pinch to zoom · two-finger tap undoes |
| (tiny hosts) the full line, on top of the art | Draw here (fades after 4 s) |
| Rectangle / Ellipse (Shapes) | Rectangle / Oval |
| Save (standalone menu) | Save project |
| Merge down | Merge with layer below |
| Primary / Secondary | Main colour / Second colour |
| Copy current frame | Copy this frame (one frame: Copy image) |
| Delete pixels | Erase selection |
| Keyboard shortcuts / Gestures & shortcuts | Shortcuts and gestures (one name) |

## E. Decisions: core systems

Recorded in [engineering.md](engineering.md) as they were found and fixed.

## F. Known issues, re-judged

See the end of [engineering.md](engineering.md) and the updated `docs/project/known-issues.md`.

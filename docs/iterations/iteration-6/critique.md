# Iteration 6: independent design critique of the starting point

By a fresh subagent (Claude Opus 5.5) that saw only the "before" screenshots (`shots/before/`), `PRODUCT.md`, `DESIGN.md`, the UI source and the owner's new intent. It did not see the maintainer's own notes. This is the Impeccable critique's "Assessment A".

## Verdict

The craft is competent but the product could be anything. Without the checkerboard it is a generic macOS-style utility: grey capsules, one system blue, system type, and no warmth or sense of play. At desktop size it reads as a tidy pro cockpit, with "Pixel-perfect" as the most prominent toggle on screen. It is calm, but it is not inviting.

## Nielsen heuristics (0 to 4)

| # | Heuristic | Score | Main reason |
|---|---|---|---|
| 1 | Visibility of status | 3 | Active tool and size are clear; "unsaved" is a 6 px grey dot. |
| 2 | Match with the real world | 2 | Pixel-perfect, Onion skin, Merge down, Anchor, Primary, ms, 2000%. |
| 3 | User control and freedom | 3 | Undo and redo always visible; a new empty frame hides the drawing. |
| 4 | Consistency | 2 | Options at the top on desktop and the bottom on touch; two names for the shortcut sheet; two tools called Rectangle. |
| 5 | Error prevention | 3 | Discard guard and size validation. |
| 6 | Recognition over recall | 2 | Unlabelled mirror icons; at 280 px every tool hides behind the pencil. |
| 7 | Flexibility | 4 | Deep shortcut set. |
| 8 | Aesthetic and minimalist design | 2 | Minimal by subtraction, not by context: about 22 controls before the first stroke. |
| 9 | Error recovery | 3 | Humane messages. |
| 10 | Help | 2 | One faint hint line and a 40-row shortcut wall. |
| | **Total** | **26 / 40** | |

## Cognitive load

- Controls before the first stroke: about 22 on desktop, 18 on a phone, 7 at 280 × 280.
- Decision points with more than four options: the tool rail (7), the colour popover (about 32 targets), the Document menu (11), export scale (5), the timeline (about 11), the shortcut sheet.

## Emotional journey of the first minute

- **First look:** a grey checkerboard in a dark void with crop marks, like an empty Photoshop.
- **First stroke:** works at once, but the default ink on the dark canvas reads as a hole.
- **First colour change:** the two-circle chip is not obviously "colours"; a full picker lands on a beginner.
- **First mistake:** Undo is right there; nothing teaches a touch gesture.
- **First export:** a form with no picture of the art.

## Priority issues

| # | Severity | Issue | What iteration 6 did |
|---|---|---|---|
| 1 | P0 | Default ink nearly invisible on the dark canvas. | Light paper in both themes. |
| 2 | P0 | About 22 controls at once on desktop. | Options show one main control; Export is quiet on an empty canvas; the zoom bar and menu are trimmed. |
| 3 | P1 | Colour control hidden and overloaded. | Palette bar with swatches on screen. |
| 4 | P1 | Nothing feels alive or authored. | Paper and palette as the identity; press, pop and settle motion; tooltips with plain descriptions. |
| 5 | P1 | Export reads like a form. | Preview, sharp default size, plain labels. |
| 6 | P2 | At 280 px the hint overlaps the art and the menu covers the app. | The hint fades after 4 s there; the menu is shorter. |
| 7 | P2 | A new frame wipes the view. | Onion skin on by default, drawn under the current frame. |
| 8 | P3 | Export is the only blue button on an empty canvas. | It turns blue after the first mark. |

## Suggestions that were not adopted

A cheerful default ink, a warm brand accent and rounded display type, pixels that "pop" in, a burst on export, a ghost drawing to trace, and zoom shown as "×20". The reasons are in [decisions.md](decisions.md), section B. Zoom is shown as "20×", to match the export scale.

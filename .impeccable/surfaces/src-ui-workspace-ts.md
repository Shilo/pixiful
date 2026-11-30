---
version: 1
slug: "src-ui-workspace-ts"
primary_target: "src/ui/workspace.ts"
related_targets: []
---

# Surface: editor workspace (standalone + embedded)

Mode: Operate. Audience: pixel artists (many first-timers) and end users of host apps embedding the editor. Job: draw, recolour, layer and lightly animate small sprites; save back to the host or export PNG/GIF. Constraints: same UI full-window and inside a host box down to ~480x400; Shadow DOM; system fonts only.

Iteration 2 (2026-11-22): the owner rejected iteration 1's "weaving draft" world and PINNED a direction in their own words: heavy inspiration from Apple (Mac and iPad pro editors that are powerful, intuitive and very pretty) and mature systems like iOS/Android/Google; minimal = fewer controls and the canvas in focus, with extremely pretty, professional, modern controls. A pinned brief beats the roll, so no new concept-seed was run. Two competing directions (Opus A2 canvas-first floating, Codex docked studio) were debated in docs/design/iteration2-debate.md; the merged "Studio" direction was chosen and the owner confirmed it ("this is what i wanted").

Iteration 6 (2026-11-30): the owner re-opened the look and set a new intent: simplicity-first, casual, friendly, self-explanatory; minimal (few controls at a time, every capability kept) and immersive (the artwork is the experience). The maintainer kept the floating structure and the neutral chrome and changed the mood to "pixel paper and a box of colours". Evidence and reasons: docs/iterations/iteration-6/decisions.md. The contract below is the iteration 6 contract; it replaces the iteration 2 "Studio" contract.

## Direction contract

THESIS: A bright sheet of pixel paper and a box of colours. The artwork rests on a neutral matte; a few quiet groups float above it and show only what the moment needs. It refuses the category default of a cockpit of panels, and it refuses colourful chrome: the only colour is the user's palette and their drawing.

OWN-WORLD: Neutral near-black matte (#161618) / light grey (#ececf0). Paper that is light in both themes (dark #e4e4e9 / #dbdbe1, light #ffffff / #f0f0f4) with a fine pixel grid and one soft shadow. Near-opaque floating surfaces with hairline borders; one system-blue accent (indicators #0a84ff / #007aff, fills #0062cc behind white text); green only for on-switches; red only for danger. Capsule bars, circular tools and swatches, 14px sheets; system font 13px, 600 labels, tabular numerals; Lucide 1.75px line icons. Plain words everywhere.

STORY: The visitor sees a bright empty sheet, a pencil already selected and a row of colours under the paper. They pick a colour and draw at once. The tool's name and one option sit at the top; everything else has a name and a one-line explanation when they ask for it. Layers, frames and export are named buttons that wait until they are wanted; Export turns blue after the first mark.

FIRST VIEWPORT: Paper centred and fitted, with a breathing one-line cue under it. Top-left capsule: Document | Undo Redo. Top-centre capsule: "Pencil | - 1 px + | More". Top-right capsule: Layers, Animate | Export (plain until there is art). Left: tool rail (seven tools). Bottom centre: palette bar (colour well + twelve swatches). Bottom-right: zoom (- 20x + fit). Compact hosts: tool dock at the bottom, palette row above it, Options button at the end of the palette row.

FORM: Owner-opened direction (not rolled); grown from the iteration 2 "Studio" structure. Signature: the palette bar, and the two-level tool options (one main option, the rest labelled in a popover).

FINISH: unreviewed and undocumented is unfinished; this build ends with a fresh-context review, DESIGN.md in step with `src/ui/styles.ts`, and before/after screenshots in docs/iterations/iteration-6/shots.

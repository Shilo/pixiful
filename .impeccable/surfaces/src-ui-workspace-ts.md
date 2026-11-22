---
version: 1
slug: "src-ui-workspace-ts"
primary_target: "src/ui/workspace.ts"
related_targets: []
---

# Surface: editor workspace (standalone + embedded)

Mode: Operate. Audience: pixel artists (many first-timers) and end users of host apps embedding the editor. Job: draw, recolour, layer and lightly animate small sprites; save back to the host or export PNG/GIF. Constraints: same UI full-window and inside a host box down to ~480x400; Shadow DOM; system fonts only.

Iteration 2 (2026-11-22): the owner rejected iteration 1's "weaving draft" world and PINNED a direction in their own words: heavy inspiration from Apple (Mac and iPad pro editors that are powerful, intuitive and very pretty) and mature systems like iOS/Android/Google; minimal = fewer controls and the canvas in focus, with extremely pretty, professional, modern controls. A pinned brief beats the roll, so no new concept-seed was run. Two competing directions (Opus A2 canvas-first floating, Codex docked studio) were debated in docs/design/iteration2-debate.md; the merged "Studio" direction was chosen and the owner confirmed it ("this is what i wanted").

## Direction contract

THESIS: A canvas-first studio in the manner of Apple's pro editors: the artwork rests on a full-bleed neutral matte and the controls float above it in a few quiet, precise groups. It refuses the category default of docked panels and toolbars on every edge.

OWN-WORLD: Neutral near-black matte (#161618) / light grey (#ececf0); near-opaque floating surfaces (#26262a / white) with hairline borders and soft shadows; one system-blue accent (indicators #0a84ff/#007aff, fills #0062cc behind white text); green only for on-switches; red only for danger. Capsule bars, 14px panels, 8px controls, 50% round tool buttons; system font 13px, semibold labels, tabular numerals; Lucide 1.75px line icons.

STORY: The visitor sees their artwork first, finds seven tools on the left and one colour well, draws at once, reads the active tool's name and options at the top centre, and opens Layers or Animate by name only when needed.

FIRST VIEWPORT: Artboard centred, fitted inside the chrome insets, with corner marks. Top-left capsule: Document (title + chevron) | Undo Redo. Top-centre capsule: "Pencil · − 1 px + · Pixel-perfect". Top-right capsule: Layers, Animate | Export…, Save (host only). Left: vertical tool rail with colour well. Bottom-right: zoom capsule (size/coords, −, %, +, Fit). Below 640px: bottom tool dock, options above it.

FORM: Owner-pinned Apple-studio direction (not rolled); merged from Opus A2 and Codex proposals; seed: none (owner-pinned direction; roll skipped — iteration 1's roll was seed:3c443c784ed4bdcf). Signature interaction: the named, contextual tool capsule plus the colour well popover (Primary/Secondary targets, palette, spectrum, pin).

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

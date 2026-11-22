# ADR-0004: Canvas-first workspace with contextual bars

Status: accepted, 2026-11-22

**Problem.** Show every essential to a newcomer while giving the artwork most of the screen, in both a full window and a host's small box.

**Alternatives.** Four concepts in [../../design/workspace-layout.md](../../design/workspace-layout.md): A canvas-first with contextual bars; B floating islands; C single right inspector; D command-first.

**Evidence.** Live use of seven editors (`docs/research/ux-research.md`): serious editors give the canvas 44–64% of the screen with 52–129 visible controls; the best (Lospec) reaches 78% with 31 controls. Only two let you draw immediately. Concept A measures ~83% canvas share at 1440×900 with ~22 visible controls (drawer closed by default ⇒ ~95%).

**Decision.** A. Seven tools on a 44 px rail; the selected tool's options in the top bar centre; colour key at the bottom; layers drawer closed until a second layer exists (then it opens itself once); frames strip only once there is a second frame; everything else in menus, the `?` sheet, or shortcuts.

**Revisit when** usability sessions show users failing to find layers or animation within a minute.

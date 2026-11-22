# ADR-0008: "Studio" redesign — Apple-style canvas-first floating controls

Status: accepted, 2026-11-22. Supersedes the visual parts of ADR-0004 (layout) and the iteration-1 "weaving draft" theme.

**Problem.** The owner rejected iteration 1's interface as "not professional, not modern, not minimalistic, not intuitive, not pretty" and pinned a direction: heavy inspiration from Apple's Mac and iPad pro editors (and mature systems like iOS/Android/Material), with fewer controls, the canvas in focus, and extremely polished controls.

**Process.** Research (`docs/research/apple-design-research.md`) → competing mockups by the lead (`mockups/opus/`, A, B, A2) and the challenger (`mockups/codex/`) → a three-round recorded debate (`docs/design/iteration2-debate.md`) → merged decision → build → independent reviews.

**Alternatives.**
- A2, canvas first: full-bleed matte, floating capsules, vertical tool rail, timeline only when animating.
- Codex, docked studio: full-width header, docked right inspector, always-on timeline, bottom tool dock, lavender accent.
- B, pro window: a unified toolbar with inset sidebars.

**Evidence.**
- Canvas share at 1440×900 is roughly 100% behind floating groups (A2), against about 71% for the docked layout.
- Apple's 2026 pro apps (Pixelmator Pro 4, Logic) use neutral near-black chrome, a single accent, toggled panels and one primary action. Procreate and Freeform float their controls.
- The challenger measured contrast: white on `#0a84ff` is only 3.65:1, so filled controls use `#0062cc` (about 5.6:1).
- Glass translucency over live artwork drops label contrast to about 3.3–3.9:1. Surfaces are therefore near-opaque, panels are solid, and reduced-transparency mode turns them fully opaque.
- The owner's reaction to the build: "This new design is SO MUCH BETTER. this is what i wanted."

**Decision.** Use the merged Studio layout described in the debate's Round 3:
- **Top:** three capsules (Document and history; the active tool, named, with its options; Layers, Animate and the single primary action).
- **Tools:** a vertical tool rail with a colour well on roomy hosts, becoming a bottom dock below 640 px.
- **Panels:** a solid Layers panel, and a floating timeline only in animate mode.
- **Zoom:** a zoom capsule with Fit.
- **Colour:** a colour popover (Primary/Secondary, palette, spectrum, hex) that can be pinned.
- **Look:** system font, a vendored Lucide icon subset (ISC), Apple system colours, 44 px targets on coarse pointers.
- **Removed:** rulers (now off by default, available from the View menu).

**Consequences.** Theme tokens were renamed. `--pe-current`, `--pe-shell` and `--pe-bed` are replaced by `--pe-accent`, `--pe-surface` and `--pe-matte`; see `docs/design/design-system.md`. The package now carries third-party icon path data, with notices in THIRD_PARTY_NOTICES.md.

**Revisit when** usability sessions show that the floating groups are missed by first-time users, or when a host needs a docked layout. The challenger's docked inspector is the documented fallback.

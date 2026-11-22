# Iteration 3: orchestrator findings

These came from the Impeccable documenter while it wrote DESIGN.md from the shipped iteration-2 build. They feed Phase B triage alongside the team's reports.

1. **MUST: auto theme misses light tokens.** In `src/ui/styles.ts`, the `@media (prefers-color-scheme: light) { :host([theme="auto"]) }` block lacks `--pe-artboard-shadow-color`, `--pe-swatch-ring` and `--pe-accent-fill-hover`. As a result, `theme="auto"` on a light OS shows a dark artboard shadow and a near-white swatch ring on white surfaces.
   **Fix:** define every light token once (for example a shared `--pe-light-*` block or a single source list) and apply it to both `[theme="light"]` and auto-light.
2. **MUST: tertiary text below AA.** `--pe-label-3` measures about 3.9:1 on dark and 3.1:1 on light, yet menu shortcut hints use it.
   **Fix:** use `--pe-label-2` for any text and keep `--pe-label-3` for disabled states only.
3. **NICE: design-system.md is out of date.** It still describes the 20 px backdrop blur, which the build removed (`--pe-blur: none`).
   **Fix:** update the doc to match the build, and treat DESIGN.md as the authority.
4. **NICE: iteration-1 leftovers.**
   - `viewport.ts` ruler code and comments still use "threading/treadling" wording.
   - The selection outline is hard-coded `#14121c`.
   - The pixel grid is `rgba(20,20,30,.16)`.
   - The `.checks` colours are `#c8c8cc`/`#fff`.
   - The light selected segment is `#fff`, and the selected-layer sub-text is `#ffffff`.

   **Fix:** route each through tokens.

# ADR-0002: Vanilla custom element + Shadow DOM, no UI framework

Status: accepted, 2026-11-22 (engineering lead dissent recorded)

**Problem.** The UI must embed in React, Vue, Svelte, plain HTML and static sites without forcing a framework or leaking styles, and the first load must stay tiny.

**Alternatives.** Vanilla DOM; Lit; Svelte/Solid compiled to custom elements; React with a wrapper; Flutter Web (rejected: canvas-rendered app shell, MB-scale runtime, poor fit for an embeddable component and for accessible native controls).

**Evidence.** The whole UI with the engine is 31.5 KB gzip; Lit alone would add ≈6 KB and a reactive layer we do not need because the UI is a handful of panels re-rendered from one editor state. The React example wraps the element in 25 lines; StrictMode double-mount leaves exactly one editor (integration test).

**Counter-argument (engineering lead).** Manual DOM updates can grow into lifecycle and focus bugs; Lit would be the first step if that happens. Evidence so far: one such bug (focus lost when a panel re-renders) was found by e2e and fixed centrally in `restoreFocus()`.

**Decision.** Vanilla custom element with an open Shadow root, a tiny `h()` element helper, and microtask-batched renders keyed on each panel's inputs.

**Revisit when** a panel needs fine-grained incremental updates (e.g. a timeline with hundreds of cels) or lifecycle/focus bugs recur.

## Update, 6 December 2026

**Decision.** Keep the vanilla custom element; adopt no framework and no reactive library (signals) for now. The update layer stays the microtask-batched `render()`, now with two rules: render paths write DOM values only when they change (`setAttr`, `toggleAttr`, `toggleClass`, `setText`, `setProp`, `setData`, `setStyle` in `src/ui/dom.ts`), and each editor event renders only the parts its change can affect. `state` events carry an advisory `StateChange`; `src/ui/render-plan.ts` maps it to parts (tool, options, colors, layers, frames, status), and one microtask renders the union of a task's requests. An event without a payload, as hosts and the host controller emit, renders everything.

**Evidence** ([12](../../research/stack-refactor/12-ui-update-layer.md), interleaved Chromium runs against the build before the change and the frozen `ca0823c` build). Mutation records per event fell 85–95% for color changes (84 → 10), layer selection and visibility (35 → 4–5), frame steps (37 → 6) and strokes (38 → 5); script time per event fell 20–45% for those events at 1x and 4x CPU. A tool switch's cost is the layout pass, which the update model does not touch; measuring it found that zen mode's `data-zen-measure` toggle restyled the whole chrome on every pass. Setting it only in zen mode halved a tool switch (3.6 → 1.8 ms) and cut time to first input by 38%. The signals thresholds from the research ([02](../../research/stack-refactor/02-ui-update-model.md) §4.3, [09](../../research/stack-refactor/09-ui-signals-proposal.md) §5) are met wherever the update layer is the cost; the one miss (tool switch records, −46%) is layout-pass churn, which stays outside any reactive graph. The editor chunk grew 0.44 KiB gzip.

**Revisit when** a panel needs incremental updates that keyed lists and memo keys cannot give cheaply, or stale-UI bugs from the manual event-to-part mapping recur. Then vendor `@preact/signals-core` behind `src/ui/reactive.ts` (09 option B).

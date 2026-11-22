# ADR-0002: Vanilla custom element + Shadow DOM, no UI framework

Status: accepted, 2026-11-22 (engineering lead dissent recorded)

**Problem.** The UI must embed in React, Vue, Svelte, plain HTML and static sites without forcing a framework or leaking styles, and the first load must stay tiny.

**Alternatives.** Vanilla DOM; Lit; Svelte/Solid compiled to custom elements; React with a wrapper; Flutter Web (rejected: canvas-rendered app shell, MB-scale runtime, poor fit for an embeddable component and for accessible native controls).

**Evidence.** The whole UI with the engine is 31.5 KB gzip; Lit alone would add ≈6 KB and a reactive layer we do not need because the UI is a handful of panels re-rendered from one editor state. The React example wraps the element in 25 lines; StrictMode double-mount leaves exactly one editor (integration test).

**Counter-argument (engineering lead).** Manual DOM updates can grow into lifecycle and focus bugs; Lit would be the first step if that happens. Evidence so far: one such bug (focus lost when a panel re-renders) was found by e2e and fixed centrally in `restoreFocus()`.

**Decision.** Vanilla custom element with an open Shadow root, a tiny `h()` element helper, and microtask-batched renders keyed on each panel's inputs.

**Revisit when** a panel needs fine-grained incremental updates (e.g. a timeline with hundreds of cels) or lifecycle/focus bugs recur.

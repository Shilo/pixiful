// Reactive-core candidates in isolation: write + flush for 1, 10, 100 dependents.
// Baseline is today's event + memo-key render. Method: docs/research/stack-refactor/06-ui-benchmarks.md
export default {
  description: "Signal write + effect flush vs event + memo-key render (no DOM)",
  variants: ["reactive/memo-key", "reactive/proto", "reactive/preact"],
  params: { deps: [1, 10, 100], affected: ["all", "one"] },
  iterations: "auto",
  targetTrialMs: 10,
  trials: 15,
  warmup: 5,
  rounds: 10,
};

// B7 mount to first pencil input with the chunk cached (cold mount in metrics.coldMs)
// Method and results: docs/research/stack-refactor/06-ui-benchmarks.md. Needs npm run build:lib (variants load /dist/index.js
// unless the variant name carries ?lib=<url>). Samples are ms per mount (ready + input script + first frame work).
export default {
  description: "B7 mount to first pencil input with the chunk cached (cold mount in metrics.coldMs)",
  variants: ["ui/first-input"],
  params: {},
  iterations: 1,
  trials: 5,
  warmup: 1,
  rounds: 10,
  viewport: "1440x900",
};

// B6 host controller setHostChrome with a status-only change (PixelDoll pattern)
// Method and results: docs/research/stack-refactor/06-ui-benchmarks.md. Needs npm run build:lib (variants load /dist/index.js
// unless the variant name carries ?lib=<url>). Samples are ms of script per call.
export default {
  description: "B6 host controller setHostChrome with a status-only change (PixelDoll pattern)",
  variants: ["ui/host-status"],
  params: {},
  iterations: 20,
  trials: 4,
  warmup: 1,
  rounds: 10,
  viewport: "1440x900",
};

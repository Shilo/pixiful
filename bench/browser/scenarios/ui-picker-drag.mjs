// B3 eyedropper drag, 120 moves across two-color 4 px stripes (setPrimary per move)
// Method and results: docs/research/stack-refactor/06-ui-benchmarks.md. Needs npm run build:lib (variants load /dist/index.js
// unless the variant name carries ?lib=<url>). Samples are ms of script per pointermove; one iteration is one drag.
export default {
  description: "B3 eyedropper drag, 120 moves across two-color 4 px stripes (setPrimary per move)",
  variants: ["ui/picker-drag"],
  params: {},
  iterations: 1,
  trials: 3,
  warmup: 1,
  rounds: 10,
  viewport: "1440x900",
};

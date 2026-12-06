// B1 tool switch by keyboard shortcut (B E G I U M V), 64x64 x 8 layers
// Method and results: docs/research/stack-refactor/06-ui-benchmarks.md. Needs npm run build:lib (variants load /dist/index.js
// unless the variant name carries ?lib=<url>). Samples are ms of script per event (dispatch + microtasks).
export default {
  description: "B1 tool switch by keyboard shortcut (B E G I U M V), 64x64 x 8 layers",
  variants: ["ui/tool-switch"],
  params: {},
  iterations: 20,
  trials: 4,
  warmup: 1,
  rounds: 10,
  viewport: "1440x900",
};

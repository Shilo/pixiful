// B2 pencil stroke, 120 pointer moves per stroke, 64x64 x 8 layers, Layers panel open
// Method and results: docs/research/stack-refactor/06-ui-benchmarks.md. Needs npm run build:lib (variants load /dist/index.js
// unless the variant name carries ?lib=<url>). Samples are ms of script per pointermove; one iteration is one stroke.
export default {
  description: "B2 pencil stroke, 120 pointer moves per stroke, 64x64 x 8 layers, Layers panel open",
  variants: ["ui/pencil-stroke"],
  params: {},
  iterations: 1,
  trials: 3,
  warmup: 1,
  rounds: 10,
  viewport: "1440x900",
};

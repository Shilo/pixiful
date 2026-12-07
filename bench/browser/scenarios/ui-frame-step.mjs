// B5 next frame ('.') through a 64-frame animation, timeline open
// Method and results: docs/research/stack-refactor/06-ui-benchmarks.md. Needs npm run build:lib (variants load /dist/index.js
// unless the variant name carries ?lib=<url>). Samples are ms of script per step.
export default {
  description: "B5 next frame ('.') through a 64-frame animation, timeline open",
  variants: ["ui/frame-step"],
  params: {},
  iterations: 16,
  trials: 4,
  warmup: 1,
  rounds: 10,
  viewport: "1440x900",
};

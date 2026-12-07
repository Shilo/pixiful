// B4 toggle layer visibility (eye click), 64x64 x 32 layers
// Method and results: docs/research/stack-refactor/06-ui-benchmarks.md. Needs npm run build:lib (variants load /dist/index.js
// unless the variant name carries ?lib=<url>). Samples are ms of script per click.
export default {
  description: "B4 toggle layer visibility (eye click), 64x64 x 32 layers",
  variants: ["ui/layer-visibility"],
  params: {},
  iterations: 16,
  trials: 4,
  warmup: 1,
  rounds: 10,
  viewport: "1440x900",
};

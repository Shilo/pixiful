// HD zoom in/out by shortcut, 8 layers
// Method and results: docs/research/stack-refactor/06-ui-benchmarks.md. Needs npm run build:lib (variants load /dist/index.js
// unless the variant name carries ?lib=<url>). Samples are ms of script per zoom step; frame work in metrics.
export default {
  description: "HD zoom in/out by shortcut, 8 layers",
  variants: ["ui/hd-zoom"],
  params: { res: [1080, 2160], layers: [8] },
  iterations: 8,
  trials: 2,
  warmup: 1,
  rounds: 5,
  viewport: "1440x900",
};

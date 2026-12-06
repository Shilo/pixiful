// HD frame step through 4 full-coverage frames, 1 layer
// Method and results: docs/research/stack-refactor/06-ui-benchmarks.md. Needs npm run build:lib (variants load /dist/index.js
// unless the variant name carries ?lib=<url>). Samples are ms of script per step; frame work in metrics.
export default {
  description: "HD frame step through 4 full-coverage frames, 1 layer",
  variants: ["ui/hd-frame-step"],
  params: { res: [1080, 2160], frames: [4], layers: [1] },
  iterations: 8,
  trials: 2,
  warmup: 1,
  rounds: 5,
  viewport: "1440x900",
};

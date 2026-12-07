// HD pencil strokes, 120 rAF-paced moves, full-coverage 1920x1080 / 3840x2160 document, 1 and 8 layers
// Method and results: docs/research/stack-refactor/06-ui-benchmarks.md. Needs npm run build:lib (variants load /dist/index.js
// unless the variant name carries ?lib=<url>). Samples are ms per pointermove dispatch; rAF intervals and frame work in metrics.
export default {
  description: "HD pencil strokes, 120 rAF-paced moves, full-coverage 1920x1080 / 3840x2160 document, 1 and 8 layers",
  variants: ["ui/hd-stroke"],
  params: { res: [1080, 2160], layers: [1, 8] },
  iterations: 1,
  trials: 2,
  warmup: 1,
  rounds: 5,
  viewport: "1440x900",
};

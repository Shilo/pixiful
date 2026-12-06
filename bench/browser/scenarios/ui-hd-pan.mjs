// HD hand-tool pan, 120 rAF-paced moves at 3 zoom steps above fit, 8 layers
// Method and results: docs/research/stack-refactor/06-ui-benchmarks.md. Needs npm run build:lib (variants load /dist/index.js
// unless the variant name carries ?lib=<url>). Samples are ms per pointermove dispatch; rAF intervals and frame work in metrics.
export default {
  description: "HD hand-tool pan, 120 rAF-paced moves at 3 zoom steps above fit, 8 layers",
  variants: ["ui/hd-pan"],
  params: { res: [1080, 2160], layers: [8] },
  iterations: 1,
  trials: 2,
  warmup: 1,
  rounds: 5,
  viewport: "1440x900",
};

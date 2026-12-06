// B8 mount/unmount cycle time (leak counts: node bench/browser/ui-leaks.mjs)
// Method and results: docs/research/stack-refactor/06-ui-benchmarks.md. Needs npm run build:lib (variants load /dist/index.js
// unless the variant name carries ?lib=<url>). Samples are ms per cycle.
export default {
  description: "B8 mount/unmount cycle time (leak counts: node bench/browser/ui-leaks.mjs)",
  variants: ["ui/mount-unmount"],
  params: {},
  iterations: 10,
  trials: 5,
  warmup: 1,
  rounds: 10,
  viewport: "1440x900",
};

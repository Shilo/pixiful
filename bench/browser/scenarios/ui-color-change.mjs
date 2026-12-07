// Bc color change by clicking a quick swatch (alternating two swatches), 64x64 x 8 layers
// Method and results: docs/research/stack-refactor/12-ui-update-layer.md. Needs npm run build:lib (variants load /dist/index.js
// unless the variant name carries ?lib=<url>). Samples are ms of script per click.
export default {
  description: "Bc color change by clicking a quick swatch, 64x64 x 8 layers",
  variants: ["ui/color-change"],
  params: {},
  iterations: 20,
  trials: 4,
  warmup: 1,
  rounds: 10,
  viewport: "1440x900",
};

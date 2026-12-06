// B4s select a layer (row click, alternating two rows), 64x64 x 32 layers
// Method and results: docs/research/stack-refactor/12-ui-update-layer.md. Samples are ms of script per click.
export default {
  description: "B4s select a layer (row click), 64x64 x 32 layers",
  variants: ["ui/layer-select"],
  params: {},
  iterations: 16,
  trials: 4,
  warmup: 1,
  rounds: 10,
  viewport: "1440x900",
};

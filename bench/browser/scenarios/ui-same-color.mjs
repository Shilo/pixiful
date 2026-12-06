// Bs same color: click the current color's quick swatch again (a no-op the editor drops), 64x64 x 8 layers
// Method and results: docs/research/stack-refactor/12-ui-update-layer.md. Samples are ms of script per click.
export default {
  description: "Bs same color again (quick swatch), 64x64 x 8 layers",
  variants: ["ui/color-change"],
  params: { same: [1] },
  iterations: 20,
  trials: 4,
  warmup: 1,
  rounds: 10,
  viewport: "1440x900",
};

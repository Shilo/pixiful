// B1z: B1 (tool switch by keyboard shortcut) in zen mode, 64x64 x 8 layers. A zen layout pass measures
// the side bars as they are outside zen mode (data-zen-measure).
// Method and results: docs/research/stack-refactor/12-ui-update-layer.md. Needs npm run build:lib (variants load /dist/index.js
// unless the variant name carries &lib=<url>). Samples are ms of script per event (dispatch + microtasks).
export default {
  description: "B1z tool switch by keyboard shortcut in zen mode, 64x64 x 8 layers",
  variants: ["ui/tool-switch?zen=1"],
  params: {},
  iterations: 20,
  trials: 4,
  warmup: 1,
  rounds: 10,
  viewport: "1440x900",
};

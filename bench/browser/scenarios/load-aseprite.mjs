// L6 Aseprite open (to first frame) and save at 1920x1080 with 4 full-coverage layers.
// Method and results: docs/research/stack-refactor/13-load-paths.md. Needs npm run build:lib.
export default {
  description: "L6 Aseprite open and save, 1920x1080 x 4 layers",
  variants: ["load/aseprite?lib=/bench/browser/builds/before/index.js", "load/aseprite"],
  params: { op: ["open", "save"], res: [1080], layers: [4] },
  unthrottledSetup: true,
  iterations: 1,
  trials: 3,
  warmup: 1,
  rounds: 5,
  viewport: "1440x900",
};

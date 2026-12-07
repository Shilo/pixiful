// L5 project save (getProject) and load (loadProject to first frame). doc = "<res>x<layers>":
// 512x4 (512x512, 4 layers), 1080x4 (1920x1080), 2160x1 and 2160x8 (3840x2160).
// Method and results: docs/research/stack-refactor/13-load-paths.md. Needs npm run build:lib.
// The old 2160x8 save takes tens of seconds per sample: run it alone with --trials 1.
export default {
  description: "L5 project save (serialize) and load (parse to first frame)",
  variants: ["load/project?lib=/bench/browser/builds/before/index.js", "load/project"],
  params: { op: ["save", "load"], doc: ["512x4", "1080x4", "2160x1", "2160x8"] },
  unthrottledSetup: true,
  iterations: 1,
  trials: 2,
  warmup: 1,
  rounds: 5,
  viewport: "1440x900",
};

// L3 open PNG/JPEG/WebP/GIF files at 256x256, 1920x1080 and 3840x2160: decode -> document -> first complete frame.
// Method and results: docs/research/stack-refactor/13-load-paths.md. Needs npm run build:lib.
export default {
  description: "L3 open an image file to the first complete frame",
  variants: ["load/open-image?lib=/bench/browser/builds/before/index.js", "load/open-image"],
  params: { format: ["png", "jpeg", "webp", "gif"], res: [256, 1080, 2160] },
  unthrottledSetup: true,
  iterations: 1,
  trials: 3,
  warmup: 1,
  rounds: 5,
  viewport: "1440x900",
};

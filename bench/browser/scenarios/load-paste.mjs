// L4 paste a 3840x2160 PNG (paste event with a file) into a blank 4K document, to the first complete frame.
// Method and results: docs/research/stack-refactor/13-load-paths.md. Needs npm run build:lib.
export default {
  description: "L4 paste a 4K image to the first complete frame",
  variants: ["load/paste?lib=/bench/browser/builds/before/index.js", "load/paste"],
  params: { res: [2160], format: ["png"] },
  unthrottledSetup: true,
  iterations: 1,
  trials: 3,
  warmup: 1,
  rounds: 5,
  viewport: "1440x900",
};

// L2 embedded <pixiful-editor> cold mount (library not loaded, reference network) to first pencil input.
// Method and results: docs/research/stack-refactor/13-load-paths.md. Needs npm run build:lib.
export default {
  description: "L2 embedded element cold mount (reference network) to first pencil input, 256x256",
  variants: ["load/mount-cold?lib=/bench/browser/builds/before/index.js", "load/mount-cold"],
  params: { size: [256] },
  network: "reference",
  iterations: 1,
  trials: 3,
  warmup: 1,
  rounds: 10,
  viewport: "1280x800",
};

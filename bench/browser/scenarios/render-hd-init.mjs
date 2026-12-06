// Init + first frame for a 4K document (JS full composite + upload, or N layer uploads).
// The document itself is built before the timer starts.
export default {
  description: "HD/4K: cold-page init + first frame of a 4K document",
  variants: ["render/canvas2d-current", "render/canvas2d-split", "render/webgl2", "render/webgl1", "render/webgpu", "render/webgl2-layers", "render/webgpu-layers"],
  params: { workload: ["init"], doc: ["3840x2160"], layers: [1, 8], zoom: ["fit"] },
  viewport: "1440x900",
  iterations: 1,
  trials: 1,
  warmup: 0,
  rounds: 8,
};

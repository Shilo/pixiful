// Cold init: context + shaders/pipeline + upload + first frame, once per fresh page.
// Samples are ms to the first synced frame; metrics hold the breakdown and the
// time to the next animation frame (presented). See variants/render/harness.mjs.
export default {
  description: "Render backends: cold-page init to first synced frame (256² doc, 1440x900 stage)",
  variants: ["render/canvas2d-current", "render/canvas2d-split", "render/webgl2", "render/webgl1", "render/webgpu"],
  params: { workload: ["init"], doc: [256], zoom: ["fit"] },
  viewport: "1440x900",
  iterations: 1,
  trials: 1,
  warmup: 0,
  rounds: 15,
};

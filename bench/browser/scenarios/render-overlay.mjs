// Overlay-only change (ants tick / hover move); pixels unchanged.
export default {
  description: "Render backends: overlay-only frame (ants or hover), pixels unchanged",
  variants: ["render/canvas2d-current", "render/canvas2d-split", "render/webgl2", "render/webgl1", "render/webgpu"],
  params: { workload: ["overlay"], doc: [256, 1024], zoom: ["fit", 8] },
  viewport: "1440x900",
  trials: 10,
  warmup: 3,
  rounds: 10,
};

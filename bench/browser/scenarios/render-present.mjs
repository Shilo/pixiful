// Full-frame present (pixels + vector layer), pixels unchanged, sync every frame.
export default {
  description: "Render backends: full-frame present, doc 64²..2048², zoom fit/1/8/32",
  variants: ["render/canvas2d-current", "render/canvas2d-split", "render/webgl2", "render/webgl1", "render/webgpu"],
  params: { workload: ["present"], doc: [64, 256, 1024, 2048], zoom: ["fit", 1, 8, 32] },
  viewport: "1440x900",
  trials: 10,
  warmup: 3,
  rounds: 10,
};

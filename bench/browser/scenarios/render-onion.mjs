// Onion skin under the frame (alpha 0.24) with the grid at zoom 8.
export default {
  description: "Render backends: present with onion skin",
  variants: ["render/canvas2d-current", "render/canvas2d-split", "render/webgl2", "render/webgl1", "render/webgpu"],
  params: { workload: ["present"], doc: [256, 1024], zoom: [8], onion: [true] },
  viewport: "1440x900",
  trials: 10,
  warmup: 3,
  rounds: 8,
};

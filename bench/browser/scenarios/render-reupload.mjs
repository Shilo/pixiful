// Full re-upload (frame switch to another image) + present.
export default {
  description: "Render backends: full re-upload (frame switch) + present",
  variants: ["render/canvas2d-current", "render/canvas2d-split", "render/webgl2", "render/webgl1", "render/webgpu"],
  params: { workload: ["reupload"], doc: [1024, 2048], zoom: ["fit"] },
  viewport: "1440x900",
  trials: 10,
  warmup: 3,
  rounds: 10,
};

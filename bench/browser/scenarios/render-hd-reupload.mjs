// Frame switch at HD/4K: JS full recomposite + full upload, or N full layer uploads.
export default {
  description: "HD/4K: frame switch (full recomposite + upload, or N layer uploads)",
  variants: ["render/canvas2d-current", "render/canvas2d-split", "render/webgl2", "render/webgl1", "render/webgpu", "render/webgl2-layers", "render/webgpu-layers"],
  params: { workload: ["reupload"], doc: ["1920x1080", "3840x2160"], layers: [1, 4, 8], zoom: ["fit"] },
  viewport: "1440x900",
  reusePage: true,
  iterations: 1,
  trials: 5,
  warmup: 1,
  rounds: 6,
};

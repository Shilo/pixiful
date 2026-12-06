// Drawing on an existing HD/4K image with 1, 4 and 8 layers: per frame one pencil
// segment on the top layer, JS dirty-rect recomposite + upload (display backends) or
// one layer-rect upload (GPU compositing), then a full frame.
export default {
  description: "HD/4K: continuous stroke over a photographic base with N layers",
  variants: ["render/canvas2d-current", "render/canvas2d-split", "render/webgl2", "render/webgl1", "render/webgpu", "render/webgl2-layers", "render/webgpu-layers"],
  params: { workload: ["stroke"], doc: ["1920x1080", "3840x2160"], layers: [1, 4, 8], zoom: ["fit"], brush: [8] },
  viewport: "1440x900",
  reusePage: true,
  trials: 8,
  warmup: 2,
  rounds: 8,
};

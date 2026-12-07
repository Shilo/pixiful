// Overlay-only ticks over a 4K, 8-layer document.
export default {
  description: "HD/4K: overlay-only frames over a 4K 8-layer document",
  variants: ["render/canvas2d-current", "render/canvas2d-split", "render/webgl2", "render/webgl1", "render/webgpu", "render/webgl2-layers", "render/webgpu-layers"],
  params: { workload: ["overlay"], doc: ["3840x2160"], layers: [8], zoom: ["fit", 1] },
  viewport: "1440x900",
  reusePage: true,
  trials: 8,
  warmup: 2,
  rounds: 6,
};

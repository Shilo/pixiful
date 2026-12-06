// Pan over a 4K, 8-layer document at fit, 1x and 4x (rAF frames, sync per frame).
export default {
  description: "HD/4K: rAF pan over a 4K 8-layer document",
  variants: ["render/canvas2d-current", "render/canvas2d-split", "render/webgl2", "render/webgl1", "render/webgpu", "render/webgl2-layers", "render/webgpu-layers"],
  params: { workload: ["pan"], doc: ["3840x2160"], layers: [8], zoom: ["fit", 1, 4] },
  viewport: "1440x900",
  // Fresh page per variant run: with --reuse-page the other open pages are background tabs whose rAF does not run.
  reusePage: false,
  iterations: 30,
  trials: 4,
  warmup: 1,
  rounds: 6,
};

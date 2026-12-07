// HD/4K stroke and overlay ticks inside requestAnimationFrame (see render-raf.mjs).
export default {
  description: "HD/4K: stroke and overlay frames inside requestAnimationFrame",
  variants: ["render/canvas2d-current", "render/canvas2d-split", "render/webgl2", "render/webgl1", "render/webgpu", "render/webgl2-layers", "render/webgpu-layers"],
  params: { workload: ["stroke", "overlay"], timing: ["raf"], doc: ["3840x2160"], layers: [1, 8], zoom: ["fit"] },
  viewport: "1440x900",
  // Fresh page per variant run: with --reuse-page the other open pages are background tabs whose rAF does not run.
  reusePage: false,
  iterations: 30,
  trials: 4,
  warmup: 1,
  rounds: 8,
};

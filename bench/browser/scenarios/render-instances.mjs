// N editors on one page, each presenting a full frame per iteration. metrics.lostContexts
// counts instances whose context was evicted (WebGL caps contexts per page).
export default {
  description: "Render backends: N instances on one page",
  variants: ["render/canvas2d-current", "render/canvas2d-split", "render/webgl2", "render/webgl1", "render/webgpu"],
  params: { workload: ["instances"], instances: [1, 4, 8, 20], doc: [256], zoom: ["fit"] },
  viewport: "1440x900",
  trials: 8,
  warmup: 2,
  rounds: 6,
};

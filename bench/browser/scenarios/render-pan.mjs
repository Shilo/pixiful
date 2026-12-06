// Pan at the display rate: 30 rAF frames per trial, 7 device px per frame.
// Samples: per-frame cost from rAF start to synced work; metrics: intervals, dropped share.
export default {
  description: "Render backends: rAF pan, per-frame cost with sync",
  variants: ["render/canvas2d-current", "render/canvas2d-split", "render/webgl2", "render/webgl1", "render/webgpu"],
  params: { workload: ["pan"], doc: [256, 2048], zoom: ["fit", 8] },
  viewport: "1440x900",
  iterations: 30,
  trials: 4,
  warmup: 1,
  rounds: 8,
};

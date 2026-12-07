// Per-frame synchronization floor of each backend (no drawing): subtract it from
// the other frame-latency scenarios to read the work itself.
export default {
  description: "Render backends: sync-only floor (no drawing)",
  variants: ["render/canvas2d-current", "render/canvas2d-split", "render/webgl2", "render/webgl1", "render/webgpu"],
  params: { workload: ["noop"], doc: [256] },
  viewport: "1440x900",
  trials: 10,
  warmup: 3,
  rounds: 10,
};

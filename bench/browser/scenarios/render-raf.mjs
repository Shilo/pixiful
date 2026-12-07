// One workload frame per animation frame (how the editor runs): sample = rAF start ->
// work synced. Fair to WebGPU, whose completion promise resolves ~3 ms late outside rAF.
export default {
  description: "Render backends: present / stroke / overlay inside requestAnimationFrame",
  variants: ["render/canvas2d-current", "render/canvas2d-split", "render/webgl2", "render/webgl1", "render/webgpu"],
  params: { workload: ["present", "stroke", "overlay"], timing: ["raf"], doc: [256, 2048], zoom: ["fit"] },
  viewport: "1440x900",
  iterations: 30,
  trials: 4,
  warmup: 1,
  rounds: 8,
};

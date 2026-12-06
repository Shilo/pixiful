// Pencil stroke: 8 px segment written into the doc, dirty-rect upload, full frame.
export default {
  description: "Render backends: stroke segment (8 px brush) upload + present",
  variants: ["render/canvas2d-current", "render/canvas2d-split", "render/webgl2", "render/webgl1", "render/webgpu"],
  params: { workload: ["stroke"], doc: [256, 1024], zoom: [8, "fit"], brush: [8] },
  viewport: "1440x900",
  trials: 10,
  warmup: 3,
  rounds: 10,
};

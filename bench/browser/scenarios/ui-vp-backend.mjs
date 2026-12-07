// Real editor, Canvas 2D vs WebGL 2 vs WebGPU backend: strokes over an existing HD/4K image,
// overlay-only frames, pan and zoom (main-thread work per animation frame), frame switch and open
// (time until fully shown), and init (mount to the asked backend's first frame, WebGPU's swap
// included). Results: docs/research/stack-refactor/11-webgl2-backend.md and 15-webgpu-backend.md.
// Needs npm run build:lib and --gpu hardware (headless SwiftShader would measure a software GPU).
// WebGPU needs a browser that can create a device: on Windows, branded Edge (--channel msedge);
// Playwright's Chromium cannot (05-render-benchmarks.md). Drop the webgpu variant elsewhere.
//   node bench/browser/run.mjs --scenario ui-vp-backend --channel msedge --gpu hardware [--cpu-throttle 4]
//   ... --param op=frame,open --param layers=4 --param frames=2
//   ... --param op=init --param res=1080
export default {
  description: "Real editor: Canvas 2D vs WebGL 2 vs WebGPU backend (stroke, overlay, pan, zoom, frame switch, open, init)",
  variants: ["ui/vp-backend?renderer=canvas2d", "ui/vp-backend?renderer=webgl2", "ui/vp-backend?renderer=webgpu"],
  params: { res: [1080, 2160], op: ["stroke", "overlay", "pan", "zoom"] },
  iterations: 1,
  trials: 3,
  warmup: 1,
  rounds: 5,
  viewport: "1440x900",
};

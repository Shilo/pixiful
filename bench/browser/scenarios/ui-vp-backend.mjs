// Real editor, Canvas 2D vs WebGL 2 backend: strokes over an existing HD/4K image, overlay-only
// frames, pan and zoom (main-thread work per animation frame), frame switch and open (time until
// fully shown). Results: docs/research/stack-refactor/11-webgl2-backend.md. Needs npm run build:lib
// and --gpu hardware (headless SwiftShader would measure a software GPU).
//   node bench/browser/run.mjs --scenario ui-vp-backend --gpu hardware [--cpu-throttle 4]
//   ... --param op=frame,open --param layers=4 --param frames=2
export default {
  description: "Real editor: Canvas 2D vs WebGL 2 backend (stroke, overlay, pan, zoom, frame switch, open)",
  variants: ["ui/vp-backend?renderer=canvas2d", "ui/vp-backend?renderer=webgl2"],
  params: { res: [1080, 2160], op: ["stroke", "overlay", "pan", "zoom"] },
  iterations: 1,
  trials: 3,
  warmup: 1,
  rounds: 5,
  viewport: "1440x900",
};

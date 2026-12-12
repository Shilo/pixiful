// One page per build per round. Keep a fixed task order and use independent
// documents except where the HD editor is deliberately reused. Run with
// --iterations 1 --warmup 0 --trials 1. The primary sample is wide brush dispatch.
import { libUrl, rendererOf, settle, untilPresented, workspace } from "./_editor.mjs";
import { rafDrag } from "./_hd.mjs";
import * as stroke from "./hd-stroke.mjs";
import * as step from "./hd-frame-step.mjs";
import * as layers from "./hd-layer-toggle.mjs";
import * as tools from "./tool-switch.mjs";
import * as move from "./image-move.mjs";
import * as selection from "./selection-actions.mjs";
import * as clips from "./clip-addresses.mjs";

export const meta = { description: "Historical builds, local mount through editing and host operations" };

async function measure(variant, ctx, params, n = 1) {
  const scope = { ...ctx, params, state: {} };
  try {
    await variant.setup(params, scope);
    return await variant.run(n, scope);
  } finally {
    await variant.teardown(scope);
  }
}

async function outline(s, x, y) {
  const ed = workspace(s.el).editor;
  s.el.setTool("shape");
  ed.updateSettings({ mirrorX: true, mirrorY: true, shapeKind: "line", shapeFilled: false });
  await settle(2);
  const pixels = () => ed.doc.peekCel(ed.activeLayerId, ed.activeFrameId).data;
  const edits = ed.doc.history.size;
  const line = await rafDrag(s, { moves: 6, path: i => [x + 8 * i, y + 4 * i] });
  if (ed.doc.history.size !== edits + 1 || !pixels().some((p, i) => p !== s.before[i])) {
    throw new Error("Missing mirrored line");
  }
  const hash = await crypto.subtle.digest("SHA-256", pixels());
  ed.undo();
  await untilPresented(s.el);
  const restored = pixels();
  if (s.before.some((p, i) => p !== restored[i])) throw new Error("Line undo changed native pixels");
  ed.updateSettings({ mirrorX: false, mirrorY: false });
  return {
    line: line.samples, lineWork: line.metrics.work, lineUp: line.metrics.up,
    lineHash: Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, "0")).join(""),
  };
}

async function lines(s) {
  const center = await outline(s, 944, 528);
  // Near an edge, the reflected bounding box still covers most of the cel.
  const edge = await outline(s, 160, 160);
  return { ...center, edgeWork: edge.lineWork, edge: edge.line, edgeHash: edge.lineHash, edgeUp: edge.lineUp };
}

async function edit(ctx, params) {
  const scope = { ...ctx, params: { ...params, sample: "shown" }, state: {} };
  const s = scope.state;
  try {
    await stroke.setup({ ...params, layers: 4, frames: 2, moves: 16, size: 32, zoom: 0.25,
      releaseFrame: 1, verify: 1 }, scope);
    if (params.linesOnly) {
      s.el.setColor("#00cc66");
      const metrics = await lines(s);
      const { x, y, width, height } = s.canvas.getBoundingClientRect();
      metrics.stage = [innerWidth, innerHeight, devicePixelRatio, x, y, width, height, workspace(s.el).viewport.zoom];
      metrics.renderer = rendererOf(s.el);
      return { samples: metrics.edge, metrics };
    }
    const { samples, metrics } = await stroke.run(1, scope);
    for (const tool of ["pencil", "eraser"]) {
      s.el.setTool(tool);
      s.erase = tool === "eraser";
      s.size = 1;
      s.el.setBrushSize(1);
      await settle(2);
      const thin = await stroke.run(1, scope);
      metrics[tool] = thin.samples;
      metrics[tool + "Hash"] = thin.metrics.sha256;
    }
    Object.assign(metrics, await lines(s));
    s.el.setTool("pencil");
    await settle(2);
    const frames = await step.run(2, scope);
    metrics.step = frames.samples;
    metrics.stepGap = frames.metrics.maxGapMs;
    // Hide and restore the same layer before timing pan and shortcuts.
    const eye = s.el.shadowRoot.querySelector('[data-key$=":eye"]');
    if (!eye) throw new Error("Missing layer button");
    s.keys = [eye.dataset.key];
    metrics.visibility = (await layers.run(2, scope)).samples;
    s.i = 1;
    metrics.tools = (await tools.run(7, { ...scope, params })).samples;
    s.el.setTool("hand");
    workspace(s.el).viewport.setZoom(2);
    await settle(3);
    const pan = await rafDrag(s, { moves: 12, path: i => [960 + i * 4, 540 + i] });
    metrics.pan = pan.samples;
    metrics.panWork = pan.metrics.work;
    metrics.panInterval = pan.metrics.interval;
    return { samples, metrics };
  } finally {
    await stroke.teardown(scope);
  }
}

export async function run(n, ctx) {
  if (n !== 1) throw new Error("Use one milestone pass per page");
  const params = { lib: libUrl(import.meta.url, ctx.params), pointer: ctx.params.pointer };
  if (Number(ctx.params.linesOnly)) return edit(ctx, { ...params, linesOnly: true });
  const query = "?lib=" + encodeURIComponent(params.lib);
  const mount = await measure(await import("../load/mount-cold.mjs" + query), ctx, params);
  const { samples, metrics } = await edit(ctx, params);
  metrics.mount = mount.samples;
  const drag = await measure(move, ctx, { ...params, pattern: "masked", verify: 1, placement: 1 });
  metrics.move = drag.samples;
  metrics.gesture = drag.metrics.gesture;
  metrics.moveHash = drag.metrics.sha256;
  metrics.rotate = (await measure(selection, ctx, { ...params, op: "rotate", size: 512 })).samples;
  const host = await measure(clips, ctx, { ...params, frames: 512, clips: 128, positions: 31, pattern: "ordered" }, 3);
  metrics.install = host.samples;
  metrics.prune = host.metrics.prune;
  const project = await import("../load/project.mjs" + query);
  for (const op of ["save", "load"]) {
    metrics[op] = (await measure(project, ctx, { ...params, op, res: 512, layers: 2 })).samples;
  }
  return { samples, metrics };
}

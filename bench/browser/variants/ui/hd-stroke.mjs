// HD: continuous pencil strokes (120 moves, one per animation frame) over a full-coverage
// 1920x1080 or 3840x2160 document. Params: res, layers. Samples: ms per pointermove dispatch;
// metrics: rAF intervals, per-frame main-thread work, DOM writes. gap=<ms>: untimed idle before each
// stroke (render caches released after a pause, such as the below-active composite, rebuild during it).
import { setupHd, rafDrag } from "./_hd.mjs";
import { prepareMove, nextTask, untilPresented, workspace } from "./_editor.mjs";

export const meta = { description: "HD pencil stroke, rAF-paced moves" };
export async function setup(params, ctx) {
  await setupHd(import.meta.url, params, ctx, (s) => {
    const tool = params.tool === "shape" || params.tool === "eraser" ? params.tool : "pencil";
    s.el.setTool(tool);
    if (params.tool === "shape") workspace(s.el).editor.updateSettings({ shapeKind: "rect", shapeFilled: true });
    if (params.mirror) s.el.setToolOptions({ mirrorX: true });
    s.el.setBrushSize(Number(params.size ?? 4));
    // Historical builds fit the same drawing at different initial scales.
    if (params.zoom) workspace(s.el).viewport.setZoom(Number(params.zoom));
  });
  ctx.state.gap = Number(params.gap ?? 0);
  ctx.state.shape = params.tool === "shape";
  ctx.state.erase = params.tool === "eraser";
  ctx.state.mirror = !!params.mirror;
  ctx.state.shared = Number(params.shared);
  ctx.state.moves = Number(params.moves ?? (ctx.state.shape ? 12 : 120));
  ctx.state.size = Number(params.size ?? 4);
  ctx.state.metric = params.metric;
  ctx.state.probeCalls = Number(params.probeCalls);
  ctx.state.probeRelease = Number(params.probeRelease);
  ctx.state.releaseFrame = Number(params.releaseFrame);
  ctx.state.prepareMove = prepareMove(Number(params.samples ?? 1));
  if (Number(params.verify)) {
    const ed = workspace(ctx.state.el).editor;
    ctx.state.before = ed.doc.peekCel(ed.activeLayerId, ed.activeFrameId).data.slice();
  }
}
// Diagnostic only. Count work across the entire drag, including frame callbacks.
// Both methods live on the prototype, so deleting the wrappers restores dispatch.
function probeCalls(ed, metrics) {
  const doc = ed.doc;
  if (Object.hasOwn(doc, "layer") || Object.hasOwn(ed, "mirrored")) throw new Error("Unexpected own method");
  const { layer } = doc;
  const { mirrored } = ed;
  metrics.layerCalls ??= 0;
  metrics.mirrorLists ??= 0;
  doc.layer = function (id) {
    metrics.layerCalls++;
    return layer.call(this, id);
  };
  ed.mirrored = function (x, y) {
    metrics.mirrorLists++;
    return mirrored.call(this, x, y);
  };
  return () => {
    delete doc.layer;
    delete ed.mirrored;
  };
}
export async function run(n, ctx) {
  const s = ctx.state;
  const ed = workspace(s.el).editor;
  const read = (x, y) => ed.doc.peekCel(ed.activeLayerId, ed.activeFrameId).get(x, y);
  const out = { samples: [], metrics: { events: 0, interval: [], work: [], writes: [], down: [], up: [] } };
  if (s.before) {
    // Device rotation or changing browser chrome can alter client-space rounding.
    // Record geometry outside the timed drag so divergent hashes can be diagnosed.
    const { x, y, width, height } = s.canvas.getBoundingClientRect();
    out.metrics.stage = [innerWidth, innerHeight, devicePixelRatio, x, y, width, height, workspace(s.el).viewport.zoom];
  }
  for (let k = 0; k < n; k++) {
    s.el.setColor(k % 2 ? "#ff0044" : "#00cc66");
    if (s.gap) await new Promise((r) => setTimeout(r, s.gap));
    await nextTask();
    const path = s.shape
      ? (i) => [s.w * (0.2 + 0.5 * i / s.moves), s.h * (0.2 + 0.4 * i / s.moves)]
      : (i) => [Math.floor(s.w * (0.1 + 0.8 * i / s.moves)), Math.floor(s.h * (0.5 + 0.25 * Math.sin(i / 10 + k)))];
    const check = s.shape ? [[s.w / 2, s.h / 2]] : [path(Math.ceil(s.moves / 2)), path(s.moves)];
    if (!s.shape && s.size > 1) {
      const [x, y] = path(s.moves);
      check.push([x, y + Math.floor(s.size / 2)]);
    }
    if (!s.shape && s.mirror) check.push(...check.map(([x, y]) => [s.w - 1 - x, y]));
    const original = check.map(([x, y]) => read(x, y));
    const edits = ed.doc.history.size;
    // A sweep across the middle of the artwork with a wave, 1/160 of the width per move.
    const snapshot = s.shared ? ed.doc._sharedSnapshot({ committed: true }) : null;
    const painted = s.erase ? 0 : ed.primary;
    const checkCommit = () => {
      if (ed.doc.history.size !== edits + 1 || check.some(([x, y]) => read(x, y) !== painted)) {
        throw new Error("HD stroke missed a landmark");
      }
    };
    const afterRelease = s.releaseFrame ? (ms, fromMove, refresh, finalWork) => {
      checkCommit();
      (out.metrics.releaseFrame ??= []).push(ms);
      (out.metrics.lastMoveFrame ??= []).push(fromMove);
      (out.metrics.refresh ??= []).push(refresh);
      (out.metrics.finalWork ??= []).push(finalWork);
    } : undefined;
    let r, restore;
    // Split history work from input routing. Only instrument this drag's edit.
    const afterDown = s.probeRelease ? () => {
      const edit = ed.edit;
      if (!edit || Object.hasOwn(edit, "commit")) throw new Error("Unexpected edit during pointer down");
      const commit = edit.commit;
      edit.commit = function () {
        const t = performance.now();
        const changed = commit.call(this);
        (out.metrics.commit ??= []).push(performance.now() - t);
        if (!changed) throw new Error("Stroke did not commit");
        (out.metrics.undoBytes ??= []).push(ed.doc.history.retainedBytes);
        return changed;
      };
    } : undefined;
    try {
      if (s.probeCalls) restore = probeCalls(ed, out.metrics);
      r = await rafDrag(s, { moves: s.moves, path, prepareMove: s.prepareMove, afterDown, afterRelease });
    } finally {
      restore?.();
      snapshot?._releaseShared();
    }
    if (s.metric === "down") out.samples.push(r.metrics.down);
    else out.samples.push(...r.samples);
    out.metrics.events += r.metrics.events;
    for (const key of ["interval", "work", "writes"]) out.metrics[key].push(...r.metrics[key]);
    out.metrics.down.push(r.metrics.down);
    out.metrics.up.push(r.metrics.up);
    if (s.probeRelease) {
      if (out.metrics.commit?.length !== k + 1) throw new Error("Missing release timing");
      (out.metrics.routing ??= []).push(r.metrics.up - out.metrics.commit[k]);
    }
    out.metrics.renderer = r.metrics.renderer;
    if (r.metrics.profile) (out.metrics.profile ??= []).push(r.metrics.profile);
    checkCommit();
    if (s.before) {
      const hash = await crypto.subtle.digest("SHA-256", ed.doc.peekCel(ed.activeLayerId, ed.activeFrameId).data);
      (out.metrics.sha256 ??= []).push(Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, "0")).join(""));
    }
    // Warmup and every timed replay start with the same artwork. Painting the
    // warmup stroke again in the same color would measure a no-op.
    ed.undo();
    await untilPresented(s.el);
    if (ed.doc.history.size !== edits || check.some(([x, y], i) => read(x, y) !== original[i])) {
      throw new Error("HD stroke reset did not restore the cel");
    }
    if (s.before) {
      const restored = ed.doc.peekCel(ed.activeLayerId, ed.activeFrameId).data;
      if (s.before.some((word, i) => word !== restored[i])) throw new Error("HD undo changed native pixels");
    }
  }
  return out;
}
export async function teardown(ctx) {
  ctx.state.counter?.stop();
  ctx.state.el?.remove();
  await nextTask();
}

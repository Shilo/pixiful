// HD: continuous pencil strokes (120 moves, one per animation frame) over a full-coverage
// 1920x1080 or 3840x2160 document. Params: res, layers. Samples: ms per pointermove dispatch;
// metrics: rAF intervals, per-frame main-thread work, DOM writes. gap=<ms>: untimed idle before each
// stroke (render caches released after a pause, such as the below-active composite, rebuild during it).
import { setupHd, rafDrag } from "./_hd.mjs";
import { coalescedMove, nextTask, untilPresented, workspace } from "./_editor.mjs";

export const meta = { description: "HD pencil stroke, rAF-paced moves" };
export async function setup(params, ctx) {
  await setupHd(import.meta.url, params, ctx, (s) => {
    s.el.setTool(params.tool === "shape" ? "shape" : "pencil");
    if (params.tool === "shape") workspace(s.el).editor.updateSettings({ shapeKind: "rect", shapeFilled: true });
    s.el.setBrushSize(4);
  });
  ctx.state.gap = Number(params.gap ?? 0);
  ctx.state.shape = params.tool === "shape";
  ctx.state.shared = Number(params.shared);
  ctx.state.moves = Number(params.moves ?? (ctx.state.shape ? 12 : 120));
  ctx.state.metric = params.metric;
  ctx.state.dispatchMove = coalescedMove(Number(params.samples ?? 1));
}
export async function run(n, ctx) {
  const s = ctx.state;
  const ed = workspace(s.el).editor;
  const readInterior = () => ed.doc.peekCel(ed.activeLayerId, ed.activeFrameId).get(Math.floor(s.w / 2), Math.floor(s.h / 2));
  const out = { samples: [], metrics: { events: 0, interval: [], work: [], writes: [], down: [], up: [] } };
  for (let k = 0; k < n; k++) {
    s.el.setColor(k % 2 ? "#ff0044" : "#00cc66");
    if (s.gap) await new Promise((r) => setTimeout(r, s.gap));
    await nextTask();
    const original = s.shape ? readInterior() : 0;
    const edits = ed.doc.history.size;
    // A sweep across the middle of the artwork with a wave, 1/160 of the width per move.
    const snapshot = s.shared ? ed.doc._sharedSnapshot({ committed: true }) : null;
    let r;
    try {
      r = await rafDrag(s, s.shape ? {
        moves: s.moves,
        path: (i) => [s.w * (0.2 + 0.5 * i / s.moves), s.h * (0.2 + 0.4 * i / s.moves)],
        dispatchMove: s.dispatchMove,
      } : {
        moves: s.moves,
        path: (i) => [s.w * (0.1 + 0.8 * i / s.moves), s.h * (0.5 + 0.25 * Math.sin(i / 10 + k))],
        dispatchMove: s.dispatchMove,
      });
    } finally {
      snapshot?._releaseShared();
    }
    if (s.metric === "down") out.samples.push(r.metrics.down);
    else out.samples.push(...r.samples);
    out.metrics.events += r.metrics.events;
    for (const key of ["interval", "work", "writes"]) out.metrics[key].push(...r.metrics[key]);
    out.metrics.down.push(r.metrics.down);
    out.metrics.up.push(r.metrics.up);
    out.metrics.renderer = r.metrics.renderer;
    if (r.metrics.profile) (out.metrics.profile ??= []).push(r.metrics.profile);
    if (ed.doc.history.size !== edits + 1 || (s.shape && readInterior() === original)) throw new Error("HD stroke did not change the cel");
    // Warmup and every timed replay start with the same artwork. Painting the
    // warmup stroke again in the same color would measure a no-op.
    ed.undo();
    await untilPresented(s.el);
    if (ed.doc.history.size !== edits || (s.shape && readInterior() !== original)) throw new Error("HD stroke reset did not restore the cel");
  }
  return out;
}
export async function teardown(ctx) {
  ctx.state.counter?.stop();
  ctx.state.el?.remove();
  await nextTask();
}

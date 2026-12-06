// The real editor's render backends head to head (docs/research/stack-refactor/11-webgl2-backend.md).
// Pick the backend with a query on the variant name, e.g.
//   --variants "ui/vp-backend?renderer=canvas2d,ui/vp-backend?renderer=webgl2"
// It is set through the `pixiful-renderer` localStorage override before the editor mounts.
// Params: res (1080 | 2160), layers, op:
//   stroke   one pencil segment per animation frame (pointer moves over the existing image)
//   overlay  an overlay-only frame per animation frame (what an ants tick or hover costs)
//   pan      panBy 7 device px per animation frame
//   zoom     one zoom step in or out per animation frame
//   frame    next animation frame ('.'): time until the new frame is fully on screen
//   open     switch to another, already built HD document (adoptDocument, the path a re-inserted
//            element takes): time until it is fully on screen
// For the per-frame ops a sample is the main-thread work of one frame: from the start of a rAF
// callback registered before the viewport's to a task after that frame (input, the viewport draw,
// style, layout, paint record). GPU work runs asynchronously and shows only through the frame
// intervals (metrics.interval). For frame and open a sample is the wall time until no time-sliced
// recomposite is pending and one more frame was presented.
import { adoptHd, setupHd } from "./_hd.mjs";
import { docToClient, key, nextTask, pointer, settle, workspace } from "./_editor.mjs";

export const meta = { description: "Real editor: Canvas 2D vs WebGL 2 backend frames" };

const raf = () => new Promise((r) => requestAnimationFrame(r));

export async function setup(params, ctx) {
  const renderer = new URL(import.meta.url).searchParams.get("renderer") ?? "auto";
  localStorage.setItem("pixiful-renderer", renderer);
  const s = await setupHd(import.meta.url, params, ctx, (s) => {
    s.el.setTool("pencil");
    s.el.setBrushSize(4);
  });
  localStorage.removeItem("pixiful-renderer");
  s.vp = workspace(s.el).viewport;
  s.op = params.op ?? "stroke";
  s.res = Number(params.res ?? 1080);
  s.layers = Number(params.layers ?? 1);
  const got = s.el.shadowRoot.querySelector(".stage").dataset.renderer;
  if (renderer !== "auto" && got !== renderer) throw new Error(`asked for ${renderer}, editor uses ${got}`);
  ctx.state.renderer = got;
  if (s.op === "frame" && s.vp.editor.doc.frames.length < 2) throw new Error("op=frame needs frames>=2");
  if (s.op === "open") {
    // Two documents built up front, so a sample times the open, not building the pixels.
    const ws = workspace(s.el);
    s.docs = [ws.editor.doc];
    await adoptHd(s.el, { res: s.res, layers: s.layers, frames: Number(params.frames ?? 1) });
    s.docs.push(ws.editor.doc);
  }
}

/** Runs `apply(i)` at the start of `frames` consecutive animation frames; returns work per frame and intervals. */
async function rafLoop(frames, apply) {
  const work = [], interval = [];
  let last = 0;
  await new Promise((done) => {
    let i = 0;
    const cb = () => {
      const t = performance.now();
      if (last) interval.push(t - last);
      last = t;
      if (i >= frames) return done();
      requestAnimationFrame(cb);
      apply(i++);
      nextTask().then(() => work.push(performance.now() - t));
    };
    requestAnimationFrame(cb);
  });
  await nextTask();
  return { work, interval };
}

/** Wall time from `act()` until the picture is complete (no recomposite pending) and presented. */
async function untilShown(s, act) {
  const t = performance.now();
  await act();
  await raf();
  while (s.vp.source.busy) await raf();
  await raf();
  return performance.now() - t;
}

export async function run(n, ctx) {
  const s = ctx.state;
  const out = { samples: [], metrics: { interval: [] } };
  for (let k = 0; k < n; k++) {
    if (s.op === "frame") {
      out.samples.push(await untilShown(s, () => key(s.canvas, ".")));
      continue;
    }
    if (s.op === "open") {
      const doc = s.docs[++s.i % 2];
      out.samples.push(await untilShown(s, () => workspace(s.el).adoptDocument(doc, "HD")));
      continue;
    }
    let apply;
    if (s.op === "stroke") {
      const pts = Array.from({ length: 61 }, (_, i) => docToClient(s.el, s.w * (0.1 + (0.8 * i) / 60), s.h * (0.5 + 0.25 * Math.sin(i / 10 + k))));
      pointer(s.canvas, "pointerdown", pts[0].x, pts[0].y, 1);
      apply = (i) => pointer(s.canvas, "pointermove", pts[i + 1].x, pts[i + 1].y, 1);
      const r = await rafLoop(60, apply);
      pointer(s.canvas, "pointerup", pts[60].x, pts[60].y, 0);
      out.samples.push(...r.work);
      out.metrics.interval.push(...r.interval);
      await settle(2);
      continue;
    }
    if (s.op === "overlay") apply = () => s.vp.request();
    else if (s.op === "pan") apply = (i) => s.vp.panBy(i % 2 ? -7 : 7, 0);
    else if (s.op === "zoom") apply = (i) => s.vp.zoomStep(i % 2 ? -1 : 1);
    else throw new Error(`unknown op ${s.op}`);
    const r = await rafLoop(60, apply);
    out.samples.push(...r.work);
    out.metrics.interval.push(...r.interval);
  }
  return out;
}

export async function teardown(ctx) {
  ctx.state.counter?.stop();
  ctx.state.el?.remove();
  await nextTask();
}

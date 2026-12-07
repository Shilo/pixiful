// HD: pan with the Hand tool, one pointer move per animation frame, over a full-coverage
// 1920x1080 or 3840x2160 document at 2x zoom. Same metrics as hd-stroke.
import { setupHd, rafDrag } from "./_hd.mjs";
import { key, nextTask, settle } from "./_editor.mjs";

export const meta = { description: "HD pan (hand tool drag), rAF-paced moves" };
export async function setup(params, ctx) {
  await setupHd(import.meta.url, params, ctx, async (s) => {
    s.el.setTool("hand");
    // Zoom in from fit so panning moves a large, partly off-screen image.
    for (let i = 0; i < Number(params.zoomSteps ?? 3); i++) key(s.canvas, "+");
    await settle(2);
  });
}
export async function run(n, ctx) {
  const s = ctx.state;
  const out = { samples: [], metrics: { events: 0, interval: [], work: [], writes: [] } };
  for (let k = 0; k < n; k++) {
    // Back and forth in client space; path() is in document pixels around the view center.
    const c = s.el.ws.viewport.toDoc(innerWidth / 2, innerHeight / 2);
    const step = (8 / s.el.ws.viewport.cssZoom) * (k % 2 ? -1 : 1);
    const r = await rafDrag(s, { moves: 120, path: (i) => [c.x + step * i, c.y + step * 0.3 * i] });
    out.samples.push(...r.samples);
    out.metrics.events += r.metrics.events;
    for (const key2 of ["interval", "work", "writes"]) out.metrics[key2].push(...r.metrics[key2]);
    out.metrics.renderer = r.metrics.renderer;
  }
  await nextTask();
  return out;
}
export async function teardown(ctx) {
  ctx.state.counter?.stop();
  ctx.state.el?.remove();
  await nextTask();
}

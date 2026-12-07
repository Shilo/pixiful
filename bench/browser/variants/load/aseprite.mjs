// L6: Aseprite open and save. Params: op = open | save, res (default 1080), layers (default 4),
// metric = time | gap (save only; default time).
//   save  sample = el.exportImage({ format: "aseprite" }) on a full-coverage document (time), or the
//         longest animation-frame interval while it runs (gap: how long input and painting were blocked).
//   open  sample = el.open(file.aseprite) until presented. The file is written in setup by the
//         build under test from the same document.
import { adoptFilled, dims, layerCount, loadLib, libUrl, mountBlank, settle, untilPresented } from "./_load.mjs";

export const meta = { description: "Aseprite open (to first frame) or save" };

export async function setup(params, ctx) {
  await loadLib(libUrl(import.meta.url));
  const [w, h] = dims(params);
  const layers = layerCount(params, 4);
  const el = (ctx.state.el = await mountBlank(ctx.root));
  ctx.state.op = String(params.op ?? "open");
  ctx.state.metric = String(params.metric ?? "time");
  ctx.state.size = [w, h, layers];
  ctx.state.loafs = [];
  try {
    new PerformanceObserver((l) => ctx.state.loafs.push(...l.getEntries())).observe({ type: "long-animation-frame" });
  } catch {
    // Not supported in this browser.
  }
  await adoptFilled(el, w, h, layers);
  if (ctx.state.op === "open") {
    const blob = await el.exportImage({ format: "aseprite" });
    ctx.state.file = new File([blob], "fixture.aseprite", { type: "application/x-aseprite" });
  }
}

export async function run(n, ctx) {
  const { el, op, file, size, metric } = ctx.state;
  const samples = [];
  const metrics = { bytes: 0, timeMs: [], maxGapMs: [] };
  for (let i = 0; i < n; i++) {
    if (op === "save") {
      const gaps = [];
      let last = 0;
      let stop = false;
      const loop = () => {
        const t = performance.now();
        if (last) gaps.push(t - last);
        last = t;
        if (!stop) requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
      await new Promise((r) => requestAnimationFrame(r));
      const t0 = performance.now();
      const blob = await el.exportImage({ format: "aseprite" });
      const time = performance.now() - t0;
      await new Promise((r) => requestAnimationFrame(r));
      stop = true;
      const maxGap = Math.max(...gaps);
      // Long animation frames during the save, with the scripts that ran longest (Chromium only).
      const lo = (ctx.state.loafs ?? []).splice(0).filter((e) => e.startTime + e.duration >= t0);
      (metrics.loaf ??= []).push(lo.map((e) => `${Math.round(e.startTime - t0)}+${Math.round(e.duration)} ${(e.scripts ?? []).filter((x) => x.duration > 5)
        .map((x) => `${x.invoker || x.invokerType}@${String(x.sourceURL).split("/").pop()}:${x.sourceFunctionName} ${Math.round(x.duration)}`).join("; ")}`));
      metrics.timeMs.push(time);
      metrics.maxGapMs.push(maxGap);
      samples.push(metric === "gap" ? maxGap : time);
      metrics.bytes = blob.size;
      await settle(1);
    } else {
      await el.newDocument(8, 8);
      await settle(2);
      const t0 = performance.now();
      await el.open(file);
      await untilPresented(el);
      samples.push(performance.now() - t0);
      const d = el.ws.editor.doc;
      if (d.width !== size[0] || d.height !== size[1] || d.layers.length !== size[2]) throw new Error("Opened the wrong document");
      metrics.bytes = file.size;
    }
  }
  return { samples, metrics };
}

export async function teardown(ctx) {
  ctx.state.el?.remove();
}

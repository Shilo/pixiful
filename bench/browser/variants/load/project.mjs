// L5: project save (serialize) and load (parse) through the public element API.
// Params: op = save | load, res = 512 (512x512) | 1080 | 2160, layers (default 4).
//   save  sample = el.getProject() resolving to the project Blob (what a host or Save writes),
//         on a full-coverage document handed to the workspace directly. metrics.textMs is the
//         Blob.text() that follows (the standalone app's autosave reads the text).
//   load  sample = el.loadProject(text) until the document is presented; the project text is
//         written by _load.mjs (independent of the build under test), so both builds parse the same input.
import { adoptFilled, dims, layerCount, loadLib, libUrl, mountBlank, projectText, settle, untilPresented } from "./_load.mjs";

export const meta = { description: "Project save (getProject) or load (loadProject) to first frame" };

export async function setup(params, ctx) {
  const { lib } = await loadLib(libUrl(import.meta.url));
  const [w, h] = dims(params);
  const layers = layerCount(params, 4);
  const el = (ctx.state.el = await mountBlank(ctx.root, {}, lib.DEFAULT_TAG));
  ctx.state.op = String(params.op ?? "save");
  ctx.state.size = [w, h, layers];
  if (ctx.state.op === "save") await adoptFilled(el, w, h, layers);
  else ctx.state.text = await projectText(w, h, layers);
}

export async function run(n, ctx) {
  const { el, op, text, size } = ctx.state;
  const samples = [];
  const metrics = { textMs: [], bytes: 0 };
  for (let i = 0; i < n; i++) {
    if (op === "save") {
      const t0 = performance.now();
      const blob = await el.getProject();
      samples.push(performance.now() - t0);
      const t1 = performance.now();
      const s = await blob.text();
      metrics.textMs.push(performance.now() - t1);
      metrics.bytes = s.length;
      if (!s.startsWith("{")) throw new Error("getProject did not return JSON");
      await settle(1);
    } else {
      await el.newDocument(8, 8);
      await settle(2);
      const t0 = performance.now();
      await el.loadProject(text);
      await untilPresented(el);
      samples.push(performance.now() - t0);
      const d = el.ws.editor.doc;
      if (d.width !== size[0] || d.height !== size[1] || d.layers.length !== size[2]) throw new Error("Loaded the wrong document");
      metrics.bytes = text.length;
    }
  }
  return { samples, metrics };
}

export async function teardown(ctx) {
  ctx.state.el?.remove();
}

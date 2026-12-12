// Measure the first public project request after a real edit. Importing
// pixiful/core to generate a fixture would warm the codec before its first use.
import { click, libUrl, untilPresented, usePointer } from "./_load.mjs";
import { mountEditor } from "../ui/_editor.mjs";

export async function setup(params, ctx) {
  usePointer(params);
  const lib = await import(libUrl(import.meta.url));
  lib.definePixelEditor();
  const el = await mountEditor(lib, ctx.root, { options: { width: 64, height: 64 } });
  ctx.state.el = el;
  click(el, 1, 1);
  await untilPresented(el);
  if (!el.dirty) throw new Error("The fixture stroke did not commit");
}

export async function run(iterations, ctx) {
  if (iterations !== 1 || ctx.state.used) throw new Error("Use one iteration, one trial and no warmup");
  ctx.state.used = true;
  const start = performance.now();
  const file = await ctx.state.el.getProject();
  const elapsed = performance.now() - start;
  const project = JSON.parse(await file.text());
  if (project.width !== 64 || project.height !== 64 || !project.cels[0]?.data) {
    throw new Error("Missing saved artwork");
  }
  return { samples: [elapsed], metrics: { fileBytes: file.size } };
}

export function teardown(ctx) {
  ctx.state.el.remove();
}

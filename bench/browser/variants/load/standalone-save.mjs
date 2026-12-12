// The fixture, post-load presentation and first Save warmup are outside measured trials.
// The app runs its normal Save on a committed drawing, with no edit-triggered autosave competing.
import { appUrl, clearRecovery, dims, iframe, layerCount, projectText, settle, until, untilPresented } from "./_load.mjs";

export const meta = { description: "Write the standalone app's selected file format via its Save command" };

export async function setup(params, ctx) {
  const format = params.format ?? "pixiful";
  const mime = { pixiful: "application/json", aseprite: "application/x-aseprite" }[format];
  if (!mime) throw new Error(`Unknown Save format ${format}`);
  const [width, height] = dims(params);
  const project = await projectText(width, height, layerCount(params, 1));
  await clearRecovery();
  const f = iframe(ctx.root, appUrl(import.meta.url));
  ctx.state.f = f;
  const el = await until(() => f.contentDocument?.body?.classList.contains("ready") && f.contentDocument.querySelector("pixiful-editor"));
  const win = f.contentWindow;
  const sink = win.__pixifulSaveSink;
  if (!sink) throw new Error("The Save picker mock must be installed by the load-standalone-save scenario " + win.location.href);
  sink.format = format;
  await el.loadProject(project);
  await untilPresented(el);
  await settle(3);
  Object.assign(ctx.state, { el, win, sink, mime });
}

export async function run(iterations, ctx) {
  const { el, win, sink, mime } = ctx.state;
  const samples = [];
  const writeMs = [];
  for (let i = 0; i < iterations; i++) {
    const { writes, closes } = sink;
    const start = win.performance.now();
    const saved = await el.save();
    const end = win.performance.now();
    if (!saved || sink.picks !== 1 || sink.writes !== writes + 1 || sink.closes !== closes + 1 || sink.mime !== mime || !sink.bytes) {
      throw new Error(`Standalone Save did not write and close a ${mime} file`);
    }
    samples.push(end - start);
    writeMs.push(sink.writtenAt - start);
  }
  return { samples, metrics: { writeMs, fileBytes: sink.bytes } };
}

export async function teardown(ctx) {
  ctx.state.f?.remove();
  await clearRecovery();
}

import {
  libUrl,
  loadLib,
  makeProject,
  mountEditor,
  nextFrame,
  nextTask,
  settle,
  untilPresented,
  workspace,
} from "./_editor.mjs";

export async function setup(params, ctx) {
  const { lib, core } = await loadLib(libUrl(import.meta.url, params));
  const project = await makeProject(core, { size: 128, layers: 4, frames: 16 });
  const el = await mountEditor(lib, ctx.root, { project });
  workspace(el).setPanelEnabled("layers", true);
  await settle();
  ctx.state.el = el;
}

export async function run(n, ctx) {
  const { el } = ctx.state;
  const ws = workspace(el);
  const ed = ws.editor;
  const controller = await el.getController();
  const samples = [],
    interval = [],
    locale = [],
    switched = [];
  for (let i = 0; i < n; i++) {
    const lang = el.locale === "de" ? "en" : "de";
    const start = performance.now();
    if (!(await el.setLocale(lang)) || el.locale !== lang) throw new Error("Catalog not applied");
    locale.push(performance.now() - start);
    ed.setOnionSkin(true);
    ed.stepFrame(1);
    await untilPresented(el);
    if (!ed.onionSkin || ed.onionNeighbours().length < 1) throw new Error("Missing onion neighbor");
    controller.play();
    let last = await nextFrame();
    const first = last,
      seen = new Set(),
      initialCount = interval.length;
    while (last - first < 1200) {
      const t = await nextFrame();
      interval.push(t - last);
      last = t;
      if (ed.playFrameId) seen.add(ed.playFrameId);
    }
    controller.pause();
    await untilPresented(el);
    if (seen.size < 3 || ed.playFrameId !== null || !ed.onionSkin) throw new Error("Playback did not advance and pause");
    switched.push(seen.size);
    samples.push((last - first) / (interval.length - initialCount));
  }
  return { samples, metrics: { interval, locale, switched } };
}

export async function teardown(ctx) {
  ctx.state.el?.remove();
  await nextTask();
}

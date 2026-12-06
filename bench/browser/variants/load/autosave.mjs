// L7: the standalone app's IndexedDB autosave of a large project, and whether it blocks input.
// Setup loads the built app (dist-app or ?app=) in a same-origin iframe with an empty recovery
// database and opens a full-coverage project (res, layers) through el.loadProject. Each sample
// makes one pencil click; the app schedules its recovery write, serializes the project and stores
// it. IDBObjectStore.put is wrapped to see the record "current" commit.
// Params: res (default 2160), layers (default 1), metric = latency | gap.
//   latency  sample = click -> recovery transaction committed (includes the app's debounce)
//   gap      sample = longest animation-frame interval in the iframe during that window: how long
//            input and painting were blocked (a 60 Hz idle frame is 16.7 ms)
// metrics: latencyMs, maxGapMs, framesOver50 (intervals over 50 ms), projectChars.
import { appUrl, clearRecovery, click, dims, layerCount, frameIn, iframe, projectText, settle, taskIn, until, untilPresented } from "./_load.mjs";

export const meta = { description: "Standalone app autosave of a large project: latency and input blocking" };

export async function setup(params, ctx) {
  const [w, h] = dims({ res: params.res ?? 2160 });
  const layers = layerCount(params, 1);
  const text = await projectText(w, h, layers);
  await clearRecovery();
  const f = iframe(ctx.root, `${new URL(appUrl(import.meta.url), location.href).href}?autosave=${ctx.round}`);
  const el = await until(() => f.contentDocument?.querySelector("pixiful-editor"));
  await el.ready;
  const win = f.contentWindow;
  const commits = [];
  const put = win.IDBObjectStore.prototype.put;
  win.IDBObjectStore.prototype.put = function (value, key) {
    const req = put.call(this, value, key);
    if (key === "current" && value && typeof value.project === "string") {
      const entry = { putAt: performance.now(), chars: value.project.length, committedAt: 0 };
      this.transaction.addEventListener("complete", () => {
        entry.committedAt = performance.now();
        commits.push(entry);
      });
    }
    return req;
  };
  await el.loadProject(text);
  await untilPresented(el);
  await settle(3);
  Object.assign(ctx.state, { f, el, win, commits, metric: String(params.metric ?? "latency"), x: 0 });
}

export async function run(n, ctx) {
  const s = ctx.state;
  const samples = [];
  const metrics = { latencyMs: [], maxGapMs: [], framesOver50: [], projectChars: 0 };
  for (let i = 0; i < n; i++) {
    s.commits.length = 0;
    const gaps = [];
    let last = 0;
    let stop = false;
    const loop = () => {
      const t = performance.now();
      if (last) gaps.push(t - last);
      last = t;
      if (!stop) s.win.requestAnimationFrame(loop);
    };
    s.win.requestAnimationFrame(loop);
    await frameIn(s.win);
    const t0 = performance.now();
    click(s.el, (s.x++ % 64) + 4, 4);
    const c = await until(() => s.commits.find((e) => e.committedAt), s.win, 600_000);
    const latency = c.committedAt - t0;
    await frameIn(s.win);
    stop = true;
    await taskIn(s.win);
    const maxGap = Math.max(...gaps);
    metrics.latencyMs.push(latency);
    metrics.maxGapMs.push(maxGap);
    metrics.framesOver50.push(gaps.filter((g) => g > 50).length);
    metrics.projectChars = c.chars;
    samples.push(s.metric === "gap" ? maxGap : latency);
    if (!s.el.dirty) throw new Error("The click did not dirty the document");
    await settle(3);
  }
  return { samples, metrics };
}

export async function teardown(ctx) {
  ctx.state.f?.remove();
  await clearRecovery();
}

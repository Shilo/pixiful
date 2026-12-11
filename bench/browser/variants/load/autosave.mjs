// L7: the standalone app's IndexedDB autosave of a large project, and whether it blocks input.
// Setup loads the built app (dist-app or ?app=) in a same-origin iframe with an empty recovery
// database and opens a full-coverage project (res, layers) through el.loadProject. Each sample
// makes one pencil click; the app schedules its recovery write, serializes the project and stores
// it. IDBObjectStore.put is wrapped to see the draft project commit; builds that store from the
// recovery worker are seen through its reply, which it sends once the transaction has committed.
// Params: res (default 2160), layers (default 1), metric = latency | gap.
//   latency  sample = click -> recovery transaction committed (includes the app's debounce)
//   gap      sample = longest animation-frame interval in the iframe during that window: how long
//            input and painting were blocked (a 60 Hz idle frame is 16.7 ms)
// metrics: latencyMs, maxGapMs, framesOver50 (intervals over 50 ms), projectChars, loaf (long animation
// frames in the window: start+duration ms from the click, scripts over 5 ms).
import { appUrl, clearRecovery, click, dims, layerCount, frameIn, iframe, projectText, settle, taskIn, toParentClock, until, untilPresented } from "./_load.mjs";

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
    const project = this.transaction.db.name === "pixiful-recovery" && this.name === "projects" ? value
      : key === "current" ? value?.project : undefined;
    if (typeof project === "string") {
      const entry = { putAt: performance.now(), chars: project.length, committedAt: 0 };
      this.transaction.addEventListener("complete", () => {
        entry.committedAt = performance.now();
        commits.push(entry);
      });
    }
    return req;
  };
  // Builds that store from the recovery worker (app/recovery-writer.ts): its reply follows the commit.
  const NativeWorker = win.Worker;
  win.Worker = class extends NativeWorker {
    constructor(url, opts) {
      super(url, opts);
      if (opts?.name !== "pixiful-recovery") return;
      const putAt = performance.now();
      this.addEventListener("message", (e) => {
        if (e.data?.ok && typeof e.data.chars === "number") commits.push({ putAt, chars: e.data.chars, committedAt: performance.now() });
      });
    }
  };
  const loafs = [];
  try {
    // Reported to the top-level page (same event loop as the iframe), not to the iframe.
    new PerformanceObserver((l) => loafs.push(...l.getEntries())).observe({ type: "long-animation-frame" });
  } catch {
    // Not supported in this browser.
  }
  ctx.state.loafs = loafs;
  await el.loadProject(text);
  await untilPresented(el);
  await settle(3);
  Object.assign(ctx.state, { f, el, win, commits, loafs: ctx.state.loafs, metric: String(params.metric ?? "latency"), x: 0 });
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
    // Long animation frames in the window, with the scripts that ran longest (Chromium only).
    const lo = (s.loafs ?? []).splice(0).filter((e) => e.startTime + e.duration >= t0);
    (metrics.loaf ??= []).push(lo.map((e) => `${Math.round(e.startTime - t0)}+${Math.round(e.duration)} ${(e.scripts ?? []).filter((x) => x.duration > 5)
      .map((x) => `${x.invoker || x.invokerType}@${String(x.sourceURL).split("/").pop()}:${x.sourceFunctionName} ${Math.round(x.duration)}`).join("; ")}`));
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

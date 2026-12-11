// L7: the standalone app's IndexedDB autosave of a large project, and whether it blocks input.
// Setup loads the built app (dist-app or ?app=) in a same-origin iframe with an empty recovery
// database and opens a full-coverage project (res, layers) through el.loadProject. Each sample
// makes one pencil click; the app schedules its recovery write, serializes the project and stores
// it. IDBObjectStore.put is wrapped to see the record "current" commit; builds that store from the
// recovery worker are seen through its reply, which it sends once the transaction has committed.
// Params: res (default 2160), layers (default 1), metric = latency | gap, edits (default 1).
// Several edits, spaced by editInterval (default 375 ms), exercise drawing while a save runs.
//   latency  sample = last click -> its recovery transaction committed (includes the debounce)
//   gap      sample = longest animation-frame interval in the iframe during that window: how long
//            input and painting were blocked (a 60 Hz idle frame is 16.7 ms)
// metrics: latencyMs, maxGapMs, framesOver50 (intervals over 50 ms), projectChars, loaf (long animation
// frames in the window: start+duration ms from the click, scripts over 5 ms).
import { appUrl, clearRecovery, click, dims, layerCount, frameIn, iframe, projectText, settle, taskIn, until, untilPresented, usePointer } from "./_load.mjs";

export const meta = { description: "Standalone app autosave of a large project: latency and input blocking" };

export async function setup(params, ctx) {
  usePointer(params);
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
      const entry = { seq: value.seq, chars: value.project.length, committedAt: 0 };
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
    requests = new Map();

    constructor(url, opts) {
      super(url, opts);
      this.tracksRecovery = opts?.name === "pixiful-recovery";
      if (!this.tracksRecovery) return;
      this.addEventListener("message", (e) => {
        const seq = this.requests.get(e.data?.id);
        this.requests.delete(e.data?.id);
        if (e.data?.ok && typeof e.data.chars === "number") commits.push({ seq, chars: e.data.chars, committedAt: performance.now() });
      });
    }

    postMessage(message, ...options) {
      if (this.tracksRecovery && message.record) this.requests.set(message.id, message.record.seq);
      return super.postMessage(message, ...options);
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
  Object.assign(ctx.state, {
    f, el, win, commits, loafs, metric: String(params.metric ?? "latency"),
    edits: Number(params.edits ?? 1), interval: Number(params.editInterval ?? 375), seq: 0, x: 0,
  });
}

export async function run(n, ctx) {
  const s = ctx.state;
  const samples = [];
  const metrics = { latencyMs: [], maxGapMs: [], framesOver50: [], commits: [], projectChars: 0 };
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
    let lastEdit = t0;
    for (let edit = 0; edit < s.edits; edit++) {
      lastEdit = performance.now();
      click(s.el, (s.x++ % (s.el.info.width - 8)) + 4, 4);
      s.seq++;
      if (edit + 1 < s.edits) await new Promise((resolve) => s.win.setTimeout(resolve, s.interval));
    }
    const c = await until(() => s.commits.find((e) => e.committedAt && (s.edits === 1 || e.seq >= s.seq)), s.win, 60_000);
    const latency = c.committedAt - lastEdit;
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
    metrics.commits.push(s.commits.length);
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

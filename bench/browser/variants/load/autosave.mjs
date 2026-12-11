// L7: the standalone app's IndexedDB autosave of a large project, and whether it blocks input.
// Setup loads the built app (dist-app or ?app=) in a same-origin iframe with an empty recovery
// database and opens a full-coverage project (res, layers) through el.loadProject. Each sample
// makes one or more pencil clicks and waits for the final revision to commit. Page writes are
// observed via IndexedDB, and worker writes via the reply sent after the transaction commits.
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
  const win = f.contentWindow;
  const commits = [];
  const trace = Number(params.trace) ? [] : null;
  const pendingDrafts = new WeakMap();
  const put = win.IDBObjectStore.prototype.put;
  win.IDBObjectStore.prototype.put = function (value, key) {
    const req = put.apply(this, arguments);
    const tx = this.transaction;
    let draft;
    let project;
    if (tx.db.name === "pixiful-recovery") {
      if (this.name === "heads" && value?.draft?.kind === "drawing") {
        pendingDrafts.set(tx, { key, draft: value.draft });
      } else if (this.name === "projects") {
        const pending = pendingDrafts.get(tx);
        if (pending && pending.key === key) {
          draft = pending.draft;
          project = value;
        }
      }
    } else if (tx.db.name === "pixel-editor" && this.name === "autosave" && key === "current") {
      draft = value;
      project = value?.project;
    }
    if (Number.isSafeInteger(draft?.seq) && typeof project === "string") {
      const { docId, seq } = draft;
      const chars = project.length;
      tx.addEventListener("complete", () => commits.push({ docId, seq, chars, committedAt: performance.now() }));
    }
    return req;
  };
  // Observe requests on workers that the app already started as well as new workers.
  const NativeWorker = win.Worker;
  const pendingWorkers = new WeakMap();
  const postMessage = NativeWorker.prototype.postMessage;
  NativeWorker.prototype.postMessage = function (message) {
    const isStore = Number.isSafeInteger(message?.record?.seq) &&
      message.record.project != null && message.record.kind !== "backup";
    const op = isStore ? "store" : trace && message?.op;
    if (op) {
      let requests = pendingWorkers.get(this);
      if (!requests) {
        requests = new Map();
        pendingWorkers.set(this, requests);
        this.addEventListener("message", ({ data }) => {
          const request = requests.get(data?.id);
          if (!request) return;
          requests.delete(data.id);
          const t = performance.now();
          if (trace) trace.push({ name: request.op + ":reply", t, id: data.id, seq: request.seq, ok: data.ok,
            bytes: data.bytes?.byteLength, worker: data.workerProbe });
          if (request.op === "store" && data.ok && typeof data.chars === "number") {
            commits.push({ docId: request.docId, seq: request.seq, chars: data.chars, committedAt: t });
          }
        });
      }
      const { docId, seq } = message.record ?? {};
      requests.set(message.id, { docId, seq, op });
      if (trace) trace.push({ name: op + ":send", t: performance.now(), id: message.id, seq,
        bytes: message.bytes?.byteLength ?? message.record?.project?.size });
    }
    return postMessage.apply(this, arguments);
  };
  const probeWorkers = trace && Number(params.probeWorkers);
  if (probeWorkers) win.Worker = class extends NativeWorker {
    constructor(url, opts) {
      const bootstrap = opts?.name === "pixiful-recovery" && win.URL.createObjectURL(new win.Blob([
        "await (" + instrumentWorker.toString() + ")(" + JSON.stringify(String(url)) + ")",
      ], { type: "text/javascript" }));
      super(bootstrap || url, opts);
      if (bootstrap) this.addEventListener("message", ({ data }) => {
        if (data?.workerProbeReady) win.URL.revokeObjectURL(bootstrap);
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
  await el.ready;
  await el.loadProject(text);
  await untilPresented(el);
  await settle(3);
  const doc = el.ws.editor.doc;
  if (trace) installTrace(el, win, doc, trace);
  Object.assign(ctx.state, {
    f, el, win, doc, commits, trace, probeWorkers, loafs, metric: String(params.metric ?? "latency"),
    edits: Number(params.edits ?? 1), interval: Number(params.editInterval ?? 375), seq: 0, x: 0,
  });
}

export async function run(n, ctx) {
  const s = ctx.state;
  const samples = [];
  const metrics = { latencyMs: [], maxGapMs: [], framesOver50: [], commits: [], projectChars: 0 };
  for (let i = 0; i < n; i++) {
    s.commits.length = 0;
    if (s.trace) s.trace.length = 0;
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
      const revision = s.doc.history.revision;
      click(s.el, (s.x++ % (s.el.info.width - 8)) + 4, 4);
      if (s.doc.history.revision === revision) throw new Error("Pencil input made no history entry");
      lastEdit = performance.now();
      s.seq++;
      s.trace?.push({ name: "edit", t: lastEdit, seq: s.seq });
      if (edit + 1 < s.edits) await new Promise((resolve) => s.win.setTimeout(resolve, s.interval));
    }
    const c = await until(() => s.commits.find((e) => e.committedAt && e.seq === s.seq), s.win, 60_000);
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
    if (s.probeWorkers && (!s.trace.some((entry) => entry.name === "store:reply" && entry.worker) ||
        !s.trace.some((entry) => entry.name === "deflate:reply" && entry.ok))) {
      throw new Error("Missing recovery or compression worker timing; probe may have changed the worker path");
    }
    if (s.trace) (metrics.trace ??= []).push(s.trace.map(({ t, ...entry }) => ({ ...entry, msFromFirstEdit: t - t0 })));
    samples.push(s.metric === "gap" ? maxGap : latency);
    if (!s.el.dirty) throw new Error("The click did not dirty the document");
    await settle(3);
  }
  return { samples, metrics };
}

// Runs only inside disposable diagnostic workers. The imported build still
// handles the real request, transaction, error and reply.
async function instrumentWorker(url) {
  const time = () => performance.timeOrigin + performance.now();
  let active;
  const record = (name, start, request = active) => {
    if (request) request.stages.push({ name, start, duration: time() - start });
  };
  const text = Blob.prototype.text;
  Blob.prototype.text = async function (...args) {
    const request = active, start = time();
    try {
      return await text.apply(this, args);
    } finally {
      record("blob:text", start, request);
    }
  };
  const open = IDBFactory.prototype.open;
  IDBFactory.prototype.open = function (...args) {
    const request = active, start = time();
    const result = open.apply(this, args);
    result.addEventListener("success", () => record("idb:open", start, request), { once: true });
    return result;
  };
  const tx = IDBDatabase.prototype.transaction;
  IDBDatabase.prototype.transaction = function (...args) {
    const request = active, start = time();
    const result = tx.apply(this, args);
    result.addEventListener("complete", () => record("idb:" + result.mode, start, request), { once: true });
    return result;
  };
  const post = self.postMessage.bind(self);
  self.postMessage = (message, transfer) => {
    if (active && message?.id === active.id) {
      active.replied = time();
      message = { ...message, workerProbe: active };
    }
    post(message, transfer ?? []);
  };
  const queued = [];
  const queue = (event) => queued.push(event);
  self.addEventListener("message", queue);
  await import(url);
  self.removeEventListener("message", queue);
  const receive = self.onmessage;
  self.onmessage = async (event) => {
    const request = { id: event.data.id, received: time(), stages: [] };
    active = request;
    try {
      await receive.call(self, event);
    } finally {
      if (active === request) active = undefined;
    }
  };
  post({ workerProbeReady: true });
  for (const event of queued) void self.onmessage(event);
}

function installTrace(el, win, doc, trace) {
  const timeout = win.setTimeout;
  win.setTimeout = function (fn, delay, ...args) {
    if (delay !== 250 || typeof fn !== "function") return timeout.call(this, fn, delay, ...args);
    trace.push({ name: "debounce:arm", t: performance.now() });
    return timeout.call(this, (...values) => {
      trace.push({ name: "debounce:fire", t: performance.now() });
      fn(...values);
    }, delay, ...args);
  };
  const snapshot = doc._sharedSnapshot;
  doc._sharedSnapshot = function (...args) {
    trace.push({ name: "snapshot:begin", t: performance.now() });
    try {
      return snapshot.apply(this, args);
    } finally {
      trace.push({ name: "snapshot:end", t: performance.now() });
    }
  };
  const getProject = el.getProject;
  el.getProject = async function (...args) {
    trace.push({ name: "project:begin", t: performance.now() });
    try {
      return await getProject.apply(this, args);
    } finally {
      trace.push({ name: "project:end", t: performance.now() });
    }
  };
}

export async function teardown(ctx) {
  ctx.state.f?.remove();
  await clearRecovery();
}

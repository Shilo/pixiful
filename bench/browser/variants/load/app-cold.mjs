// L1: cold start of the standalone app to the first pencil input.
// Each sample loads the built app (dist-app, or ?app=<url>) in a new same-origin iframe, with the
// recovery database deleted first; with --network reference the HTTP cache is disabled and every
// request pays the budget's connection. The service worker does not register inside an iframe
// (app/pwa.ts requires the top window), which is also true of a first visit until it activates.
// sample = navigation start of the iframe to the end of the frame after a pencil click on the
// default document (the click must make the document dirty).
// metrics: readyMs (editor ready), entryMs (main entry script response end), mountChunkMs
// (editor chunk response end), requests (resource entries).
import { appUrl, clearRecovery, click, dims, frameIn, iframe, projectText, removeFrame, rendererOf, taskIn, toParentClock, until, usePointer } from "./_load.mjs";

export const meta = { description: "Standalone app cold start to first pencil input" };

export async function setup(params, ctx) {
  usePointer(params);
  ctx.state.url = new URL(appUrl(import.meta.url), location.href).href;
  if (params.previous) {
    const [width, height] = dims({ res: params.previous });
    ctx.state.previousProject = await projectText(width, height, 1);
  }
}

export function seedDraft(project) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("pixiful-recovery", 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore("heads").createIndex("savedAt", "draft.savedAt");
      request.result.createObjectStore("projects");
      request.result.createObjectStore("legacy");
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const transaction = db.transaction(["heads", "projects"], "readwrite");
      const docId = "bench-previous";
      const draft = { docId, writeId: "bench-revision", title: "Previous drawing", savedAt: 1, seq: 1, kind: "drawing", needsFileSave: true };
      transaction.objectStore("heads").put({ owner: null, cleanThrough: -1, draft }, docId);
      transaction.objectStore("projects").put(project, docId);
      transaction.oncomplete = () => { db.close(); resolve(); };
      transaction.onabort = () => { db.close(); reject(transaction.error); };
    };
  });
}

async function once(ctx, i) {
  await clearRecovery();
  if (ctx.state.previousProject) await seedDraft(ctx.state.previousProject);
  const t0 = performance.now();
  const f = iframe(ctx.root, `${ctx.state.url}?cold=${ctx.round}-${i}-${Math.random().toString(36).slice(2)}`);
  try {
    const el = await until(() => {
      const d = f.contentDocument;
      return d && d.readyState !== "uninitialized" && d.URL.startsWith(ctx.state.url) ? d.querySelector("pixiful-editor") : null;
    });
    const win = f.contentWindow;
    await el.ready;
    await until(() => f.contentDocument.body.classList.contains("ready"), win);
    const readyMs = performance.now() - t0;
    if (el.dirty) throw new Error("Cold start picked up a previous trial's unsaved drawing");
    click(el, 1, 1);
    await frameIn(win);
    await taskIn(win);
    const total = performance.now() - t0;
    if (!el.dirty) throw new Error("The pencil click did not change the document");
    if (ctx.state.previousProject) await until(() => el.ws.opts.recovery.list().length, win, 5_000);
    const renderer = rendererOf(el);
    const nav = win.performance.getEntriesByType("navigation")[0];
    const res = win.performance.getEntriesByType("resource");
    const end = (re) => {
      const e = res.find((r) => re.test(r.name));
      return e ? toParentClock(win, e.responseEnd) - t0 : NaN;
    };
    return {
      total, readyMs, renderer,
      docMs: nav ? toParentClock(win, nav.responseEnd) - t0 : NaN,
      entryMs: end(/assets\/index-[^/]*\.js/),
      mountChunkMs: end(/assets\/mount-[^/]*\.js/),
      requests: res.length,
      waterfall: res.map((r) => `${r.name.replace(/^.*\//, "")} ${Math.round(toParentClock(win, r.startTime) - t0)}-${Math.round(toParentClock(win, r.responseEnd) - t0)}`),
    };
  } finally {
    // This edit was a timing probe. Keep its pagehide write out of the next fixture.
    f.contentDocument?.querySelector("pixiful-editor")?.markSaved?.();
    removeFrame(f);
  }
}

export async function run(n, ctx) {
  const samples = [];
  const metrics = { readyMs: [], docMs: [], entryMs: [], mountChunkMs: [], requests: [], waterfall: [], renderer: [] };
  for (let i = 0; i < n; i++) {
    const r = await once(ctx, i);
    samples.push(r.total);
    for (const k of Object.keys(metrics)) metrics[k].push(r[k]);
  }
  return { samples, metrics };
}

export async function teardown() {
  await clearRecovery();
}

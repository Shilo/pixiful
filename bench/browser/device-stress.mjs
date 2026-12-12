#!/usr/bin/env node
// Stress tests on a real Android phone's Chrome over CDP (docs/research/stack-refactor/18-before-after.md,
// "Real device: Pixel 8 Pro"). Same connection as run.mjs --cdp:
//   adb forward tcp:9124 localabstract:chrome_devtools_remote[_<pid>]
//   adb reverse tcp:9102 tcp:9102
//   node bench/browser/device-stress.mjs --cdp http://localhost:9124 --port 9102 [--lib <url>] [--minutes 10]
//     [--phases contexts,editors,rapid,background,sustained] [--serial <adb serial>]
//   node bench/browser/device-stress.mjs --desktop --phases sustained --lib /dist/index.js
// Every page is a new tab of our own, closed at the end. Strokes, pinches and pans are real touch
// input (CDP Input.dispatchTouchEvent through the browser's input pipeline). Phone-side samples come
// from adb: per-process PSS of Chrome's processes (dumpsys meminfo) and the thermal status.
// Writes <out>/stress-<stamp>.json and prints a summary.
import { createServer } from "node:http";
import { execFileSync } from "node:child_process";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { extname, join, normalize, resolve } from "node:path";
import { parseArgs } from "node:util";
import { windowFocus } from "./window-focus.mjs";

const repo = resolve(import.meta.dirname, "../..");
const { values: opt } = parseArgs({
  options: {
    desktop: { type: "boolean" },
    cdp: { type: "string", default: "http://localhost:9124" },
    port: { type: "string", default: "9102" },
    lib: { type: "string", default: "/bench/browser/builds/r3-device/index.js" },
    minutes: { type: "string", default: "10" },
    phases: { type: "string", default: "contexts,editors,rapid,background,sustained" },
    serial: { type: "string", default: process.env.ANDROID_SERIAL ?? "" },
    adb: { type: "string", default: process.env.ADB ?? "adb" },
    out: { type: "string", default: join(repo, "bench/results/device") },
  },
});
const phases = opt.phases.split(",");
if (opt.desktop && opt.phases !== "sustained") throw new Error("Desktop requires --phases sustained");
if (phases.includes("sustained") && !(Number.isFinite(+opt.minutes) && +opt.minutes > 0)) {
  throw new Error("Use a positive duration for --minutes");
}
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

// ---------------------------------------------------------------- phone side (adb)
const adb = (...args) => {
  try {
    return execFileSync(opt.adb, [...(opt.serial ? ["-s", opt.serial] : []), ...args], { encoding: "utf8", timeout: 30000 });
  } catch (e) {
    return String(e.stdout ?? e.message);
  }
};
/** Per Chrome process (browser, privileged = GPU, sandboxed = renderers): total PSS and graphics memory in MiB. */
function chromeMemory() {
  if (opt.desktop) return undefined;
  const procs = {};
  for (const line of adb("shell", "ps -A -o PID,NAME | grep com.android.chrome").trim().split(/\r?\n/)) {
    const [pid, name] = line.trim().split(/\s+/);
    if (!pid || !name) continue;
    const out = adb("shell", `dumpsys meminfo ${pid} | grep -E 'TOTAL PSS|^ *Graphics:|GL mtrack'`);
    const kib = (re) => Number(out.match(re)?.[1] ?? NaN);
    const short = name.replace("com.android.chrome", "chrome").replace(/:org\.chromium.*Service(\d+):?(\d*)/, ":$1.$2");
    procs[`${short} ${pid}`] = { pss: +(kib(/TOTAL PSS:\s+(\d+)/) / 1024).toFixed(1), graphics: +(kib(/Graphics:\s+(\d+)/) / 1024).toFixed(1), gl: +(kib(/GL mtrack\s+(\d+)/) / 1024).toFixed(1) };
  }
  return procs;
}
/** Android thermal status (0 none ... 6 shutdown) and the skin and CPU temperatures it reports. */
function thermal() {
  if (opt.desktop) return undefined;
  const out = adb("shell", "dumpsys thermalservice | head -40");
  const status = Number(out.match(/Thermal Status: (\d)/)?.[1] ?? NaN);
  const temps = {};
  for (const m of out.matchAll(/Temperature\{mValue=([\d.]+), mType=(\d+), mName=([^,]+),/g)) if (["0", "1", "3"].includes(m[2])) temps[m[3]] = +m[1];
  return { status, temps };
}

// ---------------------------------------------------------------- static server (as run.mjs)
const types = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".svg": "image/svg+xml", ".map": "application/json" };
const server = createServer(async (req, res) => {
  if (req.url === "/favicon.ico") return res.writeHead(204).end();
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
  res.setHeader("Cross-Origin-Embedder-Policy", "require-corp");
  res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  let file = normalize(join(repo, decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname)));
  if (!file.startsWith(repo)) return res.writeHead(403).end();
  try {
    if ((await stat(file)).isDirectory()) file = join(file, "index.html");
    res.writeHead(200, { "content-type": types[extname(file)] ?? "application/octet-stream", "cache-control": "no-store" }).end(await readFile(file));
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((r) => server.listen(Number(opt.port), "127.0.0.1", r));
const base = `http://127.0.0.1:${opt.port}`;

// ---------------------------------------------------------------- page helpers
const { chromium } = await import("@playwright/test");
const local = opt.desktop && await chromium.launchServer({ headless: false });
const browser = local ? await chromium.connect(local.wsEndpoint()) : await chromium.connectOverCDP(opt.cdp);
const context = local ? await browser.newContext({ hasTouch: true, viewport: { width: 1440, height: 900 } }) : browser.contexts()[0];
const monitor = phases.includes("sustained") && windowFocus(!local);
const opened = new Set();

// Before any page script: count GPU contexts and record their losses and restores.
const INIT = () => {
  const ev = (window.__ctx = { created: 0, lost: 0, restored: 0, log: [] });
  const orig = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (kind, ...rest) {
    const had = this.__kind;
    const ctx = orig.call(this, kind, ...rest);
    if (ctx && !had && (kind === "webgl2" || kind === "webgl")) {
      this.__kind = kind;
      ev.created++;
      this.addEventListener("webglcontextlost", () => (ev.lost++, ev.log.push(["lost", Math.round(performance.now())])));
      this.addEventListener("webglcontextrestored", () => (ev.restored++, ev.log.push(["restored", Math.round(performance.now())])));
    }
    return ctx;
  };
  // Frame intervals, read and reset by the driver.
  const fr = (window.__frames = { dts: [], last: 0 });
  const tick = (t) => {
    if (fr.last) fr.dts.push(t - fr.last);
    fr.last = t;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  window.__vis = [];
  document.addEventListener("visibilitychange", () => window.__vis.push([document.visibilityState, Math.round(performance.now())]));
};

async function openPage() {
  const page = await context.newPage();
  opened.add(page);
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => (m.type() === "error" || m.type() === "warning") &&
    errors.push(`${m.type()}: ${m.text()} (${m.location().url})`));
  page.on("crash", () => errors.push("PAGE CRASH"));
  await page.addInitScript(INIT);
  await page.goto(`${base}/bench/browser/page/index.html`);
  await page.waitForFunction(() => window.__bench?.ready === true);
  await page.evaluate(() => navigator.wakeLock?.request("screen").catch(() => {}));
  const cdp = await context.newCDPSession(page);
  await cdp.send("Performance.enable");
  return { page, cdp, errors };
}
async function closePage(p) {
  opened.delete(p.page);
  await p.cdp.detach().catch(() => {});
  await p.page.close().catch(() => {});
}

const libUrl = `${base}${opt.lib}`;
const helpers = `${base}/bench/browser/variants/ui/_hd.mjs`;
const editorHelpers = `${base}/bench/browser/variants/ui/_editor.mjs`;

/** Mounts `n` editors stacked in a scrolling column (or one filling the root), optionally with an HD document. */
async function mount(p, { n = 1, height = null, hd = null, renderer = null } = {}) {
  return p.page.evaluate(
    async ([lib, helpers, editorHelpers, n, height, hd, renderer]) => {
      const { loadLib, mountEditor, rendererOf } = await import(editorHelpers);
      const { adoptHd } = await import(helpers);
      const { lib: L } = await loadLib(lib);
      const root = document.getElementById("bench-root");
      if (height) root.style.cssText = "position:relative;width:100vw;height:100vh;overflow-y:auto";
      window.__els = [];
      for (let i = 0; i < n; i++) {
        const box = document.createElement("div");
        box.style.cssText = height ? `height:${height}px;position:relative;border-bottom:4px solid #444` : "position:absolute;inset:0";
        root.append(box);
        const el = await mountEditor(L, box, { renderer });
        if (hd) await adoptHd(el, hd);
        window.__els.push(el);
      }
      window.__rendererOf = rendererOf;
      return window.__els.map(rendererOf);
    },
    [libUrl, helpers, editorHelpers, n, height, hd, renderer],
  );
}
const renderers = (p) => p.page.evaluate(() => window.__els.map(window.__rendererOf));
const ctxEvents = (p) => p.page.evaluate(() => ({ ...window.__ctx, log: window.__ctx.log.slice(-10) }));

/** The stage canvas rectangle of editor `i` in CSS px. */
const stageRect = (p, i = 0) =>
  p.page.evaluate((i) => {
    const r = window.__els[i].shadowRoot.querySelector(".stage canvas").getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  }, i);

const touch = (p, type, points) => p.cdp.send("Input.dispatchTouchEvent", { type, touchPoints: points.map(([x, y], id) => ({ x, y, id, radiusX: 4, radiusY: 4, force: 1 })) });

/** One finger stroke along a zigzag inside `r`, `moves` moves. */
async function stroke(p, r, moves, seed = 0) {
  const at = (k) => {
    const u = (k / moves) * 6 + seed;
    return [r.x + r.w * (0.15 + 0.7 * ((Math.sin(u * 1.3) + 1) / 2)), r.y + r.h * (0.2 + 0.6 * ((Math.sin(u * 0.7 + seed) + 1) / 2))];
  };
  await touch(p, "touchStart", [at(0)]);
  for (let k = 1; k <= moves; k++) await touch(p, "touchMove", [at(k)]);
  await touch(p, "touchEnd", []);
}
/** Two-finger pinch (scale > 1 zooms in) with a pan of (dx, dy) over `steps` moves. */
async function pinch(p, r, scale, dx, dy, steps = 12) {
  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2;
  const d0 = Math.min(r.w, r.h) * 0.15;
  const pts = (t) => {
    const d = d0 * (1 + (scale - 1) * t);
    return [[cx - d + dx * t, cy + dy * t], [cx + d + dx * t, cy + dy * t]];
  };
  await touch(p, "touchStart", pts(0));
  for (let k = 1; k <= steps; k++) await touch(p, "touchMove", pts(k / steps));
  await touch(p, "touchEnd", []);
}

/** Frame-interval stats since the last call, from the page's rAF loop. */
const frames = (p) =>
  p.page.evaluate(() => {
    const d = window.__frames.dts.splice(0).sort((a, b) => a - b);
    const q = (f) => (d.length ? +d[Math.min(d.length - 1, Math.floor(f * d.length))].toFixed(1) : null);
    return { n: d.length, p50: q(0.5), p95: q(0.95), p99: q(0.99), max: d.length ? +d[d.length - 1].toFixed(1) : null, over25: d.filter((x) => x > 25).length, over50: d.filter((x) => x > 50).length };
  });
const heap = async (p) => {
  const { metrics } = await p.cdp.send("Performance.getMetrics");
  return +(metrics.find((m) => m.name === "JSHeapUsedSize").value / 2 ** 20).toFixed(1);
};
const revision = (p, i = 0) => p.page.evaluate((i) => window.__els[i].ws.editor.doc.history.revision, i);

const results = { date: new Date().toISOString(), lib: opt.lib, chrome: browser.version(), phases: {} };

// ---------------------------------------------------------------- phases
async function phaseContexts() {
  // Android Chrome's own limit: raw WebGL 2 contexts on 1x1 canvases until the oldest is lost.
  const p = await openPage();
  try {
    const r = await p.page.evaluate(async () => {
      const keep = [];
      let firstLossAt = null;
      for (let i = 0; i < 40; i++) {
        const c = document.createElement("canvas");
        c.width = c.height = 1;
        const gl = c.getContext("webgl2");
        if (!gl) return { created: i, firstLossAt, nullAt: i };
        keep.push(gl);
        await new Promise((r) => setTimeout(r, 20));
        if (firstLossAt === null && window.__ctx.lost > 0) firstLossAt = i + 1;
      }
      await new Promise((r) => setTimeout(r, 200));
      return { created: keep.length, firstLossAt, lost: window.__ctx.lost, live: keep.filter((g) => !g.isContextLost()).length };
    });
    r.errors = p.errors.filter((e) => !/Too many active WebGL contexts/.test(e)).slice(0, 5);
    r.warnings = p.errors.filter((e) => /Too many active WebGL contexts/.test(e)).length;
    results.phases.contexts = r;
    log("contexts", JSON.stringify(r));
  } finally {
    await closePage(p);
  }
}

async function phaseEditors() {
  // Six editors in a scrolling column: the budget of 2, parking off screen, the spare context.
  const p = await openPage();
  const out = {};
  try {
    const vh = await p.page.evaluate(() => innerHeight);
    out.atMount = await mount(p, { n: 6, height: Math.round(vh * 0.7) });
    await p.page.waitForTimeout(1500);
    out.settled = await renderers(p);
    out.ctxAfterMount = await ctxEvents(p);
    // Scroll to the end: the first ones leave the view and park after OFFSCREEN_RELEASE_MS (3 s).
    await p.page.evaluate(() => document.getElementById("bench-root").scrollTo(0, 1e6));
    await p.page.waitForTimeout(4500);
    out.scrolledToEnd = await renderers(p);
    await p.page.evaluate(() => document.getElementById("bench-root").scrollTo(0, 0));
    await p.page.waitForTimeout(1500);
    out.scrolledBack = await renderers(p);
    // Unmount the first editor and mount a new one in its place: does it adopt the spare context?
    out.spare = await p.page.evaluate(async ([lib, editorHelpers]) => {
      const { loadLib, mountEditor, rendererOf } = await import(editorHelpers);
      const { lib: L } = await loadLib(lib);
      const box = window.__els[0].parentElement;
      window.__els[0].remove();
      await new Promise((r) => setTimeout(r, 100));
      const reg = globalThis[Symbol.for("pixiful.webgl-contexts")];
      const spares = reg?.spares?.size ?? null;
      const t0 = performance.now();
      const el = await mountEditor(L, box);
      const ms = performance.now() - t0;
      window.__els[0] = el;
      return { sparesBefore: spares, mountMs: +ms.toFixed(1), rendererAtReady: rendererOf(el), live: reg?.live?.size ?? null, budget: reg?.budget ?? null };
    }, [libUrl, editorHelpers]);
    // Raise the page budget past Android Chrome's limit to see what the real limit does to editors.
    out.budget16 = await p.page.evaluate(async () => {
      const reg = globalThis[Symbol.for("pixiful.webgl-contexts")];
      reg.budget = 16;
      // Editors refused for the budget retry when a slot frees; nudge by scrolling through them.
      const root = document.getElementById("bench-root");
      for (let y = 0; y <= root.scrollHeight; y += innerHeight / 2) {
        root.scrollTo(0, y);
        await new Promise((r) => setTimeout(r, 300));
      }
      root.scrollTo(0, 0);
      await new Promise((r) => setTimeout(r, 1500));
      return { renderers: window.__els.map(window.__rendererOf), live: reg.live.size };
    });
    out.ctxEnd = await ctxEvents(p);
    out.errors = p.errors.slice(0, 10);
    results.phases.editors = out;
    log("editors", JSON.stringify(out));
  } finally {
    await closePage(p);
  }
}

async function phaseRapid() {
  // 4K × 8: rapid tool switches, pinch zooms, two-finger pans and short strokes, all real touch.
  const p = await openPage();
  const out = { steps: 0 };
  try {
    out.mounted = await mount(p, { hd: { res: 2160, layers: 8 } });
    const r = await stageRect(p);
    await frames(p);
    const tools = ["pencil", "eraser", "fill", "picker", "shape", "select", "move", "pencil"];
    const rev0 = await revision(p);
    const t0 = Date.now();
    for (let i = 0; Date.now() - t0 < 90_000; i++) {
      await p.page.evaluate((t) => window.__els[0].setTool(t), tools[i % tools.length]);
      if (i % 3 === 0) await pinch(p, r, i % 2 ? 1.8 : 0.6, (i % 5) * 10 - 20, (i % 7) * 8 - 24, 8);
      if (i % 3 === 1) await p.page.evaluate((d) => window.__els[0].ws.viewport.zoomStep(d), i % 2 ? 1 : -1);
      await p.page.evaluate(() => window.__els[0].setTool("pencil"));
      await stroke(p, r, 15, i);
      if (i % 10 === 9) await p.page.evaluate(() => window.__els[0].ws.viewport.fit());
      out.steps++;
    }
    out.revisions = (await revision(p)) - rev0;
    out.frames = await frames(p);
    out.renderer = await renderers(p);
    out.ctx = await ctxEvents(p);
    out.errors = p.errors.slice(0, 10);
    results.phases.rapid = out;
    log("rapid", JSON.stringify(out));
  } finally {
    await closePage(p);
  }
}

async function phaseBackground() {
  // Page hide and show twice: another tab of ours in front, then Chrome sent to the background.
  // Caveat (Pixel 8 Pro, Chrome 158): while DevTools is attached, the page stays "visible" in both
  // cases (no visibilitychange, even with Chrome behind the home screen), so this checks only that
  // the editor survives and draws afterwards; the suspend path needs a run without CDP attached.
  const p = await openPage();
  const out = {};
  try {
    out.mounted = await mount(p, { hd: { res: 2160, layers: 8 } });
    const r = await stageRect(p);
    await stroke(p, r, 40);
    // 1. Another tab of ours in front for 10 s.
    const other = await context.newPage();
    opened.add(other);
    await other.goto("http://127.0.0.1:9150/other").catch(() => {});
    await p.page.waitForTimeout(10_000);
    out.tabHidden = { vis: await p.page.evaluate(() => document.visibilityState), renderer: await renderers(p) };
    await p.page.bringToFront();
    await p.page.waitForTimeout(1500);
    let rev = await revision(p);
    await stroke(p, r, 40, 1);
    await p.page.waitForTimeout(300);
    out.tabShown = { vis: await p.page.evaluate(() => document.visibilityState), renderer: await renderers(p), strokeCommitted: (await revision(p)) !== rev };
    await other.close();
    opened.delete(other);
    await p.page.bringToFront();
    // 2. Home screen for 30 s, then Chrome back to the front (it resumes on this tab).
    adb("shell", "input keyevent KEYCODE_HOME");
    await new Promise((r) => setTimeout(r, 30_000));
    out.appHidden = { vis: await p.page.evaluate(() => document.visibilityState).catch((e) => String(e)), renderer: await renderers(p).catch((e) => String(e)) };
    adb("shell", "am start -n com.android.chrome/com.google.android.apps.chrome.Main");
    await p.page.waitForTimeout(3000);
    rev = await revision(p);
    const r2 = await stageRect(p);
    await stroke(p, r2, 40, 2);
    await p.page.waitForTimeout(500);
    out.appShown = { vis: await p.page.evaluate(() => document.visibilityState), renderer: await renderers(p), strokeCommitted: (await revision(p)) !== rev };
    out.visibility = await p.page.evaluate(() => window.__vis);
    out.ctx = await ctxEvents(p);
    out.errors = p.errors.slice(0, 10);
    results.phases.background = out;
    log("background", JSON.stringify(out));
  } finally {
    await closePage(p);
  }
}

async function phaseSustained() {
  // Continuous long real-touch strokes on 4K × 8 for --minutes, sampled every 30 s.
  const p = await openPage();
  const out = { windows: [] };
  try {
    const check = await monitor.begin(p.page);
    out.mounted = await mount(p, { hd: { res: 2160, layers: 8 } });
    const r = await stageRect(p);
    await frames(p);
    const checkpoint = () => p.page.evaluate(() => {
      const { history } = window.__els[0].ws.editor.doc;
      return { revision: history.revision, entries: history.size, undoBytes: history.retainedBytes };
    });
    out.start = { heapMiB: await heap(p), history: await checkpoint(), chrome: chromeMemory(), thermal: thermal() };
    log("sustained start", JSON.stringify(out.start));
    const end = Date.now() + Number(opt.minutes) * 60_000;
    let strokes = 0;
    let nextSample = Date.now() + 30_000;
    let k = 0;
    while (Date.now() < end) {
      await stroke(p, r, 200, k++);
      strokes++;
      if (Date.now() >= nextSample) {
        nextSample += 30_000;
        const w = { t: Math.round((Date.now() - (end - Number(opt.minutes) * 60_000)) / 1000), strokes, frames: await frames(p), heapMiB: await heap(p), renderer: (await renderers(p))[0], lost: (await ctxEvents(p)).lost };
        w.history = await checkpoint();
        if (out.windows.length % 2 === 1) Object.assign(w, { chrome: chromeMemory(), thermal: thermal() });
        out.windows.push(w);
        log("sustained", JSON.stringify(w));
      }
    }
    out.end = { heapMiB: await heap(p), history: await checkpoint(), chrome: chromeMemory(), thermal: thermal(), strokes };
    out.ctx = await ctxEvents(p);
    out.errors = p.errors.slice(0, 10);
    results.phases.sustained = out;
    out.foreground = await check();
    log("sustained end", JSON.stringify(out.end));
    if (out.end.history.revision === out.start.history.revision) throw new Error("No stroke committed");
  } finally {
    await closePage(p);
  }
}

const table = { contexts: phaseContexts, editors: phaseEditors, rapid: phaseRapid, background: phaseBackground, sustained: phaseSustained };
try {
  for (const ph of phases) {
    log(`phase ${ph}`);
    try {
      await table[ph]();
    } catch (e) {
      results.phases[ph] = { ...(results.phases[ph] ?? {}), failed: String(e?.stack ?? e).slice(0, 2000) };
      log(`phase ${ph} failed:`, String(e?.message ?? e).split("\n")[0]);
    }
  }
} finally {
  if (monitor) monitor.close();
  for (const pg of opened) await pg.close().catch(() => {});
  await browser.close().catch(() => {}); // connected over CDP: disconnects only
  if (local) {
    await local.close().catch(() => {});
    if (process.platform === "win32" && local.process().exitCode == null) {
      try { execFileSync("taskkill", ["/PID", String(local.process().pid), "/T", "/F"]); } catch {}
    }
  }
  server.close();
  await mkdir(resolve(opt.out), { recursive: true });
  const file = join(resolve(opt.out), `stress-${results.date.replace(/[:T]/g, "-").replace(/\..*$/, "")}.json`);
  await writeFile(file, JSON.stringify(results, null, 1) + "\n");
  log(`wrote ${file}`);
}

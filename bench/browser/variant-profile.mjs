#!/usr/bin/env node
// CPU profile and main-thread trace of any bench variant's run(), with the harness's page, server,
// GPU flags, viewport, DPR, touch and CPU throttling. Diagnosis only (self-time deltas between
// builds); timings and verdicts come from the interleaved harness (run.mjs).
//
//   node bench/browser/variant-profile.mjs --variant "ui/hd-pan?lib=/bench/browser/builds/final/index.js" \
//     --param res=1080 --param layers=8 --param pointer=touch --viewport 390x844 --dpr 3 --touch \
//     --cpu-throttle 4 --gpu hardware [--iterations 1] [--repeats 4] [--top 30] [--trace]
//
// On an Android phone over adb (docs/research/stack-refactor/04-benchmark-methodology.md, "Real
// Android phones"): --cdp http://localhost:9124 --port <the port given to adb reverse>. The phone's
// own viewport, DPR, CPU and GPU apply; pages open as new tabs and close afterwards.
//
// Prints self time per function (source-mapped where the chunk has a .map) per run() call, and with
// --trace the main thread's trace events (self time by name: rAF, paint, commit, GPU calls).
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize, resolve } from "node:path";
import { platform } from "node:os";
import { parseArgs } from "node:util";
import { SourceMap } from "node:module";

const repo = resolve(import.meta.dirname, "../..");
const { values: opt } = parseArgs({
  options: {
    variant: { type: "string" },
    param: { type: "string", multiple: true, default: [] },
    viewport: { type: "string", default: "1440x900" },
    dpr: { type: "string", default: "1" },
    touch: { type: "boolean", default: false },
    "cpu-throttle": { type: "string", default: "1" },
    gpu: { type: "string", default: "hardware" },
    iterations: { type: "string", default: "1" },
    warmup: { type: "string", default: "1" },
    repeats: { type: "string", default: "4" },
    top: { type: "string", default: "30" },
    trace: { type: "boolean", default: false },
    "fresh-page": { type: "boolean", default: false },
    cdp: { type: "string" },
    port: { type: "string", default: "0" },
  },
});
if (!opt.variant) throw new Error("--variant is required");
const types = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".map": "application/json", ".wasm": "application/wasm" };
const server = createServer(async (req, res) => {
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
  res.setHeader("Cross-Origin-Embedder-Policy", "require-corp");
  res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  let file = normalize(join(repo, decodeURIComponent(new URL(req.url, "http://x").pathname)));
  if (!file.startsWith(repo)) return res.writeHead(403).end();
  try {
    if ((await stat(file)).isDirectory()) file = join(file, "index.html");
    res.writeHead(200, { "content-type": types[extname(file)] ?? "application/octet-stream" }).end(await readFile(file));
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((r) => server.listen(Number(opt.port), "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}`;
const params = {};
for (const p of opt.param) {
  const i = p.indexOf("=");
  params[p.slice(0, i)] = p.slice(i + 1);
}
const HW = ["--enable-gpu", "--ignore-gpu-blocklist", "--enable-unsafe-webgpu", ...(platform() === "win32" ? ["--use-angle=d3d11"] : [])];
const { chromium } = await import("@playwright/test");
// Over --cdp: a browser we did not start, in its default context; close() below only disconnects.
const browser = opt.cdp
  ? await chromium.connectOverCDP(opt.cdp)
  : await chromium.launch({
    args: ["--js-flags=--expose-gc", "--disable-background-timer-throttling", "--disable-renderer-backgrounding", ...(opt.gpu === "hardware" ? HW : [])],
  });
const [vw, vh] = opt.viewport.split("x").map(Number);
const context = opt.cdp
  ? browser.contexts()[0]
  : await browser.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: Number(opt.dpr), ...(opt.touch ? { hasTouch: true } : {}) });
const pages = [];

const iterations = Number(opt.iterations);
const totals = new Map();
const traceTotals = new Map();
/** Thread (CPU) time of the main thread's top-level trace events, summed over runs. */
let mainCpu = 0;
let runs = 0;
let renderer = "";
const maps = new Map();
const mapFor = async (url) => {
  if (!url.startsWith(base)) return null;
  if (!maps.has(url)) maps.set(url, await readFile(join(repo, new URL(url).pathname + ".map"), "utf8").then((t) => new SourceMap(JSON.parse(t)), () => null));
  return maps.get(url);
};

async function onePage() {
  const page = await context.newPage();
  pages.push(page);
  page.on("pageerror", (e) => console.error("page error:", String(e)));
  const cdp = await context.newCDPSession(page);
  await page.goto(`${base}/bench/browser/page/index.html`);
  await page.waitForFunction(() => window.__bench?.ready === true);
  if (opt.cdp) await page.evaluate(() => navigator.wakeLock?.request("screen").catch(() => {}));
  if (opt["cpu-throttle"] !== "1") await cdp.send("Emulation.setCPUThrottlingRate", { rate: Number(opt["cpu-throttle"]) });
  await page.evaluate((u) => window.__bench.load(u), `/bench/browser/variants/${opt.variant.replace(/^([^?]+)/, "$1.mjs")}`);
  await page.evaluate((p) => window.__bench.setup(p, 0), params);
  await page.evaluate(([n, k]) => window.__bench.warmup(n, k), [iterations, Number(opt.warmup)]);
  return { page, cdp };
}

let shared = null;
for (let r = 0; r < Number(opt.repeats); r++) {
  const { page, cdp } = opt["fresh-page"] || !shared ? await onePage() : shared;
  if (!opt["fresh-page"]) shared = { page, cdp };
  await cdp.send("Profiler.enable");
  await cdp.send("Profiler.setSamplingInterval", { interval: 50 });
  let traceEvents = [];
  if (opt.trace) {
    cdp.on("Tracing.dataCollected", (e) => traceEvents.push(...e.value));
    await cdp.send("Tracing.start", { categories: "devtools.timeline,disabled-by-default-devtools.timeline,gpu,cc,blink,v8.execute", transferMode: "ReportEvents" });
  }
  await cdp.send("Profiler.start");
  const res = await page.evaluate(([n]) => window.__bench.trials(n, 1), [iterations]);
  const { profile } = await cdp.send("Profiler.stop");
  if (opt.trace) {
    const done = new Promise((r) => cdp.once("Tracing.tracingComplete", r));
    await cdp.send("Tracing.end");
    await done;
    addTrace(traceEvents);
  }
  renderer = res.info?.renderers?.join(",") ?? "";
  runs++;
  const dt = new Map();
  for (let i = 0; i < profile.samples.length; i++) dt.set(profile.samples[i], (dt.get(profile.samples[i]) ?? 0) + (profile.timeDeltas[i] ?? 0));
  for (const n of profile.nodes) {
    const f = n.callFrame;
    const entry = (await mapFor(f.url))?.findEntry(f.lineNumber, f.columnNumber);
    const name = entry?.originalSource
      ? `${f.functionName || "(anonymous)"} ${entry.originalSource.split("/").slice(-2).join("/")}:${entry.originalLine + 1}`
      : `${f.functionName || "(anonymous)"} ${f.url.split("/").pop()}:${f.lineNumber + 1}`;
    totals.set(name, (totals.get(name) ?? 0) + (dt.get(n.id) ?? 0));
  }
  if (opt["fresh-page"]) {
    await page.evaluate(() => window.__bench.teardown());
    await page.close();
  }
}

/** Self time by event name on the renderer main thread (complete and begin/end events). */
function addTrace(events) {
  const main = events.find((e) => e.name === "thread_name" && e.args?.name === "CrRendererMain");
  if (!main) return;
  const evs = events.filter((e) => e.pid === main.pid && e.tid === main.tid && (e.ph === "X" || e.ph === "B" || e.ph === "E"));
  // Turn B/E pairs into complete events.
  const stack = [];
  const xs = [];
  for (const e of evs.sort((a, b) => a.ts - b.ts)) {
    if (e.ph === "X") xs.push({ name: e.name, ts: e.ts, end: e.ts + (e.dur ?? 0), cpu: e.tdur ?? 0 });
    else if (e.ph === "B") stack.push(e);
    else {
      const b = stack.pop();
      if (b) xs.push({ name: b.name, ts: b.ts, end: e.ts, cpu: (e.tts ?? 0) - (b.tts ?? 0) });
    }
  }
  xs.sort((a, b) => a.ts - b.ts || b.end - a.end);
  const open = [];
  for (const x of xs) {
    while (open.length && open[open.length - 1].end <= x.ts) open.pop();
    const parent = open[open.length - 1];
    x.self = x.end - x.ts;
    x.cpuSelf = x.cpu;
    if (parent) {
      parent.self -= x.end - x.ts;
      parent.cpuSelf -= x.cpu;
    } else mainCpu += x.cpu;
    open.push(x);
  }
  for (const e of evs) {
    if (e.name !== "UpdateLayoutTree" && e.name !== "Document::recalcStyle") continue;
    const n = e.args?.elementCount ?? e.args?.data?.elementCount ?? e.args?.endData?.elementCount;
    if (typeof n === "number") {
      const t = traceTotals.get(`${e.name} elementCount`) ?? { self: 0, total: 0, count: 0 };
      t.total += n * 1000;
      t.count++;
      traceTotals.set(`${e.name} elementCount`, t);
    }
  }
  for (const x of xs) {
    const t = traceTotals.get(x.name) ?? { self: 0, total: 0, count: 0, cpu: 0 };
    t.self += x.self;
    t.cpu += x.cpuSelf;
    t.total += x.end - x.ts;
    t.count++;
    traceTotals.set(x.name, t);
  }
}

const per = (us) => (us / 1000 / runs).toFixed(3).padStart(8);
console.log(`# ${opt.variant} ${JSON.stringify(params)} viewport ${opt.viewport}@${opt.dpr} throttle ${opt["cpu-throttle"]}x, renderer ${renderer}, ${runs} runs x ${iterations} iterations (ms per run)`);
const all = [...totals].reduce((s, [, v]) => s + v, 0);
const idle = [...totals].filter(([k]) => /^\(idle\)/.test(k)).reduce((s, [, v]) => s + v, 0);
console.log(`busy (profile, excl. idle) ${per(all - idle)} ms`);
for (const [k, us] of [...totals].filter(([k]) => !/^\(idle\)/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, Number(opt.top))) console.log(`${per(us)}  ${k}`);
if (opt.trace) {
  // Thread time leaves out the time the main thread waited or was descheduled (other processes,
  // CDP CPU throttling), so it is the steadier measure on a busy machine.
  console.log(`\n## main-thread trace: thread time of top-level events ${per(mainCpu)} ms per run`);
  console.log(`## self wall ms, total wall ms, count, self thread ms (per run)`);
  for (const [k, t] of [...traceTotals].sort((a, b) => b[1].cpu - a[1].cpu).slice(0, Number(opt.top))) console.log(`${per(t.self)} ${per(t.total)} ${String(Math.round(t.count / runs)).padStart(6)} ${per(t.cpu ?? 0)}  ${k}`);
}
for (const p of pages) if (!p.isClosed()) await p.close();
await browser.close();
server.close();

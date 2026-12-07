#!/usr/bin/env node
// CPU profile of one UI operation repeated (tool switch by default): self time by function, from the
// V8 sampling profiler over CDP. Diagnosis only; timings come from the interleaved harness (run.mjs).
// Method: docs/research/stack-refactor/12-ui-update-layer.md
//
//   node bench/browser/ui-cpu-profile.mjs [--lib /dist/index.js] [--ops 300] [--top 25] [--keys begiumv]
// Or profile a harness variant's run (setup and one warmup run untimed; --ops iterations, e.g. strokes):
//   node bench/browser/ui-cpu-profile.mjs --variant "ui/pencil-stroke?lib=/bench/browser/builds/final/index.js" --ops 10
//     [--param res=1080] [--cpu-throttle 4] [--viewport 390x844] [--dpr 3] [--touch] [--under pointer] [--inclusive | --tree depth]
// With --variant, per-op figures are per sample the variant returns (per pointermove for strokes).
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize, resolve } from "node:path";
import { parseArgs } from "node:util";
import { SourceMap } from "node:module";

const repo = resolve(import.meta.dirname, "../..");
const { values: opt } = parseArgs({
  options: {
    lib: { type: "string", default: "/dist/index.js" },
    ops: { type: "string", default: "300" },
    top: { type: "string", default: "25" },
    keys: { type: "string", default: "begiumv" },
    variant: { type: "string" },
    param: { type: "string", multiple: true, default: [] },
    "cpu-throttle": { type: "string" },
    viewport: { type: "string", default: "1440x900" },
    dpr: { type: "string", default: "1" },
    touch: { type: "boolean", default: false },
    under: { type: "string" },
    inclusive: { type: "boolean", default: false },
    tree: { type: "string" },
  },
});
const types = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript" };
const server = createServer(async (req, res) => {
  let file = normalize(join(repo, decodeURIComponent(new URL(req.url, "http://x").pathname)));
  if (!file.startsWith(repo)) return res.writeHead(403).end();
  try {
    if ((await stat(file)).isDirectory()) file = join(file, "index.html");
    res.writeHead(200, { "content-type": types[extname(file)] ?? "application/octet-stream" }).end(await readFile(file));
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}`;
const { chromium } = await import("@playwright/test");
const browser = await chromium.launch();
const [vw, vh] = opt.viewport.split("x").map(Number);
const page = await browser.newPage({ viewport: { width: vw, height: vh }, deviceScaleFactor: Number(opt.dpr), hasTouch: opt.touch });
await page.goto(`${base}/bench/browser/page/index.html`);
const params = Object.fromEntries(opt.param.map((kv) => kv.split("=")));
if (opt.touch) params.pointer ??= "touch";
if (opt.variant) {
  // Harness variant: setup and one warmup run untimed; window.__run(n) runs n iterations and returns the sample count.
  await page.evaluate(async ([variant, params]) => {
    const [path, query = ""] = variant.split("?");
    const mod = await import(`/bench/browser/variants/${path}.mjs${query ? `?${query}` : ""}`);
    const ctx = { root: document.getElementById("bench-root"), params, state: {}, round: 0 };
    await mod.setup?.(params, ctx);
    await mod.run(1, ctx);
    window.__run = async (n) => (await mod.run(n, ctx)).samples.length;
  }, [opt.variant, params]);
} else await page.evaluate(async (lib) => {
  const E = await import("/bench/browser/variants/ui/_editor.mjs");
  const { lib: L, core } = await E.loadLib(lib);
  const el = await E.mountEditor(L, document.getElementById("bench-root"), { project: await E.makeProject(core, { size: 64, layers: 8 }) });
  window.__op = async (i, keys) => {
    E.key(E.stage(el), keys[i % keys.length]);
    await E.nextFrame();
    await E.nextTask();
  };
}, opt.lib);
const cdp = await page.context().newCDPSession(page);
if (opt["cpu-throttle"]) await cdp.send("Emulation.setCPUThrottlingRate", { rate: Number(opt["cpu-throttle"]) });
await cdp.send("Profiler.enable");
await cdp.send("Profiler.setSamplingInterval", { interval: 50 });
await cdp.send("Performance.enable");
const metrics = async () => Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]));
const m0 = await metrics();
await cdp.send("Profiler.start");
const ops = opt.variant
  ? await page.evaluate((n) => window.__run(n), Number(opt.ops))
  : (await page.evaluate(async ([n, keys]) => { for (let i = 0; i < n; i++) await window.__op(i, keys); }, [Number(opt.ops), opt.keys]), Number(opt.ops));
const { profile } = await cdp.send("Profiler.stop");
const m1 = await metrics();
const per = (k, scale = 1) => ((m1[k] - m0[k]) * scale / ops).toFixed(3);
console.log(`per op: layouts ${per("LayoutCount")} (${per("LayoutDuration", 1000)} ms), style recalcs ${per("RecalcStyleCount")} (${per("RecalcStyleDuration", 1000)} ms), script ${per("ScriptDuration", 1000)} ms`);
const dt = new Map();
for (let i = 0; i < profile.samples.length; i++) dt.set(profile.samples[i], (dt.get(profile.samples[i]) ?? 0) + (profile.timeDeltas[i] ?? 0));
// Minified frames are named by their source position through the chunk's source map.
const maps = new Map();
const mapFor = async (url) => {
  if (!url.startsWith(base)) return null;
  if (!maps.has(url)) maps.set(url, await readFile(join(repo, new URL(url).pathname + ".map"), "utf8").then((t) => new SourceMap(JSON.parse(t)), () => null));
  return maps.get(url);
};
// --under <function>: count only samples whose stack holds that function (e.g. "pointer", the
// variants' synthetic event dispatch, to keep the event handler and drop the frame's work).
const parent = new Map();
for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n);
const byId = new Map(profile.nodes.map((n) => [n.id, n]));
const under = (n) => {
  for (let p = n; p; p = parent.get(p.id)) if (p.callFrame.functionName === opt.under) return true;
  return false;
};
let total = 0;
const self = new Map();
const names = new Map();
for (const n of profile.nodes) {
  if (opt.under && !under(byId.get(n.id))) continue;
  total += dt.get(n.id) ?? 0;
  const f = n.callFrame;
  const entry = (await mapFor(f.url))?.findEntry(f.lineNumber, f.columnNumber);
  const name = entry?.originalSource
    ? `${f.functionName || "(anonymous)"} ${entry.originalSource.split("/").slice(-2).join("/")}:${entry.originalLine + 1}`
    : `${f.functionName || "(anonymous)"} ${f.url.split("/").pop()}:${f.lineNumber + 1}`;
  self.set(name, (self.get(name) ?? 0) + (dt.get(n.id) ?? 0));
  names.set(n.id, name);
}
// --inclusive: time with callees, each function counted once per sample (recursion-safe).
if (opt.inclusive) {
  self.clear();
  for (const n of profile.nodes) {
    const t = dt.get(n.id) ?? 0;
    if (!t || !names.has(n.id)) continue;
    const seen = new Set();
    for (let p = n; p; p = parent.get(p.id)) {
      const name = names.get(p.id);
      if (!name || seen.has(name)) continue;
      seen.add(name);
      self.set(name, (self.get(name) ?? 0) + t);
    }
  }
}
if (opt.under) console.log(`${(total / 1000 / ops).toFixed(3).padStart(7)} ms/op  total under ${opt.under}`);
// --tree N: the call tree (inclusive, merged by function) to depth N, branches of at least 1 µs/op.
if (opt.tree) {
  const tree = new Map();
  for (const n of profile.nodes) {
    const t = dt.get(n.id) ?? 0;
    if (!t || !names.has(n.id)) continue;
    const path = [];
    for (let p = n; p && names.has(p.id); p = parent.get(p.id)) path.unshift(names.get(p.id));
    for (let d = 1; d <= Math.min(path.length, Number(opt.tree)); d++) {
      const k = path.slice(0, d).join("\n");
      tree.set(k, (tree.get(k) ?? 0) + t);
    }
  }
  const children = new Map();
  for (const [k, us] of tree) {
    const up = k.includes("\n") ? k.slice(0, k.lastIndexOf("\n")) : "";
    if (!children.has(up)) children.set(up, []);
    children.get(up).push([k, us]);
  }
  const print = (prefix, depth) => {
    for (const [k, us] of (children.get(prefix) ?? []).sort((a, b) => b[1] - a[1])) {
      if (us / ops < 1) continue;
      console.log(`${(us / 1000 / ops).toFixed(3).padStart(7)} ms/op  ${"  ".repeat(depth)}${k.split("\n").at(-1)}`);
      print(k, depth + 1);
    }
  };
  print("", 0);
} else {
const rows = [...self].filter(([k]) => !/^\((idle|program|garbage collector)\)/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, Number(opt.top));
for (const [k, us] of rows) console.log(`${(us / 1000 / ops).toFixed(3).padStart(7)} ms/op  ${k}`);
}
await browser.close();
server.close();

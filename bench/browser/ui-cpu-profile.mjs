#!/usr/bin/env node
// CPU profile of one UI operation repeated (tool switch by default): self time by function, from the
// V8 sampling profiler over CDP. Diagnosis only; timings come from the interleaved harness (run.mjs).
// Method: docs/research/stack-refactor/12-ui-update-layer.md
//
//   node bench/browser/ui-cpu-profile.mjs [--lib /dist/index.js] [--ops 300] [--top 25] [--keys begiumv]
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
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto(`${base}/bench/browser/page/index.html`);
await page.evaluate(async (lib) => {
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
await cdp.send("Profiler.enable");
await cdp.send("Profiler.setSamplingInterval", { interval: 50 });
await cdp.send("Performance.enable");
const metrics = async () => Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]));
const m0 = await metrics();
await cdp.send("Profiler.start");
await page.evaluate(async ([n, keys]) => { for (let i = 0; i < n; i++) await window.__op(i, keys); }, [Number(opt.ops), opt.keys]);
const { profile } = await cdp.send("Profiler.stop");
const m1 = await metrics();
const per = (k, scale = 1) => ((m1[k] - m0[k]) * scale / Number(opt.ops)).toFixed(3);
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
const self = new Map();
for (const n of profile.nodes) {
  const f = n.callFrame;
  const entry = (await mapFor(f.url))?.findEntry(f.lineNumber, f.columnNumber);
  const name = entry?.originalSource
    ? `${f.functionName || "(anonymous)"} ${entry.originalSource.split("/").slice(-2).join("/")}:${entry.originalLine + 1}`
    : `${f.functionName || "(anonymous)"} ${f.url.split("/").pop()}:${f.lineNumber + 1}`;
  self.set(name, (self.get(name) ?? 0) + (dt.get(n.id) ?? 0));
}
const ops = Number(opt.ops);
const rows = [...self].filter(([k]) => !/^\((idle|program|garbage collector)\)/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, Number(opt.top));
for (const [k, us] of rows) console.log(`${(us / 1000 / ops).toFixed(3).padStart(7)} ms/op  ${k}`);
await browser.close();
server.close();

#!/usr/bin/env node
// B8 leak check: mount and unmount <pixiful-editor> many times and compare
// CDP counts (DOM nodes, JS event listeners, documents, JS heap after forced
// GC) and window/document listener counts at checkpoints. Not an A/B timing
// run, so it does not use the interleaved harness; cycle time is in the
// ui-mount-unmount scenario. Method: docs/research/stack-refactor/06-ui-benchmarks.md
//
//   node bench/browser/ui-leaks.mjs [--lib /dist/index.js] [--cycles 50] [--repeats 3] [--out dir] [--label x]
import { createServer } from "node:http";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { extname, join, normalize, relative, resolve } from "node:path";
import { parseArgs } from "node:util";

const repo = resolve(import.meta.dirname, "../..");
const { values: opt } = parseArgs({
  options: {
    lib: { type: "string", default: "/dist/index.js" },
    cycles: { type: "string", default: "50" },
    repeats: { type: "string", default: "3" },
    out: { type: "string" },
    label: { type: "string" },
  },
});
const cycles = Number(opt.cycles);
const checkpoints = [...new Set([1, 5, 10, 25, cycles].filter((c) => c <= cycles))];

const types = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json" };
const server = createServer(async (req, res) => {
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
  res.setHeader("Cross-Origin-Embedder-Policy", "require-corp");
  res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  let file = normalize(join(repo, decodeURIComponent(new URL(req.url, "http://x").pathname)));
  if (!file.startsWith(repo)) return res.writeHead(403).end();
  try {
    if ((await stat(file)).isDirectory()) file = join(file, "index.html");
    res.writeHead(200, { "content-type": types[extname(file)] ?? "application/octet-stream", "cache-control": "no-store" }).end(await readFile(file));
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((r) => server.listen(Number(process.env.PE_BENCH_PORT ?? 0), "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}`;

const { chromium } = await import("@playwright/test");
const browser = await chromium.launch({ args: ["--js-flags=--expose-gc", "--disable-background-timer-throttling", "--disable-renderer-backgrounding"] });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });

async function listeners(cdp, expr) {
  const { result } = await cdp.send("Runtime.evaluate", { expression: expr });
  const { listeners: ls } = await cdp.send("DOMDebugger.getEventListeners", { objectId: result.objectId });
  await cdp.send("Runtime.releaseObject", { objectId: result.objectId });
  return ls.length;
}

async function instances(cdp, protoExpr) {
  const { result: proto } = await cdp.send("Runtime.evaluate", { expression: protoExpr });
  if (!proto.objectId) return null;
  const { objects } = await cdp.send("Runtime.queryObjects", { prototypeObjectId: proto.objectId });
  const { result } = await cdp.send("Runtime.callFunctionOn", { objectId: objects.objectId, functionDeclaration: "function () { return this.length; }", returnByValue: true });
  await cdp.send("Runtime.releaseObject", { objectId: objects.objectId });
  await cdp.send("Runtime.releaseObject", { objectId: proto.objectId });
  return result.value;
}

async function snapshot(cdp) {
  for (let i = 0; i < 3; i++) await cdp.send("HeapProfiler.collectGarbage");
  const { metrics } = await cdp.send("Performance.getMetrics");
  const m = Object.fromEntries(metrics.map((x) => [x.name, x.value]));
  return {
    nodes: m.Nodes,
    jsEventListeners: m.JSEventListeners,
    documents: m.Documents,
    heapMiB: +(m.JSHeapUsedSize / 2 ** 20).toFixed(3),
    windowListeners: await listeners(cdp, "window"),
    documentListeners: await listeners(cdp, "document"),
    elements: await instances(cdp, "window.__elementProto"),
    workspaces: await instances(cdp, "window.__wsProto"),
  };
}

const repeats = [];
for (let r = 0; r < Number(opt.repeats); r++) {
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send("Performance.enable");
  await cdp.send("HeapProfiler.enable");
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(`${base}/bench/browser/page/index.html`);
  await page.evaluate(async (lib) => {
    const E = await import("/bench/browser/variants/ui/_editor.mjs");
    const M = await import("/bench/browser/variants/ui/mount-unmount.mjs");
    const { core } = await E.loadLib(lib);
    const project = await E.makeProject(core, { size: 64, layers: 8 });
    const root = document.getElementById("bench-root");
    // Prototypes for CDP Runtime.queryObjects (live instance counts). A prototype does not retain instances.
    window.__elementProto = customElements.get("pixiful-editor").prototype;
    window.__cycleHook = (el) => (window.__wsProto ??= el.ws ? Object.getPrototypeOf(el.ws) : null);
    window.__cycle = async () => {
      const t0 = performance.now();
      await M.cycle(project, root);
      return performance.now() - t0;
    };
  }, opt.lib);
  const before = await snapshot(cdp);
  const points = [];
  const times = [];
  for (let c = 1; c <= cycles; c++) {
    times.push(await page.evaluate(() => window.__cycle()));
    if (checkpoints.includes(c)) points.push({ cycle: c, ...(await snapshot(cdp)) });
  }
  repeats.push({ before, points, cycleMs: times, errors });
  await page.close();
  process.stdout.write(`repeat ${r + 1}/${opt.repeats} done\n`);
}
const version = await (async () => {
  const p = await context.newPage();
  await p.goto(`${base}/bench/browser/page/index.html`);
  const v = await p.evaluate(async (lib) => (await import(lib)).pixifulVersion ?? null, opt.lib).catch(() => null);
  await p.close();
  return v;
})();
await browser.close();
server.close();

const med = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
const lines = [`# UI leak check: mount/unmount x${cycles}`, "", `- Date: ${new Date().toISOString()}; Chromium ${browser.version()} headless; library ${opt.lib}${version ? ` (${version})` : ""}`, `- ${opt.repeats} fresh pages; CDP HeapProfiler.collectGarbage x3 before each reading. Columns are the value at the checkpoint minus the value after the first cycle, median over pages (absolute value after cycle 1 in brackets).`, ""];
lines.push("| Cycles | DOM nodes | JS event listeners | Documents | JS heap MiB | window listeners | document listeners | live elements | live workspaces |", "|---:|---:|---:|---:|---:|---:|---:|---:|---:|");
for (const [i, c] of checkpoints.entries()) {
  const d = (k) => med(repeats.map((r) => r.points[i][k] - r.points[0][k]));
  const a = (k) => med(repeats.map((r) => r.points[0][k]));
  const cell = (k) => (i === 0 ? `0 [${a(k)}]` : `${+d(k).toFixed(3)}`);
  lines.push(`| ${c} | ${cell("nodes")} | ${cell("jsEventListeners")} | ${cell("documents")} | ${cell("heapMiB")} | ${cell("windowListeners")} | ${cell("documentListeners")} | ${cell("elements")} | ${cell("workspaces")} |`);
}
const all = repeats.flatMap((r) => r.cycleMs.slice(1));
lines.push("", `Before the first mount: ${JSON.stringify(repeats[0].before)}`, `Cycle time (mount, ready, remove, teardown), cycles 2..${cycles}: median ${med(all).toFixed(2)} ms, first cycle median ${med(repeats.map((r) => r.cycleMs[0])).toFixed(2)} ms.`);
const errs = [...new Set(repeats.flatMap((r) => r.errors))];
if (errs.length) lines.push("", "Page errors:", ...errs.map((e) => `- ${e}`));
const outDir = resolve(opt.out ?? join(repo, "bench/results"));
await mkdir(outDir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:T]/g, "-").replace(/\..*$/, "");
const file = join(outDir, `ui-leaks-${stamp}${opt.label ? `-${opt.label}` : ""}`);
await writeFile(`${file}.json`, JSON.stringify({ lib: opt.lib, cycles, checkpoints, repeats }, null, 1) + "\n");
await writeFile(`${file}.md`, lines.join("\n") + "\n");
console.log(lines.join("\n"));
console.log(`\nWrote ${relative(repo, file)}.json and .md`);

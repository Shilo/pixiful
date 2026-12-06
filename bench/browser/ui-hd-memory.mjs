#!/usr/bin/env node
// HD memory: JS heap and ArrayBuffer backing stores (CDP Runtime.getHeapUsage, after forced GC)
// of a blank editor, after adopting a full-coverage HD document (the ui/hd-* documents), after one
// pencil stroke (history) and after one layer visibility toggle. Canvas backing memory is not in
// these numbers; the stage canvas is viewport-sized. Method: docs/research/stack-refactor/06-ui-benchmarks.md
//
//   node bench/browser/ui-hd-memory.mjs [--lib /dist/index.js] [--out dir] [--label x]
import { createServer } from "node:http";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { extname, join, normalize, relative, resolve } from "node:path";
import { parseArgs } from "node:util";

const repo = resolve(import.meta.dirname, "../..");
const { values: opt } = parseArgs({ options: { lib: { type: "string", default: "/dist/index.js" }, out: { type: "string" }, label: { type: "string" } } });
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
const browser = await chromium.launch({ args: ["--js-flags=--expose-gc"] });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const configs = [
  { res: 1080, layers: 1, frames: 1 }, { res: 1080, layers: 8, frames: 1 }, { res: 1080, layers: 1, frames: 4 },
  { res: 2160, layers: 1, frames: 1 }, { res: 2160, layers: 8, frames: 1 }, { res: 2160, layers: 1, frames: 4 },
];
const MiB = (x) => +(x / 2 ** 20).toFixed(1);
const rows = [];
for (const c of configs) {
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send("HeapProfiler.enable");
  const usage = async () => {
    for (let i = 0; i < 3; i++) await cdp.send("HeapProfiler.collectGarbage");
    const u = await cdp.send("Runtime.getHeapUsage");
    return { heap: u.usedSize, buffers: u.backingStorageSize ?? NaN };
  };
  await page.goto(`${base}/bench/browser/page/index.html`);
  await page.evaluate(async (lib) => {
    const E = await import("/bench/browser/variants/ui/_editor.mjs");
    const { lib: l } = await E.loadLib(lib);
    window.__s = { el: await E.mountEditor(l, document.getElementById("bench-root")) };
    window.__s.canvas = E.stage(window.__s.el);
  }, opt.lib);
  const blank = await usage();
  await page.evaluate(async (c) => {
    const H = await import("/bench/browser/variants/ui/_hd.mjs");
    Object.assign(window.__s, await H.adoptHd(window.__s.el, c));
  }, c);
  const adopted = await usage();
  await page.evaluate(async () => {
    const H = await import("/bench/browser/variants/ui/_hd.mjs");
    const s = window.__s;
    s.el.setTool("pencil");
    s.el.setBrushSize(4);
    await H.rafDrag(s, { moves: 120, path: (i) => [s.w * (0.1 + (0.8 * i) / 120), s.h * 0.5] });
  });
  const stroked = await usage();
  await page.evaluate(async () => {
    const E = await import("/bench/browser/variants/ui/_editor.mjs");
    window.__s.el.shadowRoot.querySelector('[data-key$=":eye"]')?.click();
    await E.settle(3);
  });
  const toggled = await usage();
  const [w, h] = c.res === 2160 ? [3840, 2160] : [1920, 1080];
  rows.push({ ...c, cels: MiB(w * h * 4 * c.layers * c.frames), blank, adopted, stroked, toggled });
  await page.close();
  console.log(`done ${JSON.stringify(c)}`);
}
await browser.close();
server.close();
const lines = [`# HD memory`, "", `- ${new Date().toISOString()}, Chromium ${browser.version()} headless, library ${opt.lib}. MiB above the blank editor, after 3 forced GCs.`, "",
  "| Document | Cel data | Heap after open | Buffers after open | Buffers after a stroke | Buffers after a visibility toggle |", "|---|---:|---:|---:|---:|---:|"];
for (const r of rows) {
  const d = (k, f) => MiB(r[k][f] - r.blank[f]);
  lines.push(`| ${r.res === 2160 ? "3840x2160" : "1920x1080"}, ${r.layers} layer(s), ${r.frames} frame(s) | ${r.cels} | ${d("adopted", "heap")} | ${d("adopted", "buffers")} | ${d("stroked", "buffers")} | ${d("toggled", "buffers")} |`);
}
const outDir = resolve(opt.out ?? join(repo, "bench/results"));
await mkdir(outDir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:T]/g, "-").replace(/\..*$/, "");
const file = join(outDir, `ui-hd-memory-${stamp}${opt.label ? `-${opt.label}` : ""}`);
await writeFile(`${file}.json`, JSON.stringify(rows, null, 1) + "\n");
await writeFile(`${file}.md`, lines.join("\n") + "\n");
console.log(lines.join("\n"));

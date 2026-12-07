#!/usr/bin/env node
// HD memory of one editor at checkpoints: a blank editor, after adopting a full-coverage HD document
// (the ui/hd-* documents) until it is presented, after one pencil stroke (history), after a frame
// step (documents with 2+ frames), after an idle period (idle prefetch of the neighbouring frames)
// and after a layer visibility toggle. Method: docs/research/stack-refactor/06-ui-benchmarks.md and
// 18-before-after.md ("Memory").
//
// Counted per checkpoint, as MiB above the blank editor:
//   heap      JS heap (CDP Runtime.getHeapUsage after 3 forced GCs)
//   buffers   ArrayBuffer backing stores (same call): cels, history, composite and cache buffers
//   gpu       with --gpu hardware on Windows: the browser's GPU process "Dedicated Usage" (video
//             memory: WebGL/WebGPU textures, GPU-backed canvases, swap chains) and "Shared Usage"
//             from the Windows "GPU Process Memory" performance counters
//   private   Windows only: private bytes of the browser's renderer processes (everything the page's
//             process holds: the JS heap and buffers above, software canvas backing stores, decoded
//             images, Skia and other caches) and of its GPU process (GPU-side caches, staging
//             memory); the JSON has both
// Not counted: memory of the browser process and its utility processes, and anything the driver
// holds outside the GPU process's counters.
//
//   node bench/browser/ui-hd-memory.mjs [--lib /dist/index.js] [--renderer canvas2d|webgl2|webgpu]
//     [--gpu hardware] [--docs 1080x8x2,2160x8x2] [--idle-ms 2000] [--end-idle-ms 0] [--out dir] [--label x]
// --end-idle-ms adds a last checkpoint after that long idle following the toggle (every document),
// for caches released some time after the last edit. --device-memory N overrides navigator.deviceMemory
// (GiB) before the page loads; --mobile uses the campaign's phone screen (390x844 at DPR 3, touch).
// --docs is a list of <res>x<layers>x<frames>; the default is the 06 set (1080 and 2160 at 1x1x1,
// 8 layers, and 4 frames).
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { platform } from "node:os";
import { extname, join, normalize, resolve } from "node:path";
import { parseArgs } from "node:util";

const repo = resolve(import.meta.dirname, "../..");
const { values: opt } = parseArgs({
  options: {
    lib: { type: "string", default: "/dist/index.js" },
    renderer: { type: "string" },
    gpu: { type: "string", default: "default" },
    docs: { type: "string" },
    "idle-ms": { type: "string", default: "2000" },
    "end-idle-ms": { type: "string", default: "0" },
    "device-memory": { type: "string" },
    mobile: { type: "boolean" },
    out: { type: "string" },
    label: { type: "string" },
  },
});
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

// Same flags as run.mjs's "hardware" preset (Windows: ANGLE on D3D11).
const GPU = { default: [], hardware: ["--enable-gpu", "--ignore-gpu-blocklist", "--enable-unsafe-webgpu", "--use-angle=d3d11"] };
// A tag on the browser's command line, so its GPU process can be found among other browsers.
const tag = `--bench-memory-tag=${process.pid}-${Date.now()}`;
const { chromium } = await import("@playwright/test");
// A fresh browser per document, so the blank reading doesn't include GPU memory the previous
// document's page has not released yet.
const launch = async () => {
  const browser = await chromium.launch({ args: ["--js-flags=--expose-gc", tag, ...(GPU[opt.gpu] ?? [])] });
  const context = await browser.newContext(opt.mobile
    ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true }
    : { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  if (opt["device-memory"]) await context.addInitScript((gib) => Object.defineProperty(Navigator.prototype, "deviceMemory", { configurable: true, get: () => gib }), Number(opt["device-memory"]));
  return { browser, context };
};
let version = "";

/** Windows only: dedicated and shared video memory of this browser's GPU process, in bytes. */
function gpuMemory() {
  if (platform() !== "win32") return null;
  // PrivatePageCount is in bytes.
  const ps = `$b = Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*${tag}*' -and $_.CommandLine -notlike '*--type=*' } | Select-Object -First 1
$g = Get-CimInstance Win32_Process -Filter "ParentProcessId=$($b.ProcessId)" | Where-Object { $_.CommandLine -like '*--type=gpu-process*' } | Select-Object -First 1
if (-not $g) { '{}'; exit }
$r = (Get-CimInstance Win32_Process -Filter "ParentProcessId=$($b.ProcessId)" | Where-Object { $_.CommandLine -like '*--type=renderer*' } | Measure-Object PrivatePageCount -Sum).Sum
$s = (Get-Counter "\\GPU Process Memory(pid_$($g.ProcessId)_*)\\Dedicated Usage","\\GPU Process Memory(pid_$($g.ProcessId)_*)\\Shared Usage" -ErrorAction SilentlyContinue).CounterSamples
@{ dedicated = ($s | Where-Object Path -like '*dedicated usage' | Measure-Object CookedValue -Sum).Sum; shared = ($s | Where-Object Path -like '*shared usage' | Measure-Object CookedValue -Sum).Sum; renderer = $r; gpuProcess = $g.PrivatePageCount } | ConvertTo-Json -Compress`;
  try {
    const out = JSON.parse(execFileSync("powershell", ["-NoProfile", "-Command", ps], { encoding: "utf8" }).trim() || "{}");
    return Number.isFinite(out.dedicated) ? out : null;
  } catch {
    return null;
  }
}

const configs = opt.docs
  ? opt.docs.split(",").map((d) => {
    const [res, layers, frames] = d.split("x").map(Number);
    return { res, layers, frames: frames || 1 };
  })
  : [
    { res: 1080, layers: 1, frames: 1 }, { res: 1080, layers: 8, frames: 1 }, { res: 1080, layers: 1, frames: 4 },
    { res: 2160, layers: 1, frames: 1 }, { res: 2160, layers: 8, frames: 1 }, { res: 2160, layers: 1, frames: 4 },
  ];
const MiB = (x) => +(x / 2 ** 20).toFixed(1);
const rows = [];
for (const c of configs) {
  const { browser, context } = await launch();
  version = browser.version();
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send("HeapProfiler.enable");
  const usage = async () => {
    for (let i = 0; i < 3; i++) await cdp.send("HeapProfiler.collectGarbage");
    const u = await cdp.send("Runtime.getHeapUsage");
    // Let the GPU process settle released textures before reading its counters.
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 300)))));
    return { heap: u.usedSize, buffers: u.backingStorageSize ?? NaN, gpu: gpuMemory() };
  };
  await page.goto(`${base}/bench/browser/page/index.html`);
  const renderer = await page.evaluate(async ([lib, renderer]) => {
    const E = await import("/bench/browser/variants/ui/_editor.mjs");
    const { lib: l } = await E.loadLib(lib);
    window.__s = { el: await E.mountEditor(l, document.getElementById("bench-root"), { renderer }) };
    window.__s.canvas = E.stage(window.__s.el);
    return E.rendererOf(window.__s.el);
  }, [opt.lib, opt.renderer ?? null]);
  const blank = await usage();
  await page.evaluate(async (c) => {
    const H = await import("/bench/browser/variants/ui/_hd.mjs");
    const E = await import("/bench/browser/variants/ui/_editor.mjs");
    Object.assign(window.__s, await H.adoptHd(window.__s.el, c));
    await E.untilPresented(window.__s.el);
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
  let stepped = null;
  let idle = null;
  if (c.frames > 1) {
    await page.evaluate(async () => {
      const E = await import("/bench/browser/variants/ui/_editor.mjs");
      E.key(window.__s.canvas, ".");
      await E.untilPresented(window.__s.el);
    });
    stepped = await usage();
    await page.evaluate((ms) => new Promise((r) => setTimeout(r, ms)), Number(opt["idle-ms"]));
    idle = await usage();
  }
  await page.evaluate(async () => {
    const E = await import("/bench/browser/variants/ui/_editor.mjs");
    window.__s.el.shadowRoot.querySelector('[data-key$=":eye"]')?.click();
    await E.untilPresented(window.__s.el);
    await E.settle(3);
  });
  const toggled = await usage();
  let ended = null;
  if (Number(opt["end-idle-ms"]) > 0) {
    await page.evaluate((ms) => new Promise((r) => setTimeout(r, ms)), Number(opt["end-idle-ms"]));
    ended = await usage();
  }
  const [w, h] = c.res === 2160 ? [3840, 2160] : [1920, 1080];
  rows.push({ ...c, renderer, cels: MiB(w * h * 4 * c.layers * c.frames), blank, adopted, stroked, stepped, idle, toggled, ended });
  await browser.close();
  console.log(`done ${JSON.stringify(c)} on ${renderer}`);
}
server.close();
const d = (r, k, f, g) => {
  const a = g ? r[k]?.gpu?.[g] : r[k]?.[f];
  const b = g ? r.blank.gpu?.[g] : r.blank[f];
  return Number.isFinite(a) && Number.isFinite(b) ? MiB(a - b) : "-";
};
const lines = [`# HD memory`, "",
  `- ${new Date().toISOString()}, Chromium ${version} headless, a fresh browser per document, GPU preset \`${opt.gpu}\`, library ${opt.lib}${opt.renderer ? `, renderer forced to ${opt.renderer}` : ""}, ${opt["device-memory"] ? `navigator.deviceMemory ${opt["device-memory"]}, ` : ""}${opt.mobile ? "phone screen 390x844 at DPR 3, " : ""}idle ${opt["idle-ms"]} ms${Number(opt["end-idle-ms"]) > 0 ? `, final idle ${opt["end-idle-ms"]} ms` : ""}. MiB above the blank editor, after 3 forced GCs. Buffers: ArrayBuffer backing stores; GPU: the GPU process's dedicated video memory; Renderer: private bytes of the renderer processes (Windows counters; "-" where unavailable).`, "",
  "| Document | Renderer | Cel data | Heap after open | Buffers after open | after a stroke | after a frame step | after idle | after a visibility toggle | after a final idle | GPU after open | after a frame step | after idle | after a toggle | after a final idle | Renderer after open | after idle |",
  "|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|"];
for (const r of rows) {
  lines.push(`| ${r.res === 2160 ? "3840x2160" : "1920x1080"}, ${r.layers} layer(s), ${r.frames} frame(s) | ${r.renderer} | ${r.cels} | ${d(r, "adopted", "heap")} | ${d(r, "adopted", "buffers")} | ${d(r, "stroked", "buffers")} | ${d(r, "stepped", "buffers")} | ${d(r, "idle", "buffers")} | ${d(r, "toggled", "buffers")} | ${d(r, "ended", "buffers")} | ${d(r, "adopted", null, "dedicated")} | ${d(r, "stepped", null, "dedicated")} | ${d(r, "idle", null, "dedicated")} | ${d(r, "toggled", null, "dedicated")} | ${d(r, "ended", null, "dedicated")} | ${d(r, "adopted", null, "renderer")} | ${d(r, r.idle ? "idle" : "toggled", null, "renderer")} |`);
}
const outDir = resolve(opt.out ?? join(repo, "bench/results"));
await mkdir(outDir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:T]/g, "-").replace(/\..*$/, "");
const file = join(outDir, `ui-hd-memory-${stamp}${opt.label ? `-${opt.label}` : ""}`);
await writeFile(`${file}.json`, JSON.stringify({ lib: opt.lib, renderer: opt.renderer ?? null, gpu: opt.gpu, rows }, null, 1) + "\n");
await writeFile(`${file}.md`, lines.join("\n") + "\n");
console.log(lines.join("\n"));

// Chromium memory-infra dump of a blank editor (and optionally an adopted HD document), per build
// and renderer, in a fresh headless browser with the "hardware" GPU preset of ui-hd-memory.mjs.
// node bench/results/regressions/blank-surfaces/gpu-dump.mjs --lib /bench/browser/builds/final/index.js
//   [--renderer webgl2|canvas2d] [--doc 1080x1x1] [--wait-ms 1500] [--out dir] [--label x] [--raw]
//   [--js expr] [--init script] [--periodic ms]
// Prints, per process (GPU, renderer, browser), the size of every memory-infra allocator dump at
// depth <= --depth (default 3) whose size is at least 64 KiB, plus the Windows "GPU Process Memory"
// dedicated counter for the same browser. --raw also writes the whole trace (the shared images'
// labels and sizes are in it: gpu/shared_images/.../element_0, "debug label"). --js evaluates an
// expression in the page before the dump, --init runs a script before the page's own, and
// --periodic takes detailed dumps every N ms from before the mount (the browser skips those that
// fall while it is busy). Results: docs/research/stack-refactor/18-before-after.md, "Blank editor
// GPU memory".
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { extname, join, normalize, resolve } from "node:path";
import { parseArgs } from "node:util";

const repo = resolve(import.meta.dirname, "../../../..");
const { values: opt } = parseArgs({
  options: {
    lib: { type: "string", default: "/dist/index.js" },
    renderer: { type: "string" },
    doc: { type: "string" },
    "wait-ms": { type: "string", default: "1500" },
    depth: { type: "string", default: "3" },
    out: { type: "string" },
    label: { type: "string", default: "run" },
    raw: { type: "boolean" },
    js: { type: "string" },
    // A script run before the page's own (Playwright addInitScript).
    init: { type: "string" },
    // Detailed dumps every N ms from before the mount (periodic trigger), to see transient surfaces.
    periodic: { type: "string" },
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
const tag = `--bench-memory-tag=${process.pid}-${Date.now()}`;
const { chromium } = await import("@playwright/test");
const browser = await chromium.launch({ args: ["--js-flags=--expose-gc", tag, "--enable-gpu", "--ignore-gpu-blocklist", "--enable-unsafe-webgpu", "--use-angle=d3d11"] });

function gpuCounter() {
  const ps = `$b = Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*${tag}*' -and $_.CommandLine -notlike '*--type=*' } | Select-Object -First 1
$g = Get-CimInstance Win32_Process -Filter "ParentProcessId=$($b.ProcessId)" | Where-Object { $_.CommandLine -like '*--type=gpu-process*' } | Select-Object -First 1
$s = (Get-Counter "\\GPU Process Memory(pid_$($g.ProcessId)_*)\\Dedicated Usage" -ErrorAction SilentlyContinue).CounterSamples
@{ dedicated = ($s | Measure-Object CookedValue -Sum).Sum; pid = $g.ProcessId } | ConvertTo-Json -Compress`;
  try {
    return JSON.parse(execFileSync("powershell", ["-NoProfile", "-Command", ps], { encoding: "utf8" }).trim());
  } catch {
    return null;
  }
}

const MiB = (x) => +(x / 2 ** 20).toFixed(2);
let result;
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  if (opt.init) await page.addInitScript(opt.init);
  const cdp = await browser.newBrowserCDPSession();
  const events = [];
  cdp.on("Tracing.dataCollected", (e) => events.push(...e.value));
  const done = new Promise((r) => cdp.once("Tracing.tracingComplete", r));
  const triggers = opt.periodic ? [{ mode: "detailed", periodicIntervalMs: Number(opt.periodic) }] : [];
  const startTracing = () => cdp.send("Tracing.start", {
    traceConfig: { includedCategories: ["disabled-by-default-memory-infra"], recordMode: "recordAsMuchAsPossible", memoryDumpConfig: { triggers } },
    transferMode: "ReportEvents",
  });
  if (opt.periodic) await startTracing();
  await page.goto(`${base}/bench/browser/page/index.html`);
  const renderer = await page.evaluate(async ([lib, renderer]) => {
    const E = await import("/bench/browser/variants/ui/_editor.mjs");
    const { lib: l } = await E.loadLib(lib);
    // WebGL 2 is the default (`auto`) and swaps in from a Canvas 2D stand-in after the first frame
    // (since ec25589): mount on auto and wait for it, rather than mountEditor's immediate check.
    window.__s = { el: await E.mountEditor(l, document.getElementById("bench-root"), { renderer: renderer === "webgl2" ? null : renderer }) };
    window.__s.canvas = E.stage(window.__s.el);
    for (let i = 0; i < 300 && renderer === "webgl2" && E.rendererOf(window.__s.el) === "canvas2d"; i++) await new Promise((r) => setTimeout(r, 10));
    await E.settle(5);
    return E.rendererOf(window.__s.el);
  }, [opt.lib, opt.renderer ?? null]);
  if (opt.renderer && renderer !== opt.renderer) throw new Error(`asked for ${opt.renderer}, the editor draws with ${renderer}`);
  if (opt.init) {
    const c = gpuCounter();
    console.log(`counter after the mount: ${c ? MiB(c.dedicated) : "-"} MiB, renderer ${await page.evaluate(() => window.__s.el.shadowRoot.querySelector(".stage")?.dataset.renderer)}`);
  }
  if (opt.doc) {
    const [res, layers, frames] = opt.doc.split("x").map(Number);
    await page.evaluate(async (c) => {
      const H = await import("/bench/browser/variants/ui/_hd.mjs");
      const E = await import("/bench/browser/variants/ui/_editor.mjs");
      Object.assign(window.__s, await H.adoptHd(window.__s.el, c));
      await E.untilPresented(window.__s.el);
    }, { res, layers, frames: frames || 1 });
  }
  await page.waitForTimeout(Number(opt["wait-ms"]));
  // Optional probe in the page (e.g. count canvases and their sizes).
  const probe = await page.evaluate(() => {
    const root = window.__s.el.shadowRoot;
    return [...root.querySelectorAll("canvas")].map((c) => `${c.className || c.tagName}:${c.width}x${c.height}`).join(" ");
  });
  const extra = opt.js ? await page.evaluate(opt.js) : null;
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 300)))));
  const counter = gpuCounter();

  if (!opt.periodic) await startTracing();
  const dump = await cdp.send("Tracing.requestMemoryDump", { deterministic: true, levelOfDetail: "detailed" });
  await cdp.send("Tracing.end");
  await done;

  const names = {};
  for (const e of events) if (e.ph === "M" && e.name === "process_name") names[e.pid] = e.args.name;
  const procs = {};
  for (const e of events) {
    if (e.ph !== "v") continue;
    const al = e.args?.dumps?.allocators;
    if (!al) continue;
    const p = (procs[`${names[e.pid] ?? "?"} ${e.pid}`] ??= {});
    for (const [k, v] of Object.entries(al)) {
      const s = v.attrs?.size;
      if (!s) continue;
      p[k] = parseInt(s.value, 16); // the last dump of the process (--periodic takes several)
    }
  }
  const depth = Number(opt.depth);
  const lines = [`# ${opt.label}: ${opt.lib} ${renderer}${opt.doc ? ` doc ${opt.doc}` : " blank"}`, `dump ok: ${dump.success}; counter dedicated ${counter ? MiB(counter.dedicated) : "-"} MiB (gpu pid ${counter?.pid}); canvases: ${probe}${extra != null ? `; js: ${JSON.stringify(extra)}` : ""}`];
  for (const [proc, al] of Object.entries(procs)) {
    lines.push(`## ${proc}`);
    for (const [k, v] of Object.entries(al).sort(([a], [b]) => a.localeCompare(b))) {
      if (k.split("/").length > depth || v < 64 * 1024) continue;
      lines.push(`${MiB(v).toFixed(2).padStart(9)}  ${k}`);
    }
  }
  result = { label: opt.label, lib: opt.lib, renderer, doc: opt.doc ?? null, counter, probe, extra, procs };
  const outDir = resolve(opt.out ?? join(repo, "bench/results/regressions/blank-surfaces"));
  await mkdir(outDir, { recursive: true });
  await writeFile(join(outDir, `gpu-dump-${opt.label}.json`), JSON.stringify(result) + "\n");
  await writeFile(join(outDir, `gpu-dump-${opt.label}.txt`), lines.join("\n") + "\n");
  if (opt.raw) await writeFile(join(outDir, `gpu-dump-${opt.label}.trace.json`), JSON.stringify({ traceEvents: events }));
  console.log(lines.join("\n"));
} finally {
  await browser.close();
  server.close();
}

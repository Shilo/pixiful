#!/usr/bin/env node
// Correctness, instance limits and fresh-browser cold init for the render
// backend prototypes (bench/browser/variants/render/check.mjs does the work
// in the page). Results: bench/results/render-check-<stamp>-<label>.json/.md.
//
//   node bench/browser/render-check.mjs --gpu hardware --channel msedge --label gpu
//   node bench/browser/render-check.mjs --browser firefox --label firefox
//   node bench/browser/render-check.mjs --gpu hardware --channel msedge --cold 10 --only cold
//
// Parts (--only a,b): correctness, layers, instances, cold.
import { createServer } from "node:http";
import { readFile, stat, writeFile, mkdir } from "node:fs/promises";
import { extname, join, normalize, resolve } from "node:path";
import { platform } from "node:os";
import { parseArgs } from "node:util";

const repo = resolve(import.meta.dirname, "../..");
const { values: opt } = parseArgs({
  options: {
    browser: { type: "string", default: "chromium" },
    channel: { type: "string" },
    gpu: { type: "string", default: "default" },
    dpr: { type: "string", default: "1" },
    label: { type: "string", default: "" },
    cold: { type: "string", default: "8" },
    only: { type: "string" },
    out: { type: "string" },
  },
});
const parts = new Set((opt.only ?? "correctness,cross,layers,instances,cold").split(","));
const DISPLAY = ["canvas2d-current", "canvas2d-split", "webgl2", "webgl1", "webgpu"];
const LAYERED = ["webgl2-layers", "webgpu-layers"];
const ZOOMS = [8, 3, 2.37, 5.6, 0.61];
const GPU = {
  default: [],
  hardware: ["--enable-gpu", "--ignore-gpu-blocklist", "--enable-unsafe-webgpu", platform() === "win32" ? "--use-angle=d3d11" : "--use-angle=default"],
  swiftshader: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--enable-unsafe-webgpu"],
};

const types = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json" };
const server = createServer(async (req, res) => {
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
  res.setHeader("Cross-Origin-Embedder-Policy", "require-corp");
  let file = normalize(join(repo, decodeURIComponent(new URL(req.url, "http://x").pathname)));
  if (!file.startsWith(repo)) return res.writeHead(403).end();
  try {
    if ((await stat(file)).isDirectory()) file = join(file, "index.html");
    res.writeHead(200, { "content-type": types[extname(file)] ?? "application/octet-stream", "cache-control": "no-store" });
    res.end(await readFile(file));
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((r) => server.listen(Number(process.env.PE_BENCH_PORT ?? 0), "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}/bench/browser/page/index.html`;

const pw = await import("@playwright/test");
async function open() {
  const browser = await pw[opt.browser].launch({
    headless: true,
    args: opt.browser === "chromium" ? GPU[opt.gpu] : [],
    ...(opt.channel ? { channel: opt.channel } : {}),
  });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: Number(opt.dpr) });
  const page = await context.newPage();
  const consoleLog = [];
  page.on("console", (m) => consoleLog.push(`${m.type()}: ${m.text()}`));
  page.on("pageerror", (e) => consoleLog.push(`pageerror: ${e}`));
  await page.goto(base);
  await page.waitForFunction(() => window.__bench?.ready === true);
  await page.evaluate(async () => {
    window.__check = await import("/bench/browser/variants/render/check.mjs");
  });
  return { browser, page, consoleLog };
}

const out = { date: new Date().toISOString(), browser: opt.browser, channel: opt.channel ?? null, gpu: opt.gpu, dpr: Number(opt.dpr) };
const { browser, page, consoleLog } = await open();
out.version = browser.version();
out.env = await page.evaluate(() => window.__bench.env());
const call = (fn, ...args) => page.evaluate(([fn, args]) => window.__check[fn](...args), [fn, args]).catch((e) => ({ error: String(e.message ?? e).split("\n")[0] }));

if (parts.has("correctness")) {
  out.correctness = [];
  for (const name of DISPLAY) {
    for (const zoom of ZOOMS) {
      const r = await call("renderAndCompare", name, { zoom });
      if (!r.error) {
        await page.evaluate(() => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res))));
        const png = await page.screenshot({ clip: r.clip, scale: "device" });
        r.screenshot = await call("compareScreenshot", png.toString("base64"));
        delete r.clip;
      }
      out.correctness.push({ name, zoomSpec: zoom, ...r });
      console.log(name, zoom, r.error ?? JSON.stringify({ native: summary(r.native), shot: summary(r.screenshot?.cats) }));
    }
  }
  await call("dispose");
}

if (parts.has("cross")) {
  out.cross = [];
  for (const name of DISPLAY.slice(1)) {
    for (const [zoom, grid, onion] of [[8, true, false], [5.6, true, false], [8, false, true]]) {
      const r = await call("crossCompare", "canvas2d-current", name, { zoom, grid, onion });
      out.cross.push({ name, zoom, grid, onion, ...r });
      console.log("cross", name, zoom, grid, onion, JSON.stringify(r));
    }
  }
}

if (parts.has("layers")) {
  out.layers = [];
  for (const name of LAYERED) {
    for (const mode of name.startsWith("webgl2") ? [0, 1] : [0]) {
      const r = await call("layeredExactness", name, { size: 512, layers: 8, mode });
      out.layers.push({ name, mode: mode ? "float blendOver" : "integer blendNormal", ...r });
      console.log(name, mode, JSON.stringify(r));
    }
  }
}

if (parts.has("instances")) {
  out.instances = [];
  for (const name of DISPLAY) {
    for (const n of [1, 4, 8, 16, 17, 20, 32]) {
      consoleLog.length = 0;
      const r = await call("probeInstances", name, n);
      const warnings = [...new Set(consoleLog.filter((l) => /context|WebGL|GPU/i.test(l)))].slice(0, 3);
      out.instances.push({ name, n, ...r, warnings });
      console.log(name, n, JSON.stringify(r), warnings.join(" | "));
    }
  }
}
await browser.close();

if (parts.has("cold")) {
  // Fresh browser per sample (empty profile, so no GPU shader disk cache): truly cold.
  out.cold = Object.fromEntries(DISPLAY.map((n) => [n, []]));
  const rounds = Number(opt.cold);
  for (let r = 0; r < rounds; r++) {
    const order = [...DISPLAY].sort(() => Math.random() - 0.5);
    for (const name of order) {
      const t0 = Date.now();
      const s = await open();
      const res = await s.page.evaluate((n) => window.__check.coldInit(n), name).catch((e) => ({ error: String(e.message ?? e).split("\n")[0] }));
      res.launchToResultMs = Date.now() - t0;
      out.cold[name].push(res);
      await s.browser.close();
    }
    console.log("cold round", r + 1, "of", rounds);
  }
}
server.close();

function summary(cats) {
  if (!cats) return null;
  return Object.fromEntries(Object.entries(cats).map(([k, c]) => [k, `${c.exact}/${c.n} exact, ${c.within1}/${c.n} <=1, max ${c.maxDiff}`]));
}

// ------------------------------------------------------------- markdown
const pct = (a, b) => (b ? `${((100 * a) / b).toFixed(b - a < b / 1000 && a !== b ? 2 : 1)}%` : "n/a");
const med = (xs) => {
  const s = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  return s.length ? s[Math.floor((s.length - 1) / 2)] : NaN;
};
const L = [`# Render check: ${opt.browser}${opt.channel ? ` (${opt.channel})` : ""} ${out.version}, GPU preset ${opt.gpu}, dpr ${opt.dpr}`, ""];
L.push(`- Date: ${out.date}`, `- WebGL2: ${out.env.gpu.webgl2?.renderer ?? "unavailable"}; max texture ${out.env.gpu.webgl2?.maxTextureSize ?? "?"}; WebGPU: ${out.env.gpu.webgpu ? JSON.stringify(out.env.gpu.webgpu) : "unavailable"}`, "");
if (out.correctness) {
  L.push("## Correctness: displayed art vs nearest-neighbor magnification of the JS composite", "");
  L.push("Exact-match share of device pixels on the artwork (61x47 test doc, grid/onion/overlays off). Native = backend readback; screenshot = Playwright page screenshot of the composited page.", "");
  L.push("| Backend | Zoom | Opaque native | Opaque screenshot | Translucent exact / <=1 (native) | Transparent (checker) native | Boundary mismatches |", "|---|---:|---:|---:|---:|---:|---:|");
  for (const r of out.correctness) {
    if (r.error) {
      L.push(`| ${r.name} | ${r.zoomSpec} | error: ${r.error} | | | | |`);
      continue;
    }
    const n = r.native;
    const s = r.screenshot?.cats;
    const bm = n.opaque.boundaryMismatch + n.translucent.boundaryMismatch + n.transparent.boundaryMismatch;
    L.push(
      `| ${r.name} | ${+r.zoom.toFixed(3)} | ${pct(n.opaque.exact, n.opaque.n)} | ${s ? pct(s.opaque.exact, s.opaque.n) : "n/a"} | ${pct(n.translucent.exact, n.translucent.n)} / ${pct(n.translucent.within1, n.translucent.n)} (max ${n.translucent.maxDiff}) | ${pct(n.transparent.exact, n.transparent.n)} | ${bm} |`,
    );
  }
  L.push("");
}
if (out.cross) {
  L.push("## Whole frame vs canvas2d-current (grid, onion, shadow, edge included)", "", "| Backend | Zoom | Grid | Onion | Artwork pixels differing (max diff) | Off-artwork pixels differing (max diff) |", "|---|---:|---|---|---:|---:|");
  for (const r of out.cross) L.push(r.error ? `| ${r.name} | ${r.zoom} | | | error: ${r.error} | |` : `| ${r.name} | ${r.zoom} | ${r.grid} | ${r.onion} | ${pct(r.art.diff, r.art.n)} (${r.art.max}) | ${pct(r.outside.diff, r.outside.n)} (${r.outside.max}) |`);
  L.push("");
}
if (out.layers) {
  L.push("## GPU compositing exactness (512², 8 translucent layers, raw composite readback)", "");
  L.push("| Backend | Shader math | vs Pixiful JS (float blendOver): RGB / alpha mismatches, max diff | vs integer blendNormal reference | JS float vs JS integer differing pixels |", "|---|---|---|---|---:|");
  for (const r of out.layers) {
    if (r.error) L.push(`| ${r.name} | ${r.mode} | error: ${r.error} | | |`);
    else L.push(`| ${r.name} | ${r.mode} | ${r.vsJsFloat.rgbMismatch} / ${r.vsJsFloat.alphaMismatch} of ${r.vsJsFloat.pixels}, max ${r.vsJsFloat.maxDiff} | ${r.vsIntegerRef.rgbMismatch} / ${r.vsIntegerRef.alphaMismatch}, max ${r.vsIntegerRef.maxDiff} | ${r.jsFloatVsInteger} |`);
  }
  L.push("");
}
if (out.instances) {
  L.push("## Instances on one page", "", "| Backend | N | Created | Lost (indices) | Create all ms | Redraw all ms | Console |", "|---|---:|---:|---|---:|---:|---|");
  for (const r of out.instances) L.push(`| ${r.name} | ${r.n} | ${r.error ? `error: ${r.error}` : r.created} | ${r.lost?.length ? `${r.lost.length} (${r.lost.join(",")})` : "0"} | ${r.createMs?.toFixed(1) ?? ""} | ${r.redrawMs?.toFixed(1) ?? ""} | ${(r.warnings ?? []).join("; ").slice(0, 160)}${r.errors?.length ? ` errors: ${r.errors[0]}` : ""} |`);
  L.push("");
}
if (out.cold) {
  L.push("## Cold init in a fresh browser (median of samples, ms from create() start)", "", "| Backend | n | Device | Context | Program/pipeline | First synced frame | First presented (next rAF) | Errors |", "|---|---:|---:|---:|---:|---:|---:|---|");
  for (const [name, xs] of Object.entries(out.cold)) {
    const ok = xs.filter((x) => !x.error);
    const m = (k) => {
      const v = med(ok.map((x) => x[k]));
      return Number.isFinite(v) ? v.toFixed(1) : "";
    };
    L.push(`| ${name} | ${ok.length} | ${m("device")} | ${m("context")} | ${m("program")} | ${m("synced")} | ${m("presented")} | ${xs.find((x) => x.error)?.error ?? ""} |`);
  }
  L.push("");
}
const dir = resolve(opt.out ?? join(repo, "bench/results"));
await mkdir(dir, { recursive: true });
const stem = join(dir, `render-check-${out.date.replace(/[:T]/g, "-").replace(/\..*$/, "")}${opt.label ? `-${opt.label}` : ""}`);
await writeFile(`${stem}.json`, JSON.stringify(out, null, 1));
await writeFile(`${stem}.md`, L.join("\n"));
console.log(L.join("\n"));

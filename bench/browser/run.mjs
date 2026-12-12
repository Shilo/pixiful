#!/usr/bin/env node
// Interleaved A/B browser benchmark runner. Method and scenario catalog:
// docs/research/stack-refactor/04-benchmark-methodology.md
//
//   node bench/browser/run.mjs --scenario blit-smoke
//   node bench/browser/run.mjs --variants blit-putimagedata,blit-drawimage --param size=64,256 --rounds 10
//   node bench/browser/run.mjs --probe --gpu hardware      (environment only)
//   node bench/browser/run.mjs --cdp http://localhost:9124 --port 9101 ...   (Android Chrome over adb)
//
// Run with --help for every option.
import { createServer } from "node:http";
import { mkdir, readFile, readdir, stat, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { cpus, freemem, totalmem, platform, release, arch } from "node:os";
import { extname, join, normalize, relative, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { compare, describe, holm, rng } from "./stats.mjs";
import { windowFocus } from "./window-focus.mjs";

const here = import.meta.dirname;
const repo = resolve(here, "../..");

const HELP = `Usage: node bench/browser/run.mjs [options]

Selection
  --scenario <name|path>    Scenario in bench/browser/scenarios/ (supplies defaults)
  --variants a,b,...        Variants in bench/browser/variants/ (first is the baseline)
  --param key=v1,v2         Parameter values; repeat for a matrix (cartesian product)
  --list                    List scenarios and variants

Sampling
  --rounds N                Interleaved rounds (default 10; >= 5 enables the clustered bootstrap)
  --trials N                Timed trials per variant per round (default 15)
  --warmup N                Untimed warmup trials per variant per round (default 5)
  --iterations N|auto       Work repetitions per trial (default auto)
  --target-ms N             Trial length for --iterations auto (default 10)
  --seed N                  Seed for round order and bootstrap (default 1)
  --reuse-page              Keep one page per variant instead of a fresh page per round

Environment
  --browser chromium|firefox|webkit   (default chromium; CDP features are Chromium only)
  --channel <name>          Playwright channel, e.g. chromium (new headless), chrome, msedge
  --headed                  Show the browser window (real compositor and vsync)
  --foreground              Require page focus through setup and trials, plus Windows foreground
                            for local headed runs. Over CDP only page focus and visibility are checked.
  --gpu default|hardware|swiftshader  Chromium GPU flag preset (default: default)
  --browser-arg <flag>      Extra browser flag; repeatable
  --cpu-throttle N          CDP Emulation.setCPUThrottlingRate (e.g. 4 for mid-tier mobile)
  --network none|reference  CDP network emulation with the HTTP cache disabled; reference is the
                            budget's connection (10 Mbit/s down, 2 Mbit/s up, 80 ms RTT). Chromium only.
  --viewport WxH            Page size (default 1280x800)
  --dpr N                   Device scale factor of the page (default 1)
  --touch                   Emulate a touch screen (browser context hasTouch; pointer: coarse)
  --vite                    Serve through Vite so variants can import src/**/*.ts
  --memory                  Record performance.measureUserAgentSpecificMemory after trials
  --diagnostics             Capture Chromium CPU profiles and function coverage (untimed diagnosis only)
  --port N                  Server port (default: PE_BENCH_PORT, else a free port)
  --cdp <url>               Drive an already running Chromium over CDP instead of launching one, e.g.
                            Chrome on an Android phone: adb forward tcp:9124
                            localabstract:chrome_devtools_remote[_<pid>], adb reverse tcp:<port>
                            tcp:<port>, then --cdp http://localhost:9124 --port <port>. Pages open as
                            new tabs in its default context and close after use. CPU throttling, GPU
                            flags, --viewport, --dpr and --touch are skipped (the device's own apply),
                            and each page holds a screen wake lock while it runs.

Analysis and output
  --alpha N                 Significance level (default 0.05, Holm-adjusted across comparisons)
  --equivalence N           Equivalence band as a fraction (default 0.03 = +/-3%)
  --out <dir>               Output directory (default bench/results)
  --label <text>            Suffix for output file names
  --probe                   Print the browser environment (GPU, timers) and exit
`;

const { values: opt } = parseArgs({
  options: {
    scenario: { type: "string" },
    variants: { type: "string" },
    param: { type: "string", multiple: true },
    list: { type: "boolean" },
    rounds: { type: "string" },
    trials: { type: "string" },
    warmup: { type: "string" },
    iterations: { type: "string" },
    "target-ms": { type: "string" },
    seed: { type: "string" },
    "reuse-page": { type: "boolean" },
    browser: { type: "string", default: "chromium" },
    channel: { type: "string" },
    headed: { type: "boolean" },
    foreground: { type: "boolean" },
    gpu: { type: "string", default: "default" },
    "browser-arg": { type: "string", multiple: true },
    "cpu-throttle": { type: "string" },
    network: { type: "string" },
    viewport: { type: "string" },
    dpr: { type: "string" },
    touch: { type: "boolean" },
    vite: { type: "boolean" },
    memory: { type: "boolean" },
    diagnostics: { type: "boolean" },
    port: { type: "string" },
    cdp: { type: "string" },
    alpha: { type: "string" },
    equivalence: { type: "string" },
    out: { type: "string" },
    label: { type: "string" },
    probe: { type: "boolean" },
    help: { type: "boolean", short: "h" },
  },
});

if (opt.help) {
  console.log(HELP);
  process.exit(0);
}

const scenariosDir = join(here, "scenarios");
const variantsDir = join(here, "variants");
const names = async (dir) => (existsSync(dir) ? (await readdir(dir)).filter((f) => f.endsWith(".mjs")).map((f) => f.slice(0, -4)) : []);

if (opt.list) {
  console.log("Scenarios:", (await names(scenariosDir)).join(", ") || "(none)");
  console.log("Variants: ", (await names(variantsDir)).join(", ") || "(none)");
  process.exit(0);
}

// ---------------------------------------------------------------- config
async function loadScenario(name) {
  if (!name) return { name: "adhoc" };
  const file = existsSync(name) ? resolve(name) : join(scenariosDir, `${name}.mjs`);
  const s = (await import(pathToFileURL(file).href)).default;
  return { name: name.replace(/^.*[\\/]/, "").replace(/\.mjs$/, ""), ...s };
}

const parseValue = (v) => {
  try {
    return JSON.parse(v);
  } catch {
    return v;
  }
};

const scenario = await loadScenario(opt.scenario);
if (opt.diagnostics && (opt.browser !== "chromium" || opt["reuse-page"])) {
  throw new Error("--diagnostics needs fresh Chromium pages");
}
const variantNames = opt.variants ? opt.variants.split(",").map((s) => s.trim()).filter(Boolean) : scenario.variants ?? [];
if (!opt.probe && variantNames.length < 1) {
  console.error("No variants. Pass --scenario or --variants (see --list).");
  process.exit(2);
}
const paramSpace = { ...(scenario.params ?? {}) };
for (const p of opt.param ?? []) {
  const [k, v] = p.split("=");
  paramSpace[k] = v.split(",").map(parseValue);
}
const paramSets = Object.entries(paramSpace).reduce(
  (sets, [k, vs]) => sets.flatMap((s) => (Array.isArray(vs) ? vs : [vs]).map((v) => ({ ...s, [k]: v }))),
  [{}],
);

const num = (v, d) => (v === undefined ? d : Number(v));
const cfg = {
  rounds: num(opt.rounds, scenario.rounds ?? 10),
  trials: num(opt.trials, scenario.trials ?? 15),
  warmup: num(opt.warmup, scenario.warmup ?? 5),
  iterations: opt.iterations ?? scenario.iterations ?? "auto",
  targetMs: num(opt["target-ms"], scenario.targetTrialMs ?? 10),
  seed: num(opt.seed, 1),
  reusePage: opt["reuse-page"] ?? scenario.reusePage ?? false,
  alpha: num(opt.alpha, 0.05),
  equivalence: num(opt.equivalence, scenario.equivalence ?? 0.03),
  // A real device runs at its own speed: no CPU throttling over --cdp.
  cpuThrottle: opt.cdp ? 1 : num(opt["cpu-throttle"], scenario.cpuThrottle ?? 1),
  network: opt.network ?? scenario.network ?? "none",
  // Scenario option: build large fixtures in setup at 1x and throttle only warmup and trials.
  unthrottledSetup: scenario.unthrottledSetup ?? false,
  gpu: opt.gpu ?? scenario.gpu ?? "default",
  dpr: num(opt.dpr, scenario.dpr ?? 1),
  touch: opt.touch ?? scenario.touch ?? false,
  viewport: (() => {
    const [w, h] = (opt.viewport ?? scenario.viewport ?? "1280x800").split("x").map(Number);
    return { width: w, height: h };
  })(),
};
if (cfg.iterations !== "auto") cfg.iterations = Number(cfg.iterations);

// Display labels: duplicates (A/A calibration runs such as --variants x,x) get a suffix.
// A variant may carry a query string ("ui/tool-switch?lib=/bench/browser/builds/x/index.js"); the
// module reads it from import.meta.url, so one variant file can run against several builds.
const variants = variantNames.map((spec, i) => {
  const dup = variantNames.slice(0, i).filter((n) => n === spec).length;
  const q = spec.indexOf("?");
  const name = q < 0 ? spec : spec.slice(0, q);
  const query = q < 0 ? "" : spec.slice(q);
  const file = existsSync(name) ? resolve(name) : join(variantsDir, `${name}.mjs`);
  if (!opt.probe && !existsSync(file)) {
    console.error(`Variant not found: ${name} (looked for ${file})`);
    process.exit(2);
  }
  return { label: dup ? `${spec} #${dup + 1}` : spec, url: "/" + relative(repo, file).split(sep).join("/") + query };
});

// ---------------------------------------------------------------- server
const types = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".svg": "image/svg+xml", ".map": "application/json", ".webmanifest": "application/manifest+json" };

const gzipCache = new Map();

async function serveStatic(req, res) {
  const url = new URL(req.url ?? "/", "http://x");
  let file = normalize(join(repo, decodeURIComponent(url.pathname)));
  if (!file.startsWith(repo)) return res.writeHead(403).end();
  try {
    if ((await stat(file)).isDirectory()) file = join(file, "index.html");
    let body = await readFile(file);
    const headers = { "content-type": types[extname(file)] ?? "application/octet-stream", "cache-control": "no-store" };
    // With network emulation, text is gzipped like a production host (GitHub Pages), so transfer
    // sizes match the budget's gzip sizes. Level 9 output is cached per file and modification time.
    if (cfg.network !== "none" && /^(text\/|application\/(json|manifest))/.test(headers["content-type"]) && /\bgzip\b/.test(req.headers["accept-encoding"] ?? "")) {
      const { mtimeMs } = await stat(file);
      const key = `${file}:${mtimeMs}`;
      if (!gzipCache.has(key)) gzipCache.set(key, gzipSync(body, { level: 9 }));
      body = gzipCache.get(key);
      headers["content-encoding"] = "gzip";
      headers.vary = "accept-encoding";
    }
    res.writeHead(200, headers);
    res.end(body);
  } catch {
    res.writeHead(404).end("not found");
  }
}

async function startServer() {
  let vite;
  if (opt.vite) {
    const { createServer: createVite } = await import("vite");
    vite = await createVite({ root: repo, configFile: false, appType: "custom", logLevel: "warn", server: { middlewareMode: true, hmr: false } });
  }
  const server = createServer((req, res) => {
    // Cross-origin isolation gives performance.now() 5 us resolution in Chromium instead of 100 us.
    res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
    res.setHeader("Cross-Origin-Embedder-Policy", "require-corp");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    if (vite && !req.url.startsWith("/bench/browser/page/index.html")) vite.middlewares(req, res, () => serveStatic(req, res));
    else serveStatic(req, res);
  });
  const port = num(opt.port ?? process.env.PE_BENCH_PORT, 0);
  await new Promise((r) => server.listen(port, "127.0.0.1", r));
  return { url: `http://127.0.0.1:${server.address().port}`, close: async () => (await vite?.close(), server.close()) };
}

// ---------------------------------------------------------------- browser
const GPU_PRESETS = {
  default: [],
  // Ask headless Chromium for the real GPU through ANGLE/D3D11 (Windows) and expose WebGPU.
  hardware: ["--enable-gpu", "--ignore-gpu-blocklist", "--enable-unsafe-webgpu", ...(platform() === "win32" ? ["--use-angle=d3d11"] : platform() === "darwin" ? ["--use-angle=metal"] : ["--use-angle=vulkan", "--enable-features=Vulkan"])],
  // Deterministic CPU rasterization: reproducible but says nothing about real GPUs.
  swiftshader: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--enable-unsafe-webgpu"],
};

async function launch() {
  const pw = await import("@playwright/test");
  if (opt.cdp) {
    // A browser we did not start: only connect, use its default context and never close it (close()
    // below only disconnects). Viewport, DPR and touch are the device's own.
    const browser = await pw.chromium.connectOverCDP(opt.cdp);
    return { browser, context: browser.contexts()[0], args: [] };
  }
  const type = pw[opt.browser];
  if (!type) throw new Error(`Unknown browser ${opt.browser}`);
  const args = [];
  if (opt.browser === "chromium") {
    if (!GPU_PRESETS[cfg.gpu]) throw new Error(`Unknown --gpu ${cfg.gpu}`);
    args.push(
      "--js-flags=--expose-gc",
      "--disable-background-timer-throttling",
      "--disable-renderer-backgrounding",
      "--disable-backgrounding-occluded-windows",
      ...GPU_PRESETS[cfg.gpu],
    );
  }
  args.push(...(opt["browser-arg"] ?? []));
  const browser = await type.launch({ headless: !opt.headed, args, ...(opt.channel ? { channel: opt.channel } : {}) });
  const context = await browser.newContext({ viewport: cfg.viewport, deviceScaleFactor: cfg.dpr, ...(cfg.touch ? { hasTouch: true } : {}) });
  return { browser, context, args };
}

// docs/performance/performance-budget.md, "Time to interactive": 10 Mbit/s down, 2 Mbit/s up, 80 ms RTT.
const NETWORKS = {
  none: null,
  reference: { offline: false, latency: 80, downloadThroughput: 10e6 / 8, uploadThroughput: 2e6 / 8 },
};
if (!(cfg.network in NETWORKS)) throw new Error(`Unknown --network ${cfg.network}`);

const setThrottle = (cdp, rate) => (cdp && cfg.cpuThrottle !== 1 ? cdp.send("Emulation.setCPUThrottlingRate", { rate }) : undefined);

const CDP_KEYS = ["LayoutCount", "RecalcStyleCount", "LayoutDuration", "RecalcStyleDuration", "ScriptDuration", "TaskDuration", "JSHeapUsedSize", "Nodes", "JSEventListeners"];

async function openPage(context, base) {
  const page = await context.newPage();
  if (scenario.initScript) await page.addInitScript(scenario.initScript);
  let cdp = null;
  if (opt.browser === "chromium") {
    cdp = await context.newCDPSession(page);
    await cdp.send("Performance.enable");
    if (cfg.cpuThrottle !== 1) await cdp.send("Emulation.setCPUThrottlingRate", { rate: cfg.cpuThrottle });
    const net = NETWORKS[cfg.network];
    if (net) {
      await cdp.send("Network.enable");
      await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
      await cdp.send("Network.emulateNetworkConditions", net);
    }
  }
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto(`${base}/bench/browser/page/index.html`);
  await page.waitForFunction(() => window.__bench?.ready === true);
  // A phone's screen sleeps after its timeout without input; the page keeps it on while it runs.
  if (opt.cdp) await page.evaluate(() => navigator.wakeLock?.request("screen").catch(() => {}));
  return { page, cdp, errors };
}

async function cdpMetrics(cdp) {
  if (!cdp) return null;
  const { metrics } = await cdp.send("Performance.getMetrics");
  return Object.fromEntries(metrics.filter((m) => CDP_KEYS.includes(m.name)).map((m) => [m.name, m.value]));
}

function cpuTimes() {
  return cpus().reduce((t, c) => ({ idle: t.idle + c.times.idle, total: t.total + Object.values(c.times).reduce((a, b) => a + b, 0) }), { idle: 0, total: 0 });
}

function shuffle(xs, rand) {
  const a = xs.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = (rand() * (i + 1)) | 0;
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ---------------------------------------------------------------- main
if (opt.foreground && !opt.cdp && (!opt.headed || platform() !== "win32")) throw new Error("--foreground requires headed Windows or CDP");
const server = await startServer();
const { browser, context, args } = await launch();
const started = new Date();
const outDir = resolve(opt.out ?? join(repo, "bench/results"));
await mkdir(outDir, { recursive: true });
const stamp = started.toISOString().replace(/[:T]/g, "-").replace(/\..*$/, "");
const base = join(outDir, `${scenario.name}-${stamp}${opt.label ? `-${opt.label}` : ""}`);

const probePage = await openPage(context, server.url);
const env = {
  date: started.toISOString(),
  host: { platform: platform(), release: release(), arch: arch(), cpu: cpus()[0]?.model, cores: cpus().length, totalMemGiB: +(totalmem() / 2 ** 30).toFixed(1), node: process.version },
  browser: { name: opt.browser, version: browser.version(), channel: opt.channel ?? null, headless: opt.cdp ? false : !opt.headed, args, cdp: opt.cdp ?? null },
  page: await probePage.page.evaluate(() => window.__bench.env()),
};
// Keep the desktop browser window alive between fresh pages. A remote browser
// belongs to the device owner and disconnecting will not dispose of its tabs.
if (!opt.foreground || opt.probe || opt.cdp) await probePage.page.close();

if (opt.probe) {
  console.log(JSON.stringify(env, null, 2));
  await browser.close();
  await server.close();
  process.exit(0);
}

console.log(`${scenario.name}: ${variants.map((v) => v.label).join(" vs ")} | ${paramSets.length} param set(s) x ${cfg.rounds} rounds x ${cfg.trials} trials | ${env.browser.name} ${env.browser.version} | WebGL: ${env.page.gpu.webgl2?.renderer ?? env.page.gpu.webgl?.renderer ?? "none"}`);

const runs = [];
const monitor = opt.foreground ? windowFocus(!!opt.cdp) : null;
try {
  for (const [pi, params] of paramSets.entries()) await measureParams(pi, params);
} finally {
  monitor?.close();
  if (!probePage.page.isClosed()) await probePage.page.close().catch(() => {});
  await browser.close();
  await server.close();
}

async function measureParams(pi, params) {
  // One iteration count for every variant: per-iteration time includes the
  // fixed per-trial sync cost divided by the count, so different counts bias
  // the comparison (an A/A run with per-variant counts reported a 10% "win").
  // Auto mode sizes it from the baseline in a separate, discarded page.
  let iterations = cfg.iterations;
  if (iterations === "auto") {
    const p = await openPage(context, server.url);
    try {
      await p.page.evaluate((u) => window.__bench.load(u), variants[0].url);
      const checkFocus = await monitor?.begin(p.page);
      await p.page.evaluate(([params]) => window.__bench.setup(params, -1), [params]);
      await p.page.evaluate(([n, t]) => window.__bench.warmup(n, t), [1, cfg.warmup]);
      iterations = await p.page.evaluate((t) => window.__bench.autoIterations(t), cfg.targetMs);
      await checkFocus?.();
      await p.page.evaluate(() => window.__bench.teardown());
    } finally {
      await p.page.close();
    }
  }
  const state = variants.map((v) => ({ ...v, rounds: [], roundInfo: [], iterations, error: null, page: null }));
  const roundLoad = [];
  for (let r = 0; r < cfg.rounds; r++) {
    const rand = rng(cfg.seed * 7919 + pi * 104729 + r);
    const order = shuffle(state, rand);
    const cpu0 = cpuTimes();
    let calibration = null;
    for (const v of order) {
      if (v.error) continue;
      let p = v.page;
      try {
        if (!p) {
          p = await openPage(context, server.url);
          if (opt.diagnostics) {
            await p.cdp.send("Profiler.enable");
            await p.cdp.send("Profiler.startPreciseCoverage", { callCount: true, detailed: false });
            await p.cdp.send("Profiler.start");
          }
          await p.page.evaluate((u) => window.__bench.load(u), v.url);
          if (cfg.reusePage) v.page = p;
        }
        // A reused Android tab may have been hidden since the previous variant.
        // Activate it before calibration or setup, outside the timed trajectory.
        if (opt.cdp && cfg.reusePage && !monitor) {
          await p.page.bringToFront();
          await p.page.waitForFunction(() => !document.hidden, undefined, { timeout: 5000 });
        }
        const checkFocus = await monitor?.begin(p.page);
        if (calibration === null) calibration = await p.page.evaluate(() => window.__bench.calibrate());
        if (cfg.unthrottledSetup) await setThrottle(p.cdp, 1);
        const { setupMs } = await p.page.evaluate(([params, r]) => window.__bench.setup(params, r), [params, r]);
        if (cfg.unthrottledSetup) await setThrottle(p.cdp, cfg.cpuThrottle);
        await p.page.evaluate(([n, t]) => window.__bench.warmup(n, t), [v.iterations, cfg.warmup]);
        const before = await cdpMetrics(p.cdp);
        const res = await p.page.evaluate(([n, t]) => window.__bench.trials(n, t), [v.iterations, cfg.trials]);
        const after = await cdpMetrics(p.cdp);
        const foreground = await checkFocus?.();
        const memory = opt.memory ? await p.page.evaluate(() => window.__bench.memory()) : null;
        await p.page.evaluate(() => window.__bench.teardown());
        if (opt.diagnostics) {
          const { profile } = await p.cdp.send("Profiler.stop");
          const { result } = await p.cdp.send("Profiler.takePreciseCoverage");
          await p.cdp.send("Profiler.stopPreciseCoverage");
          const coverage = result.filter(s => s.url.startsWith(server.url + "/"));
          await writeFile(`${base}-${pi}-${r}-${state.indexOf(v)}.profile.json`, JSON.stringify({ params, profile, coverage }));
        }
        const cdp = before && after ? Object.fromEntries(CDP_KEYS.map((k) => [k, k === "JSHeapUsedSize" || k === "Nodes" ? after[k] : after[k] - before[k]])) : null;
        v.rounds.push(res.samples);
        v.roundInfo.push({ round: r, foreground, setupMs, custom: res.custom, metrics: res.metrics, loaf: res.loaf, info: res.info, cdp, memory, errors: p.errors.splice(0) });
      } catch (e) {
        if (monitor) {
          // Reject the entire session, including incomplete pairs.
          for (const arm of state) await arm.page?.page.close().catch(() => {});
          throw e;
        }
        v.error = String(e?.message ?? e).split("\n")[0];
        console.warn(`  ${v.label}: ${v.error} (skipping this variant)`);
      } finally {
        if (!cfg.reusePage && p) await p.page.close().catch(() => {});
      }
    }
    const cpu1 = cpuTimes();
    const busy = 1 - (cpu1.idle - cpu0.idle) / Math.max(1, cpu1.total - cpu0.total);
    roundLoad.push({ round: r, order: order.map((v) => v.label), calibrationMs: calibration, hostCpuBusy: busy, freeMemGiB: +(freemem() / 2 ** 30).toFixed(2) });
    process.stdout.write(`  ${JSON.stringify(params)} round ${r + 1}/${cfg.rounds} cpu ${(busy * 100).toFixed(0)}% calib ${calibration?.toFixed(2)} ms${process.stdout.isTTY ? "\r" : "\n"}`);
  }
  for (const v of state) await v.page?.page.close().catch(() => {});
  if (process.stdout.isTTY) process.stdout.write("\n");
  runs.push({ params, variants: state.map(({ page, ...v }) => v), roundLoad });
}

// ---------------------------------------------------------------- analysis
const statOpts = { seed: cfg.seed };
const comparisons = [];
for (const run of runs) {
  for (const v of run.variants) v.summary = v.rounds.length ? describe(v.rounds.flat(), statOpts) : null;
  const [base, ...rest] = run.variants;
  for (const v of rest) {
    if (!base.rounds.length || !v.rounds.length) continue;
    // Keep only rounds where both produced data so the clustered bootstrap stays paired.
    const both = base.roundInfo.map((info, i) => [i, v.roundInfo.findIndex((o) => o.round === info.round)]).filter(([, j]) => j >= 0);
    const a = both.map(([i]) => base.rounds[i]);
    const b = both.map(([, j]) => v.rounds[j]);
    comparisons.push({ run, v, a, b, raw: compare(a, b, { alpha: cfg.alpha, equivalence: cfg.equivalence, seed: cfg.seed }) });
  }
}
const adjusted = holm(comparisons.map((c) => c.raw.mannWhitney.p));
comparisons.forEach((c, i) => {
  c.v.comparison = { baseline: c.run.variants[0].label, ...compare(c.a, c.b, { alpha: cfg.alpha, equivalence: cfg.equivalence, seed: cfg.seed, pAdjusted: adjusted[i] }) };
});

// ---------------------------------------------------------------- output
const fmt = (x, d = 3) => (Number.isFinite(x) ? (Math.abs(x) >= 100 ? x.toFixed(1) : Math.abs(x) >= 1 ? x.toFixed(d - 1) : x.toPrecision(d)) : "n/a");
const ci = (i) => `${fmt(i.estimate)} [${fmt(i.lo)}, ${fmt(i.hi)}]`;
const pct = (x) => (Number.isFinite(x) ? `${(x * 100).toFixed(1)}%` : "n/a");
const medianOf = (xs) => {
  const s = xs.filter(Number.isFinite).sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : NaN;
};

const lines = [];
lines.push(`# Browser bench: ${scenario.name}`, "");
if (scenario.description) lines.push(scenario.description, "");
lines.push(
  `- Date: ${env.date}`,
  `- Host: ${env.host.platform} ${env.host.release} ${env.host.arch}, ${env.host.cpu} (${env.host.cores} logical), ${env.host.totalMemGiB} GiB, Node ${env.host.node}`,
  opt.cdp
    ? `- Browser: ${env.browser.name} ${env.browser.version} over CDP (${opt.cdp}): the device's own GPU and CPU, viewport ${env.page.viewport?.width}x${env.page.viewport?.height} @ dpr ${env.page.devicePixelRatio}, network ${cfg.network}`
    : `- Browser: ${env.browser.name} ${env.browser.version}${env.browser.channel ? ` (${env.browser.channel})` : ""}, ${env.browser.headless ? "headless" : "headed"}, GPU preset \`${cfg.gpu}\`, CPU throttle ${cfg.cpuThrottle}x${cfg.unthrottledSetup ? " (setup at 1x)" : ""}, network ${cfg.network}, viewport ${cfg.viewport.width}x${cfg.viewport.height} @ dpr ${cfg.dpr}${cfg.touch ? ", touch screen" : ""}`,
  `- WebGL2: ${env.page.gpu.webgl2?.renderer ?? "unavailable"}; WebGPU: ${env.page.gpu.webgpu?.adapter === null ? "no adapter" : env.page.gpu.webgpu ? [env.page.gpu.webgpu.vendor, env.page.gpu.webgpu.architecture, env.page.gpu.webgpu.description].filter(Boolean).join(" ") || "adapter without info" : "unavailable"}${env.page.gpu.webgpu?.isFallbackAdapter ? " (fallback adapter)" : ""}`,
  `- Timer: cross-origin isolated ${env.page.crossOriginIsolated}, resolution ${fmt(env.page.timerResolutionMs * 1000)} us`,
  `- Design: ${cfg.rounds} interleaved rounds (random order per round, fresh page per variant run${cfg.reusePage ? " disabled" : ""}), ${cfg.warmup} warmup + ${cfg.trials} timed trials per variant per round, seed ${cfg.seed}`,
  `- Verdict rule: Holm-adjusted Mann-Whitney p < ${cfg.alpha} and the ${Math.round((1 - cfg.alpha) * 100)}% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-${cfg.equivalence * 100}%. Ratios are candidate / baseline (below 1 is faster).`,
  "",
);
for (const run of runs) {
  const unit = run.variants.some((v) => v.roundInfo[0]?.custom) ? "ms per sample" : "ms per iteration";
  lines.push(`## ${Object.keys(run.params).length ? Object.entries(run.params).map(([k, v]) => `${k}=${JSON.stringify(v)}`).join(", ") : "default parameters"}`, "");
  if (opt.foreground) {
    const observations = run.variants.flatMap((v) => v.roundInfo.map((r) => r.foreground));
    const checks = observations.reduce((n, r) => n + (r.checks ?? 0), 0);
    lines.push(`All ${observations.length} variant runs retained page focus and visibility.` +
      (checks ? ` The benchmark window passed ${checks} Windows foreground checks.` : ""), "");
  }
  lines.push(`| Variant | Iterations/trial | n | Median ${unit} [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |`);
  lines.push("|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|");
  for (const v of run.variants) {
    if (v.error && !v.summary) {
      lines.push(`| ${v.label} | | | error: ${v.error} | | | | | | | | |`);
      continue;
    }
    const s = v.summary;
    const c = v.comparison;
    lines.push(
      `| ${v.label}${c ? "" : " (baseline)"} | ${v.iterations} | ${s.n} | ${ci(s.median)} | ${ci(s.p95)} | ${pct(s.outlierFraction)} | ${c ? ci(c.medianRatio) : ""} | ${c ? ci(c.p95Ratio) : ""} | ${c ? fmt(c.mannWhitney.pAdjusted) : ""} | ${c ? `${c.roundsCandidateFaster}/${c.roundRatios.length}` : ""} | ${c ? `+/-${pct(c.mde)}` : ""} | ${c ? `**${c.verdict}**${c.clustered ? "" : " (unclustered)"}` : ""} |`,
    );
  }
  lines.push("");
  const cdpRows = run.variants.filter((v) => v.roundInfo.some((i) => i.cdp));
  if (cdpRows.length) {
    lines.push("Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):", "");
    lines.push("| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |");
    lines.push("|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|");
    for (const v of cdpRows) {
      const m = (f) => medianOf(v.roundInfo.map(f));
      lines.push(
        `| ${v.label} | ${fmt(m((i) => i.setupMs))} | ${fmt(m((i) => i.cdp?.LayoutCount))} | ${fmt(m((i) => i.cdp?.RecalcStyleCount))} | ${fmt(m((i) => i.cdp?.LayoutDuration * 1000))} | ${fmt(m((i) => i.cdp?.RecalcStyleDuration * 1000))} | ${fmt(m((i) => i.cdp?.ScriptDuration * 1000))} | ${fmt(m((i) => i.cdp?.JSHeapUsedSize / 2 ** 20))} | ${fmt(m((i) => i.cdp?.Nodes))} | ${fmt(m((i) => i.loaf.count))} | ${fmt(m((i) => i.loaf.totalMs))} |`,
      );
    }
    lines.push("");
  }
  // The backend each variant's editor drew with (its own metrics.renderer, else the editors still
  // mounted after the trials); "unset" is a build without render backends, which draws with Canvas 2D.
  const used = run.variants.map((v) => {
    const seen = new Set(v.roundInfo.flatMap((i) => [i.metrics?.renderer, i.info?.renderers].flat(Infinity)).filter((x) => typeof x === "string"));
    return seen.size ? `${v.label}: ${[...seen].join(", ")}` : null;
  }).filter(Boolean);
  if (used.length) lines.push(`Renderer used: ${used.join("; ")}.`, "");
  const calib = run.roundLoad.map((l) => l.calibrationMs).filter(Number.isFinite);
  const busy = run.roundLoad.map((l) => l.hostCpuBusy);
  const cm = medianOf(calib);
  const noisy = run.roundLoad.filter((l) => l.calibrationMs > cm * 1.25).map((l) => l.round + 1);
  lines.push(
    `Machine load: calibration loop median ${fmt(cm)} ms (min ${fmt(Math.min(...calib))}, max ${fmt(Math.max(...calib))}); host CPU busy median ${pct(medianOf(busy))} (max ${pct(Math.max(...busy))}, includes the browser under test).${noisy.length ? ` Rounds over 1.25x the median calibration: ${noisy.join(", ")}.` : ""}`,
    "",
  );
  const errs = run.variants.flatMap((v) => v.roundInfo.flatMap((i) => i.errors.map((e) => `${v.label}: ${e}`)));
  if (errs.length) lines.push("Page errors:", "", ...[...new Set(errs)].slice(0, 10).map((e) => `- ${e}`), "");
}

await writeFile(`${base}.json`, JSON.stringify({ scenario: { ...scenario }, config: cfg, env, runs, diagnostics: !!opt.diagnostics }, null, 1) + "\n");
await writeFile(`${base}.md`, lines.join("\n"));
console.log(lines.join("\n"));
console.log(`\nWrote ${relative(repo, base)}.json and .md`);

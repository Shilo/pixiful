// Checks the built package against docs/performance/performance-budget.md:
//   loader entry (dist/index.js + its static imports)        ≤ 3 KiB gzip
//   main async editor chunk (mount-*.js)                      ≤ 65 KiB gzip
//   everything reached on first interaction (loader + editor) ≤ 84 KiB gzip
// The lazy GIF encoder module must stay out of the initial graph, and the loader must request every chunk
// the editor chunk imports directly together with it (always enforced). Run after `npm run build:lib`.
//
// AI (docs/architecture/ai-providers.md §13): no module under src/ai/ or src/ui/ai/ may reach the
// first-interaction graph, and the dist/ai*.js entries must not load the editor (mount or core);
// both are always enforced. The lazy AI surface and each AI entry are reported against the soft targets
// in docs/performance/performance-budget.md#ai (measured 6 December 2026 plus small headroom).
//
// The size budgets are targets, not hard limits (owner decision): going over prints
// "OVER" so the growth is visible and deliberate, but does not fail the build. Pass
// --strict to fail on any budget. Keeping the GIF encoder module lazy is always enforced.
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { gzipSync } from "node:zlib";
import { pathToFileURL } from "node:url";

const args = process.argv.slice(2);
const strict = args.includes("--strict");
const dist = resolve(args.find((a) => !a.startsWith("--")) ?? join(import.meta.dirname, "..", "dist"));
const gz = (file) => gzipSync(readFileSync(file)).length;
const read = (file) => readFileSync(file, "utf8");
// Minified output puts several imports on one line and may quote with backticks.
const staticSpecifiers = (file) => [...read(file).matchAll(/(?:^|[;}\s])(?:import|export)\s*(?:[\w$*{}\s,]*?\s*from\s*)?["'`]([^"'`]+)["'`]/g)].map((m) => m[1]);
const relativePaths = (file, specifiers) => specifiers.filter((path) => path.startsWith(".")).map((path) => join(dirname(file), path));
const staticImports = (file) => relativePaths(file, staticSpecifiers(file));
const dynamicImports = (file) => relativePaths(file, [...read(file).matchAll(/import\(\s*["'`]([^"'`]+)["'`]\s*\)/g)].map((m) => m[1]));

/** A file plus everything it imports statically. */
function graph(entry, seen = new Set()) {
  if (seen.has(entry)) return seen;
  seen.add(entry);
  for (const dep of staticImports(entry)) graph(dep, seen);
  return seen;
}

const loader = graph(join(dist, "index.js"));
const mount = dynamicImports(join(dist, "index.js")).find((f) => /mount-/.test(f));
if (!mount) throw new Error("No lazy mount chunk found in dist/index.js");
const editor = graph(mount);
const firstInteraction = new Set([...loader, ...editor]);

const sum = (files) => [...files].reduce((n, f) => n + gz(f), 0);
const kib = (n) => `${(n / 1024).toFixed(2)} KiB`;
const results = [
  ["Loader entry", sum(loader), 3 * 1024],
  ["Editor chunk", gz(mount), 65 * 1024],
  ["First interaction (aggregate)", sum(firstInteraction), 84 * 1024],
];
let failed = false;
const metadata = join(dist, "version.js");
if (staticSpecifiers(metadata).length || /\bimport\s*\(/.test(read(metadata))) {
  failed = true;
  console.log("FAIL version entry loads another module");
} else console.log("ok   version entry loads no other modules");
// src/index.ts repeats src/version.ts's two strings so index.js loads nothing; both entries must report the same.
const stamped = await import(pathToFileURL(metadata).href);
const loaderText = read(join(dist, "index.js"));
const detailsTail = stamped.pixifulVersionDetails.slice(`Pixiful ${stamped.pixifulVersion}`.length);
if (!loaderText.includes(`\`${stamped.pixifulVersion}\``) && !loaderText.includes(`"${stamped.pixifulVersion}"`) || !loaderText.includes(detailsTail)) {
  failed = true;
  console.log("FAIL index.js and version.js report different versions");
} else console.log("ok   index.js and version.js report the same version");
// The loader imports nothing statically, so a cold mount requests the editor as soon as index.js runs
// (the error classes live in index.js, see src/errors.ts); a static import would add a round trip.
const loaderImports = staticImports(join(dist, "index.js"));
if (loaderImports.length) {
  failed = true;
  console.log(`FAIL loader entry statically imports ${loaderImports.map((f) => relative(dist, f).replace(/\\/g, "/")).join(", ")}`);
} else console.log("ok   loader entry statically imports no other modules");
for (const [name, size, budget] of results) {
  const ok = size <= budget;
  if (!ok && strict) failed = true;
  console.log(`${ok ? "ok  " : strict ? "FAIL" : "OVER"} ${name}: ${kib(size)} (${size} B) of ${kib(budget)} target${ok ? "" : ` (+${kib(size - budget)})`}`);
}
// Every chunk the editor chunk imports is requested together with it (src/element.ts, loadEditorChunk),
// so a cold mount does not wait for the editor chunk to arrive before asking for core.js.
const requestedWithEditor = new Set([...loader, ...dynamicImports(join(dist, "index.js"))]);
const late = staticImports(mount).filter((f) => !requestedWithEditor.has(f));
if (late.length) {
  failed = true;
  console.log(`FAIL editor imports requested only after the editor chunk arrives (${late.map((f) => relative(dist, f).replace(/\\/g, "/")).join(", ")})`);
} else console.log("ok   every chunk the editor chunk imports is requested together with it");
const gifInInitial = [...firstInteraction].some((f) => /gif-encode/.test(f));
if (gifInInitial) {
  failed = true;
  console.log("FAIL GIF encoder module (gif-encode) is in the initial graph");
} else console.log("ok   GIF encoder module (gif-encode) stays out of the initial graph");
// The GIF codec itself (src/core/gif.ts) is part of the public core entry, which the editor
// imports statically, so it does load on first interaction. Report it so the cost stays visible.
for (const f of firstInteraction) {
  let map;
  try { map = JSON.parse(read(`${f}.map`)); } catch { continue; }
  if (map.sources.some((s) => /core[\\/]gif\.ts$/.test(s))) {
    console.log(`info GIF codec (src/core/gif.ts) ships inside ${relative(dist, f).replace(/\\/g, "/")}, the shared core entry`);
  }
}

// ───────── AI ─────────
const sourcesOf = (f) => {
  try { return JSON.parse(read(`${f}.map`)).sources; } catch { return []; }
};
const AI_SOURCE = /src[\\/](ai|ui[\\/]ai)[\\/]/;
// The guard reads source maps, so a file without one cannot be checked: fail closed.
const unmapped = [...firstInteraction].filter((f) => !sourcesOf(f).length);
const aiInInitial = [...firstInteraction].filter((f) => sourcesOf(f).some((s) => AI_SOURCE.test(s)));
if (unmapped.length) {
  failed = true;
  console.log(`FAIL no source map to check for AI code (${unmapped.map((f) => relative(dist, f).replace(/\\/g, "/")).join(", ")})`);
} else if (aiInInitial.length) {
  failed = true;
  console.log(`FAIL AI code is in the initial graph (${aiInInitial.map((f) => relative(dist, f).replace(/\\/g, "/")).join(", ")})`);
} else console.log("ok   AI code (src/ai, src/ui/ai) stays out of the initial graph");
const aiEntries = readdirSync(dist).filter((f) => /^ai(-[\w-]+)?\.js$/.test(f)).map((f) => join(dist, f));
const coreEntry = join(dist, "core.js");
for (const entry of aiEntries) {
  const name = relative(dist, entry);
  const loadsEditor = [...graph(entry)].some((f) => f === coreEntry || /mount-/.test(f));
  if (loadsEditor) {
    failed = true;
    console.log(`FAIL ${name} loads the editor (mount or core chunk)`);
  }
}
if (aiEntries.length) console.log(`ok   ${aiEntries.length} AI entries checked for editor imports`);
// AI off is a promise (public-api.md §9): a host that never imports `pixiful/ai` ships no provider
// address. Nothing the editor can load, lazily or not, may name one; only the pixiful/ai entries do.
function everything(entry, seen = new Set()) {
  if (seen.has(entry)) return seen;
  seen.add(entry);
  for (const dep of [...staticImports(entry), ...dynamicImports(entry)]) everything(dep, seen);
  return seen;
}
const PROVIDER_HOST = /pixellab\.ai|api\.openai\.com|generativelanguage\.googleapis\.com/;
const naming = [...everything(join(dist, "index.js"))].filter((f) => PROVIDER_HOST.test(read(f)));
if (naming.length) {
  failed = true;
  console.log(`FAIL a provider address ships without pixiful/ai (${naming.map((f) => relative(dist, f).replace(/\\/g, "/")).join(", ")})`);
} else console.log("ok   no provider address in anything the editor loads without pixiful/ai");
const report = (name, size, budget) => {
  const ok = size <= budget;
  if (!ok && strict) failed = true;
  console.log(`${ok ? "ok  " : strict ? "FAIL" : "OVER"} ${name}: ${kib(size)} (${size} B) of ${kib(budget)} target${ok ? "" : ` (+${kib(size - budget)})`}`);
};
const surface = [...firstInteraction].flatMap(dynamicImports).find((f) => sourcesOf(f).some((s) => /src[\\/]ui[\\/]ai[\\/]ai-surface\.ts$/.test(s)));
const surfaceSize = surface ? sum([...graph(surface)].filter((f) => !firstInteraction.has(f))) : 0;
// Round 5: 32 KiB, for the round-5 layout and its live functional fixes (see the budget doc).
if (surface) report("AI surface (lazy)", surfaceSize, 37.5 * 1024);
else console.log("info no lazy AI surface chunk found");
// The key dialog and the first-send notice load on their own the first time one opens (setup, or a first send).
const dialogs = surface && dynamicImports(surface).find((f) => sourcesOf(f).some((s) => /src[\\/]ui[\\/]ai[\\/]ai-dialogs\.ts$/.test(s)));
if (dialogs) report("AI key dialog and notice (lazy)", sum([...graph(dialogs)].filter((f) => !firstInteraction.has(f) && !graph(surface).has(f))), 4.4 * 1024);
// The ▾ popover (model, options, More, Colors) loads the first time it opens; a run from the bar never needs it.
const popover = surface && dynamicImports(surface).find((f) => sourcesOf(f).some((s) => /src[\\/]ui[\\/]ai[\\/]ai-pop\.ts$/.test(s)));
if (popover) report("AI popover (lazy)", sum([...graph(popover)].filter((f) => !firstInteraction.has(f) && !graph(surface).has(f))), 3.75 * 1024);
let largestAdapter = 0;
let largestGraph = new Set();
for (const entry of aiEntries) {
  const name = relative(dist, entry);
  const size = sum(graph(entry));
  // Each entry with every chunk it loads (the shared ai-http, ai-error, ai-shared, ai-image and ai-parts chunks included).
  const budget = { "ai.js": 1.6, "ai-sdk.js": 2.8, "ai-http.js": 2.1, "ai-pixellab.js": 14.3, "ai-openai.js": 5.1, "ai-gemini.js": 4.7 }[name] ?? 2;
  const kb = budget * 1024;
  if (/^ai-(?!sdk|http)/.test(name) && size > largestAdapter) [largestAdapter, largestGraph] = [size, graph(entry)];
  report(`AI entry ${name}`, size, kb);
}
// What the first run downloads: the surface and the largest adapter, each shared chunk once (round 5; it was
// counted twice before, which the round-5 split of ai-normalize and ai-parts into shared chunks made larger).
const firstUse = new Set([...graph(surface ?? ""), ...largestGraph].filter((f) => f && !firstInteraction.has(f)));
if (surface && largestAdapter) report("First AI use (surface + largest adapter)", sum(firstUse), 47.7 * 1024);
process.exit(failed ? 1 : 0);

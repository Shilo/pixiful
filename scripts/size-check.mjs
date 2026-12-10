// Checks the built package against docs/performance/performance-budget.md:
//   loader entry (dist/index.js + its static imports)        ≤ 3 KiB gzip
//   main async editor chunk (mount-*.js)                      ≤ 121 KiB gzip
//   everything reached on first interaction (loader + editor) ≤ 145 KiB gzip
// The lazy GIF encoder, Aseprite codec, blend modes and rare dialogs must stay out of the initial
// graph; the rare dialogs chunk, prefetched in idle time, and the host controller get info lines. Lazy
// render backend chunks (src/ui/render/*, e.g. a WebGPU backend) get a line of their own, so bytes
// moved behind an import() stay visible (docs/research/stack-refactor/07-challenge.md R8).
// Run after `npm run build:lib`.
//
// AI (docs/architecture/ai-providers.md §13): no module under src/ai/ or src/ui/ai/ may reach the
// first-interaction graph, and the dist/ai*.js entries must not load the editor (mount or core);
// both are always enforced. The lazy AI surface and each AI entry are reported against the soft targets
// in docs/performance/performance-budget.md#ai (measured 6 December 2026 plus small headroom).
//
// The size budgets are targets, not hard limits (owner decision): going over prints
// "OVER" so the growth is visible and deliberate, but does not fail the build. Pass
// --strict to fail on any budget. Keeping those modules lazy is always enforced.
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
  ["Editor chunk", gz(mount), 121 * 1024],
  ["First interaction (aggregate)", sum(firstInteraction), 145 * 1024],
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
// Lazy chunks of render backends: whatever the editor graph imports dynamically from src/ui/render/.
const lazy = new Set([...firstInteraction].flatMap(dynamicImports).filter((f) => !firstInteraction.has(f)));
let renderChunks = 0;
for (const chunk of lazy) {
  const files = [...graph(chunk)].filter((f) => !firstInteraction.has(f));
  let sources = [];
  for (const f of files) {
    try { sources = sources.concat(JSON.parse(read(`${f}.map`)).sources); } catch { /* no map */ }
  }
  if (!sources.some((s) => /ui[\\/]render[\\/]/.test(s))) continue;
  renderChunks++;
  console.log(`info Lazy render backend ${relative(dist, chunk).replace(/\\/g, "/")}:${kib(sum(files))} (${sum(files)} B), loaded only when that backend is used`);
}
if (!renderChunks) console.log("info No lazy render backend chunks (WebGL 2 ships in the editor chunk)");
// The rare dialogs (src/ui/lazy-dialogs.ts) are fetched in idle time after the first frame, so
// they are not part of first interaction; the line keeps the bytes moved there visible.
const idleChunks = [...lazy].filter((f) => /rare-dialogs-/.test(f));
const idleFiles = new Set(idleChunks.flatMap((f) => [...graph(f)]).filter((f) => !firstInteraction.has(f)));
if (!idleChunks.length) {
  failed = true;
  console.log("FAIL rare dialogs chunk (src/ui/rare-dialogs.ts) not found among the editor's lazy imports");
} else console.log(`info Idle prefetch (rare dialogs): ${kib(sum(idleFiles))} (${sum(idleFiles)} B); first interaction plus it: ${kib(sum(firstInteraction) + sum(idleFiles))}`);
const controller = [...lazy].find((f) => /controller-/.test(f));
if (controller) {
  const files = [...graph(controller)].filter((f) => !firstInteraction.has(f));
  console.log(`info Host controller ${relative(dist, controller).replace(/\\/g, "/")}: ${kib(sum(files))} (${sum(files)} B), loaded at mount by hosts that call controller()`);
}
const gifInInitial = [...firstInteraction].some((f) => /gif-encode/.test(f));
if (gifInInitial) {
  failed = true;
  console.log("FAIL GIF encoder module (gif-encode) is in the initial graph");
} else console.log("ok   GIF encoder module (gif-encode) stays out of the initial graph");
// The Aseprite codec and the blend modes load only when a document needs them; the rare dialogs
// only in idle time or when one opens.
const sourcesOf = (f) => {
  try {
    return JSON.parse(read(`${f}.map`)).sources;
  } catch {
    return [];
  }
};
for (const [label, pattern] of [
  ["Aseprite codec (src/io/aseprite)", /io[\\/]aseprite[\\/]/],
  ["blend modes (src/core/blend.ts)", /core[\\/]blend\.ts$/],
  ["rare dialogs (export, recovery and document dialogs)", /ui[\\/](export-dialog|recovery-dialog|document-dialogs)\.ts$/],
]) {
  if ([...firstInteraction].some((f) => sourcesOf(f).some((s) => pattern.test(s)))) {
    failed = true;
    console.log(`FAIL ${label} is in the initial graph`);
  } else console.log(`ok   ${label} stays out of the initial graph`);
}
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
// sourcesOf (above) reads a file's source map.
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
if (surface) report("AI surface (lazy)", surfaceSize, 47.9 * 1024);
else console.log("info no lazy AI surface chunk found");
// The key dialog and the first-send notice load on their own the first time one opens (setup, or a first send).
const dialogs = surface && dynamicImports(surface).find((f) => sourcesOf(f).some((s) => /src[\\/]ui[\\/]ai[\\/]ai-dialogs\.ts$/.test(s)));
if (dialogs) report("AI key dialog and notice (lazy)", sum([...graph(dialogs)].filter((f) => !firstInteraction.has(f) && !graph(surface).has(f))), 4.4 * 1024);
// The ▾ popover (model, options, More, Colors) loads the first time it opens; a run from the bar never needs it.
const popover = surface && dynamicImports(surface).find((f) => sourcesOf(f).some((s) => /src[\\/]ui[\\/]ai[\\/]ai-pop\.ts$/.test(s)));
if (popover) report("AI popover (lazy)", sum([...graph(popover)].filter((f) => !firstInteraction.has(f) && !graph(surface).has(f))), 4.15 * 1024);
// Attached pictures (sizing, tokens and their styles) load the first time one is attached.
const pics = surface && dynamicImports(surface).find((f) => sourcesOf(f).some((s) => /src[\\/]ui[\\/]ai[\\/]ai-pics\.ts$/.test(s)));
if (pics) report("AI attached pictures (lazy)", sum([...graph(pics)].filter((f) => !firstInteraction.has(f) && !graph(surface).has(f))), 2.65 * 1024);
let largestAdapter = 0;
let largestGraph = new Set();
for (const entry of aiEntries) {
  const name = relative(dist, entry);
  const size = sum(graph(entry));
  // Each entry with every chunk it loads (the shared ai-http, ai-error, ai-shared, ai-image and ai-parts chunks included).
  const budget = { "ai.js": 1.8, "ai-sdk.js": 2.8, "ai-http.js": 2.1, "ai-pixellab.js": 18.7, "ai-openai.js": 8.55, "ai-gemini.js": 7.8 }[name] ?? 2;
  const kb = budget * 1024;
  if (/^ai-(?!sdk|http)/.test(name) && size > largestAdapter) [largestAdapter, largestGraph] = [size, graph(entry)];
  report(`AI entry ${name}`, size, kb);
}
// What the first run downloads: the surface and the largest adapter, each shared chunk once (round 5; it was
// counted twice before, which the round-5 split of ai-normalize and ai-parts into shared chunks made larger).
// The words: one file per language for the editor (English is inside the editor chunk) and one for the AI tool,
// requested when that language shows. A first AI use in English downloads the tool's English words with the surface.
// A catalog chunk is named after its language and is data only (no sources in its map); the AI tool's has the
// aiSetup group. Being among the lazy imports, none of them is in the initial graph.
const catalogChunks = [...lazy].filter((f) => /[\\/](?:en|de|es|fr|id|ja|ko|pt-BR|tr|zh-Hans)-[\w-]{8}\.js$/.test(f) && !sourcesOf(f).length);
const editorWords = catalogChunks.filter((f) => !/\baiSetup\b/.test(read(f)));
const aiWords = catalogChunks.filter((f) => /\baiSetup\b/.test(read(f)));
const aiEnglish = aiWords.filter((f) => /[\\/]en-[\w-]{8}\.js$/.test(f));
const largest = (files) => Math.max(0, ...files.map(gz));
if (editorWords.length !== 9 || aiWords.length !== 10 || aiEnglish.length !== 1) {
  failed = true;
  console.log(`FAIL expected 9 lazy editor catalogs and 10 lazy AI catalogs, found ${editorWords.length} and ${aiWords.length}`);
} else {
  console.log(`info Another language (lazy): the editor's words up to ${kib(largest(editorWords))}, the AI tool's up to ${kib(largest(aiWords))}, each requested when that language shows`);
  report("AI words in English (lazy)", sum(aiEnglish), 8.5 * 1024);
}
const firstUse = new Set([...graph(surface ?? ""), ...largestGraph, ...aiEnglish].filter((f) => f && !firstInteraction.has(f)));
if (surface && largestAdapter) report("First AI use (surface + largest adapter + English words)", sum(firstUse), 70 * 1024);
process.exit(failed ? 1 : 0);

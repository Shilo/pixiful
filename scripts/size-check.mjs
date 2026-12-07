// Checks the built package against docs/performance/performance-budget.md:
//   loader entry (dist/index.js + its static imports)        ≤ 3 KiB gzip
//   main async editor chunk (mount-*.js)                      ≤ 103 KiB gzip
//   everything reached on first interaction (loader + editor) ≤ 127 KiB gzip
// The lazy GIF encoder, Aseprite codec, blend modes and rare dialogs must stay out of the initial
// graph; the rare dialogs chunk, prefetched in idle time, and the host controller get info lines. Lazy
// render backend chunks (src/ui/render/*, e.g. a WebGPU backend) get a line of their own, so bytes
// moved behind an import() stay visible (docs/research/stack-refactor/07-challenge.md R8).
// Run after `npm run build:lib`.
//
// The size budgets are targets, not hard limits (owner decision): going over prints
// "OVER" so the growth is visible and deliberate, but does not fail the build. Pass
// --strict to fail on any budget. Keeping those modules lazy is always enforced.
import { readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { gzipSync } from "node:zlib";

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
  ["Editor chunk", gz(mount), 103 * 1024],
  ["First interaction (aggregate)", sum(firstInteraction), 127 * 1024],
];
let failed = false;
const metadata = join(dist, "version.js");
if (staticSpecifiers(metadata).length || /\bimport\s*\(/.test(read(metadata))) {
  failed = true;
  console.log("FAIL version entry loads another module");
} else console.log("ok   version entry loads no other modules");
for (const [name, size, budget] of results) {
  const ok = size <= budget;
  if (!ok && strict) failed = true;
  console.log(`${ok ? "ok  " : strict ? "FAIL" : "OVER"} ${name}: ${kib(size)} (${size} B) of ${kib(budget)} target${ok ? "" : ` (+${kib(size - budget)})`}`);
}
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
process.exit(failed ? 1 : 0);

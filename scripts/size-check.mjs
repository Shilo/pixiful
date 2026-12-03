// Checks the built package against docs/performance/performance-budget.md:
//   loader entry (dist/index.js + its static imports)        ≤ 3 KiB gzip
//   main async editor chunk (mount-*.js)                      ≤ 70 KiB gzip
//   everything reached on first interaction (loader + editor) ≤ 90 KiB gzip
// GIF code must stay out of the initial graph. Run after `npm run build:lib`.
//
// The size budgets are targets, not hard limits (owner decision): going over prints
// "OVER" so the growth is visible and deliberate, but does not fail the build. Pass
// --strict to fail on any budget. Keeping the GIF encoder lazy is always enforced.
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { gzipSync } from "node:zlib";

const args = process.argv.slice(2);
const strict = args.includes("--strict");
const dist = resolve(args.find((a) => !a.startsWith("--")) ?? join(import.meta.dirname, "..", "dist"));
const gz = (file) => gzipSync(readFileSync(file)).length;
const read = (file) => readFileSync(file, "utf8");
const staticImports = (file) => [...read(file).matchAll(/^import\s[^"']*["'](\.[^"']+)["']/gm)].map((m) => join(dirname(file), m[1]));
const dynamicImports = (file) => [...read(file).matchAll(/import\(["'](\.[^"']+)["']\)/g)].map((m) => join(dirname(file), m[1]));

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
  ["Editor chunk", gz(mount), 70 * 1024],
  ["First interaction (aggregate)", sum(firstInteraction), 90 * 1024],
];
let failed = false;
for (const [name, size, budget] of results) {
  const ok = size <= budget;
  if (!ok && strict) failed = true;
  console.log(`${ok ? "ok  " : strict ? "FAIL" : "OVER"} ${name}: ${kib(size)} (${size} B) of ${kib(budget)} target${ok ? "" : ` (+${kib(size - budget)})`}`);
}
const gifInInitial = [...firstInteraction].some((f) => /gif-encode/.test(f));
if (gifInInitial) {
  failed = true;
  console.log("FAIL GIF encoder is in the initial graph");
} else console.log("ok   GIF encoder stays out of the initial graph");
process.exit(failed ? 1 : 0);

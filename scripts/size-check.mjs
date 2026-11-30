// Checks the built package against docs/performance/performance-budget.md:
//   loader entry (dist/index.js + its static imports)        ≤ 3 KiB gzip
//   main async editor chunk (mount-*.js)                      ≤ 60 KiB gzip
//   everything reached on first interaction (loader + editor) ≤ 80 KiB gzip
// GIF code must stay out of the initial graph. Run after `npm run build:lib`.
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { gzipSync } from "node:zlib";

const dist = resolve(process.argv[2] ?? join(import.meta.dirname, "..", "dist"));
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
  ["Editor chunk", gz(mount), 60 * 1024],
  ["First interaction (aggregate)", sum(firstInteraction), 80 * 1024],
];
let failed = false;
for (const [name, size, budget] of results) {
  const ok = size <= budget;
  failed ||= !ok;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}: ${kib(size)} (${size} B) of ${kib(budget)}`);
}
const gifInInitial = [...firstInteraction].some((f) => /gif-encode/.test(f));
if (gifInInitial) {
  failed = true;
  console.log("FAIL GIF encoder is in the initial graph");
} else console.log("ok   GIF encoder stays out of the initial graph");
process.exit(failed ? 1 : 0);

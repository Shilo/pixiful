#!/usr/bin/env node
// Groups variant-profile.mjs outputs saved as <dir>/<name>-<pass>.txt into one table: main-thread
// thread time, trace categories (thread time) and render-path JS functions (sampled wall time),
// the mean over passes with each pass in brackets. Diagnosis only.
//   node bench/browser/variant-profile-compare.mjs bench/results/regressions/profiles pan-mobile-4x-base pan-mobile-4x-cand4
import { readFileSync, readdirSync } from "node:fs";
const [dir, ...names] = process.argv.slice(2);
const parse = (f) => {
  const m = { js: [], trace: {}, cpu: 0 };
  let sec = "js";
  for (const l of readFileSync(f, "utf8").split("\n")) {
    const c = l.match(/thread time of top-level events\s+([0-9.]+)/);
    if (c) m.cpu = +c[1];
    if (l.startsWith("## main")) sec = "trace";
    const t = l.trim().split(/\s+/);
    if (!/^[0-9.]+$/.test(t[0])) continue;
    if (sec === "js") m.js.push([t.slice(1).join(" "), +t[0]]);
    else m.trace[t.slice(4).join(" ")] = +t[3];
  }
  return m;
};
const js = (re) => (m) => m.js.filter(([k]) => re.test(k)).reduce((s, [, v]) => s + v, 0);
const tr = (k) => (m) => m.trace[k] ?? 0;
const rows = [
  ["Main thread, thread time (all)", (m) => m.cpu],
  ["JS (FunctionCall), thread", tr("FunctionCall")],
  ["Style recalc, thread", tr("Document::recalcStyle")],
  ["Event dispatch (native), thread", tr("EventDispatch")],
  ["IntersectionObserver, thread", tr("IntersectionObserverController::computeIntersections")],
  ["Commit + DoUpdateLayers + Raster, thread", (m) => tr("Commit")(m) + tr("LayerTreeHost::DoUpdateLayers")(m) + tr("RasterImplementation::RasterCHROMIUM")(m)],
  ["JS wall: lookup rebuild + upload", js(/^(update render\/gpu-shared|texSubImage2D )/)],
  ["JS wall: vector layer clear", js(/^(clearRect|setTransform) /)],
  ["JS wall: GPU draw calls", js(/^(drawArrays|uniform4fv|activeTexture|bindTexture|viewport) :|render render\/webgl2|drawPixels render\/webgl2|packUniforms|samePixels/)],
  ["JS wall: theme read", js(/^(getPropertyValue|getComputedStyle) /)],
  ["JS wall: zen (per move)", js(/ui\/zen\.ts|get zenMode/)],
  ["JS wall: input.ts", js(/render\/input\.ts/)],
  ["JS wall: viewport draw self", js(/^draw ui\/viewport\.ts/)],
];
const files = readdirSync(dir).filter((f) => f.endsWith(".txt"));
const agg = Object.fromEntries(names.map((n) => [n, files.filter((f) => f.replace(/-\d+\.txt$/, "") === n).map((f) => parse(`${dir}/${f}`))]));
console.log(`| ms per run() call (mean of passes) | ${names.join(" | ")} |`);
console.log(`|---|${names.map(() => "---:").join("|")}|`);
for (const [label, g] of rows) console.log(`| ${label} | ${names.map((n) => { const xs = agg[n].map(g); return `${(xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(1)} (${xs.map((x) => x.toFixed(1)).join(", ")})`; }).join(" | ")} |`);

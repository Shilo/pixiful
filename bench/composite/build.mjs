// Bundles bench/composite/scenarios.ts (and the source it imports) into one
// file for Node (ES module) and the browser (IIFE global `CompositeBench`).
import { build } from "vite";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

export async function bundle(format) {
  const outDir = await mkdtemp(join(tmpdir(), "pixiful-composite-bench-"));
  await build({
    configFile: false,
    logLevel: "warn",
    build: {
      outDir,
      emptyOutDir: true,
      minify: true,
      lib: {
        entry: resolve(import.meta.dirname, "scenarios.ts"),
        name: "CompositeBench",
        formats: [format],
        fileName: () => (format === "es" ? "bench.mjs" : "bench.js"),
      },
      // One file: the lazy blend chunk is imported eagerly by the scenarios anyway.
      rollupOptions: { output: { codeSplitting: false } },
    },
  });
  return join(outDir, format === "es" ? "bench.mjs" : "bench.js");
}

/** Prints rows as a Markdown table, before and after side by side. */
export function table(rows) {
  const key = (r) => `${r.size}|${r.layers}|${r.content}|${r.kind}`;
  const groups = new Map();
  for (const r of rows) {
    const g = groups.get(key(r)) ?? {};
    g[r.impl] = r;
    groups.set(key(r), g);
  }
  const f = (n) => (n === undefined ? "" : n < 10 ? n.toFixed(2) : n.toFixed(1));
  const impls = [...new Set(rows.map((r) => r.impl))];
  const lines = [
    `| Size | Layers | Content | Composite | ${impls.map((i) => `${i} median / p95 (ms)`).join(" | ")} |${impls.length > 1 ? " Best speedup |" : ""}`,
    `| --- | ---: | --- | --- | ${impls.map(() => "---:").join(" | ")} |${impls.length > 1 ? " ---: |" : ""}`,
  ];
  for (const [k, g] of groups) {
    const [size, layers, content, kind] = k.split("|");
    const cells = impls.map((i) => (g[i] ? `${f(g[i].median)} / ${f(g[i].p95)}` : ""));
    const best = impls.slice(1).map((i) => g[i]?.median).filter((m) => m !== undefined);
    const speed = impls.length > 1 && g[impls[0]] && best.length ? ` ${(g[impls[0]].median / Math.min(...best)).toFixed(1)}x |` : "";
    lines.push(`| ${size} | ${layers} | ${content} | ${kind} | ${cells.join(" | ")} |${speed}`);
  }
  return lines.join("\n");
}

/** Parses --sizes 256x256,3840x2160 --layers 1,8 --contents mixed --budget 1500 --out file.json. */
export function options(argv) {
  const get = (name) => {
    const i = argv.indexOf(`--${name}`);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const opts = {};
  if (get("sizes")) opts.sizes = get("sizes").split(",").map((s) => s.split("x").map(Number));
  if (get("layers")) opts.layers = get("layers").split(",").map(Number);
  if (get("contents")) opts.contents = get("contents").split(",");
  if (get("budget")) opts.budgetMs = Number(get("budget"));
  if (argv.includes("--no-reference")) opts.reference = false;
  if (argv.includes("--no-compositor")) opts.compositor = false;
  return { opts, out: get("out"), throttle: Number(get("cpu-throttle") ?? 1) };
}

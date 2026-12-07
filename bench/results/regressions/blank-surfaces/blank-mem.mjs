// Blank-editor GPU process memory, build to build, interleaved, a fresh browser per run.
// node blank-mem.mjs <repo> <outdir> <reps> [--mobile]
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [repo, out, reps = "3", ...rest] = process.argv.slice(2);
const mobile = rest.includes("--mobile");
const variants = process.env.VARIANTS ? JSON.parse(process.env.VARIANTS) : [
  ["before", "/bench/browser/builds/ca0823c/index.js", null],
  ["final-webgl2", "/bench/browser/builds/final/index.js", "webgl2"],
  ["final-canvas2d", "/bench/browser/builds/final/index.js", "canvas2d"],
  ["fix-webgl2", "/bench/browser/builds/mem5/index.js", "webgl2"],
  ["fix-canvas2d", "/bench/browser/builds/mem5/index.js", "canvas2d"],
];
const results = {};
for (let r = 0; r < Number(reps); r++) {
  const order = [...variants].sort(() => Math.random() - 0.5);
  for (const [name, lib, renderer] of order) {
    const label = `${name}-${r}`;
    const args = ["bench/browser/ui-hd-memory.mjs", "--lib", lib, "--gpu", "hardware", "--docs", "1080x1x1", "--out", out, "--label", label];
    if (renderer) args.push("--renderer", renderer);
    if (mobile) args.push("--mobile");
    execFileSync("node", args, { cwd: repo, stdio: "ignore", env: { ...process.env, MSYS_NO_PATHCONV: "1" } });
    const file = readdirSync(out).filter((f) => f.endsWith(`-${label}.json`)).sort().pop();
    const json = JSON.parse(readFileSync(join(out, file), "utf8"));
    const row = (json.rows ?? json.results ?? json)[0] ?? json.rows?.[0];
    const blank = row.blank;
    (results[name] ??= []).push({ gpu: blank.gpu?.dedicated / 2 ** 20, renderer: blank.gpu?.renderer / 2 ** 20, buffers: blank.buffers / 2 ** 20, used: row.renderer });
    console.log(label, JSON.stringify(results[name].at(-1)));
  }
}
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };
const lines = ["| Build | Renderer used | GPU process dedicated MiB, median (runs) | Renderer private MiB, median (runs) | Sum of medians |", "| --- | --- | --- | --- | --- |"];
for (const [name] of variants) {
  const v = results[name];
  lines.push(`| ${name} | ${v[0].used} | ${med(v.map((x) => x.gpu)).toFixed(1)} (${v.map((x) => x.gpu.toFixed(1)).join(", ")}) | ${med(v.map((x) => x.renderer)).toFixed(1)} (${v.map((x) => x.renderer.toFixed(1)).join(", ")}) | ${(med(v.map((x) => x.gpu)) + med(v.map((x) => x.renderer))).toFixed(1)} |`);
}
console.log(lines.join("\n"));
writeFileSync(join(out, `blank-${mobile ? "mobile" : "desktop"}.md`), lines.join("\n") + "\n");

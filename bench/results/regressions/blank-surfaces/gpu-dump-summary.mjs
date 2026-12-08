// Summarizes gpu-dump.mjs JSON files (<label>-<blank|hd>-<rep>) as a Markdown table of medians, MiB.
// node bench/results/regressions/blank-surfaces/gpu-dump-summary.mjs <dir>
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const dir = process.argv[2];
const MiB = (x) => x / 2 ** 20;
const groups = {};
for (const f of readdirSync(dir).filter((f) => /^gpu-dump-.*-\d+\.json$/.test(f))) {
  const j = JSON.parse(readFileSync(join(dir, f), "utf8"));
  const key = j.label.replace(/-\d+$/, "");
  const get = (proc, name) => Object.entries(j.procs).filter(([p]) => p.startsWith(proc)).reduce((s, [, al]) => s + (al[name] ?? 0), 0);
  (groups[key] ??= []).push({
    counter: MiB(j.counter?.dedicated ?? NaN),
    shared: MiB(get("GPU Process", "gpu/shared_images")),
    canvas: MiB(get("Renderer", "canvas")),
    webgl: MiB(get("Renderer", "webgl")),
    transfer: MiB(get("GPU Process", "gpu/transfer_memory")),
    dawn: MiB(get("GPU Process", "gpu/dawn")),
    tiles: MiB(get("Renderer", "cc/tile_memory")),
  });
}
const med = (a) => {
  const s = [...a].sort((x, y) => x - y);
  return s.length % 2 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};
const cols = ["counter", "shared", "canvas", "webgl", "transfer", "dawn", "tiles"];
console.log("| Build, document | Runs | GPU process dedicated (counter) | Shared images | 2D canvases | WebGL drawing buffer | Transfer memory | Dawn (GPU raster) | Tiles |");
console.log("| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |");
for (const key of Object.keys(groups).sort()) {
  const runs = groups[key];
  console.log(`| ${key} | ${runs.length} | ${cols.map((c) => med(runs.map((r) => r[c])).toFixed(1)).join(" | ")} |`);
}

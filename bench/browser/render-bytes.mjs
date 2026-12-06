#!/usr/bin/env node
// Minified + gzip (level 9) bytes of each render-backend prototype module, built
// alone with Rolldown: once with ./common.mjs external (the backend's own code)
// and once with its shared dependencies bundled in.
//   node bench/browser/render-bytes.mjs
import { rolldown } from "rolldown";
import { gzipSync } from "node:zlib";
import { join } from "node:path";

const dir = join(import.meta.dirname, "variants/render");
const files = ["backend-canvas2d.mjs", "backend-webgl2.mjs", "backend-webgl1.mjs", "backend-webgpu.mjs", "backend-webgl2-layers.mjs", "backend-webgpu-layers.mjs", "common.mjs"];
const rows = [];
for (const f of files) {
  const row = { module: f };
  for (const [key, external] of [["alone", (id) => id !== join(dir, f) && /common\.mjs|backend-webgpu\.mjs/.test(id) && !id.endsWith(f)], ["withShared", () => false]]) {
    const bundle = await rolldown({ input: join(dir, f), external, logLevel: "silent" });
    const { output } = await bundle.generate({ format: "esm", minify: true });
    const code = output[0].code;
    row[key] = { min: Buffer.byteLength(code), gzip: gzipSync(code, { level: 9 }).length };
    await bundle.close();
  }
  rows.push(row);
}
console.log("| Module | Minified alone | Gzip alone | Minified with shared | Gzip with shared |\n|---|---:|---:|---:|---:|");
for (const r of rows) console.log(`| ${r.module} | ${r.alone.min} | ${r.alone.gzip} | ${r.withShared.min} | ${r.withShared.gzip} |`);

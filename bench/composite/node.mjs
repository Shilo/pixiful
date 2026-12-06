#!/usr/bin/env node
// Compositor benchmark in Node. "before" is the frozen reference compositor
// (test/reference/composite-reference.ts); "after" is PixelDocument.composite
// and the cached Compositor.
//
//   node bench/composite/node.mjs [--sizes 1024x1024,3840x2160] [--layers 1,4,8]
//     [--contents noise,mixed,sparse,blend] [--budget ms] [--no-reference] [--out rows.json]
import { writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { bundle, options, table } from "./build.mjs";

const { opts, out } = options(process.argv.slice(2));
const file = await bundle("es");
const bench = await import(pathToFileURL(file).href);
console.log(`Node ${process.version}, ${process.platform} ${process.arch}`);
const rows = bench.run({ ...opts, log: (r) => console.error(`${r.size} x${r.layers} ${r.content} ${r.kind} ${r.impl}: ${r.median.toFixed(2)} ms (p95 ${r.p95.toFixed(2)}, n ${r.n})`) });
console.log(table(rows));
if (out) await writeFile(out, JSON.stringify({ env: { node: process.version, platform: process.platform }, rows }, null, 2));

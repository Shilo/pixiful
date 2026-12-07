#!/usr/bin/env node
// Main-thread time of each step of creating, using and losing the WebGL 2 backend's context and
// program in headless Chromium on the real GPU (--use-angle=d3d11 on Windows). Diagnosis only.
// Median of 10 rounds after 2 warm-up rounds (the GPU process's program cache is warm by then).
//
//   node bench/browser/webgl2-steps.mjs [--parallel]   (--parallel: KHR_parallel_shader_compile, polled)
import { readFile } from "node:fs/promises";
import { platform } from "node:os";
import { resolve } from "node:path";
import { chromium } from "@playwright/test";

const repo = resolve(import.meta.dirname, "../..");
const parallel = process.argv.includes("--parallel");
const src = await readFile(resolve(repo, "src/ui/render/webgl2.ts"), "utf8");
const VS = src.match(/const VS = `([\s\S]*?)`;/)[1];
const FS = src.match(/const FS = `([\s\S]*?)`;/)[1];
const browser = await chromium.launch({ args: ["--enable-gpu", "--ignore-gpu-blocklist", ...(platform() === "win32" ? ["--use-angle=d3d11"] : [])] });
const page = await browser.newPage();
await page.setContent("<body></body>");
const out = await page.evaluate(async ([VS, FS, parallel]) => {
  const res = [];
  for (let round = 0; round < 12; round++) {
    const t = {};
    let t0 = performance.now();
    const mark = (k) => {
      const n = performance.now();
      t[k] = (t[k] ?? 0) + n - t0;
      t0 = n;
    };
    const canvas = document.createElement("canvas");
    canvas.width = 1440;
    canvas.height = 900;
    document.body.append(canvas);
    const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: "low-power", failIfMajorPerformanceCaveat: true });
    mark("getContext");
    gl.getParameter(gl.MAX_TEXTURE_SIZE);
    gl.getParameter(gl.MAX_VIEWPORT_DIMS);
    gl.getParameter(gl.RENDERER);
    gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL);
    mark("limits and renderer");
    const ext = parallel ? gl.getExtension("KHR_parallel_shader_compile") : null;
    const prog = gl.createProgram();
    for (const [type, s] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, s);
      gl.compileShader(sh);
      gl.attachShader(prog, sh);
    }
    gl.linkProgram(prog);
    mark("compile and link (issued)");
    if (ext) {
      let n = 0;
      while (!gl.getProgramParameter(prog, ext.COMPLETION_STATUS_KHR)) {
        n++;
        await new Promise((r) => setTimeout(r, 0));
      }
      t.polls = n;
      t0 = performance.now();
    }
    gl.getProgramParameter(prog, gl.LINK_STATUS);
    mark("LINK_STATUS (waits for the link)");
    gl.useProgram(prog);
    for (const n of ["u", "art", "on0", "on1", "map"]) gl.getUniformLocation(prog, n);
    mark("uniform locations");
    canvas.width = 1280;
    canvas.height = 800;
    void gl.drawingBufferWidth;
    mark("drawing buffer resize");
    gl.bindVertexArray(gl.createVertexArray());
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.getError();
    mark("first draw (with a sync getError)");
    await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
    t0 = performance.now();
    gl.getExtension("WEBGL_lose_context").loseContext();
    canvas.remove();
    mark("loseContext");
    res.push(t);
    await new Promise((r) => setTimeout(r, 50));
  }
  const med = (k) => {
    const xs = res.slice(2).map((r) => r[k]).sort((a, b) => a - b);
    return xs[xs.length >> 1];
  };
  return Object.fromEntries(Object.keys(res[0]).map((k) => [k, +med(k).toFixed(2)]));
}, [VS, FS, parallel]);
console.log(`Chromium ${browser.version()}${parallel ? ", KHR_parallel_shader_compile" : ""}: median ms per step (timer resolution 0.1 ms, not cross-origin isolated)`);
for (const [k, v] of Object.entries(out)) console.log(`${String(v).padStart(7)}  ${k}`);
await browser.close();

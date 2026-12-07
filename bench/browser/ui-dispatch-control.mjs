#!/usr/bin/env node
// Pointer-move dispatch cost against a control, per frozen build, interleaved (diagnosis; the
// harness, run.mjs, gives the reported timings). Each move of a frame-paced pencil stroke (64 × 64,
// 8 layers, one move per frame like ui-pencil-stroke) first dispatches a fixed control event (a
// PointerEvent to a detached element with one listener), then the real move to the canvas, each
// timed alone. The control runs at the same moment of the frame and absorbs the same wake-up, so
// real/control cancels most of the machine's drift (a shared machine moves both together);
// differences in real/control between builds are the handler's own cost.
// Method and results: docs/research/stack-refactor/18-before-after.md, "Pointer-move dispatch".
//
//   node bench/browser/ui-dispatch-control.mjs [--rounds 8] <build> <build> ...
//     builds are folder names under bench/browser/builds/ (for example ca0823c final)
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize, resolve } from "node:path";
import { parseArgs } from "node:util";

const repo = resolve(import.meta.dirname, "../..");
const { values: opt, positionals: builds } = parseArgs({ options: { rounds: { type: "string", default: "8" } }, allowPositionals: true });
const types = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript" };
// Cross-origin isolation gives performance.now() 5 µs resolution instead of 100 µs.
const isolation = { "cross-origin-opener-policy": "same-origin", "cross-origin-embedder-policy": "require-corp" };
const server = createServer(async (req, res) => {
  let file = normalize(join(repo, decodeURIComponent(new URL(req.url, "http://x").pathname)));
  if (!file.startsWith(repo)) return res.writeHead(403).end();
  try {
    if ((await stat(file)).isDirectory()) file = join(file, "index.html");
    res.writeHead(200, { "content-type": types[extname(file)] ?? "application/octet-stream", ...isolation }).end(await readFile(file));
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}`;
const { chromium } = await import("@playwright/test");
const browser = await chromium.launch({ args: ["--enable-gpu", "--ignore-gpu-blocklist", "--use-angle=d3d11"] });
const res = Object.fromEntries(builds.map((b) => [b, { ctl: [], real: [], renderer: "" }]));
const median = (xs) => [...xs].sort((a, b) => a - b)[xs.length >> 1];
for (let round = 0; round < Number(opt.rounds); round++) {
  for (const b of round % 2 ? [...builds].reverse() : builds) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.goto(`${base}/bench/browser/page/index.html`);
    const r = await page.evaluate(async (b) => {
      const mod = await import(`/bench/browser/variants/ui/pencil-stroke.mjs?lib=/bench/browser/builds/${b}/index.js`);
      const E = await import("/bench/browser/variants/ui/_editor.mjs");
      const ctx = { root: document.getElementById("bench-root"), params: {}, state: {}, round: 0 };
      await mod.setup({}, ctx);
      const s = ctx.state;
      const dummy = document.createElement("div");
      let sink = 0;
      dummy.addEventListener("pointermove", (e) => (sink += e.clientX));
      const ctl = [], real = [];
      for (let k = 0; k < 8; k++) {
        s.el.setColor(k % 2 ? "#ff0044" : "#00cc66");
        await E.settle(2);
        const pts = Array.from({ length: 121 }, (_, i) => E.docToClient(s.el, 4 + (i % 56), 8 + 2 * Math.floor(i / 56) + (i % 2)));
        E.pointer(s.canvas, "pointerdown", pts[0].x, pts[0].y);
        for (let i = 1; i <= 120; i++) {
          await E.nextFrame();
          await E.nextTask();
          const t0 = performance.now();
          E.pointer(dummy, "pointermove", pts[i].x, pts[i].y);
          const t1 = performance.now();
          E.pointer(s.canvas, "pointermove", pts[i].x, pts[i].y);
          const t2 = performance.now();
          if (k >= 1) { // the first stroke warms up
            ctl.push(t1 - t0);
            real.push(t2 - t1);
          }
        }
        E.pointer(s.canvas, "pointerup", pts[120].x, pts[120].y, 0);
      }
      // 10% trimmed means: the 5 µs timer quantizes medians.
      const mean = (xs) => {
        const q = [...xs].sort((a, b) => a - b).slice(Math.floor(xs.length * 0.1), Math.ceil(xs.length * 0.9));
        return q.reduce((a, v) => a + v, 0) / q.length;
      };
      return { ctl: mean(ctl), real: mean(real), renderer: E.rendererOf(s.el), sink };
    }, b);
    res[b].ctl.push(r.ctl * 1000);
    res[b].real.push(r.real * 1000);
    res[b].renderer = r.renderer;
    await page.close();
  }
}
console.log(`${opt.rounds} rounds; per round: 10%-trimmed mean of 840 moves. Medians across rounds.`);
console.log("| Build | Renderer | Control µs | Move µs | Move / control [min, max over rounds] |");
console.log("|---|---|---:|---:|---|");
for (const [b, x] of Object.entries(res)) {
  const ratios = x.real.map((v, i) => v / x.ctl[i]);
  console.log(`| ${b} | ${x.renderer} | ${median(x.ctl).toFixed(1)} | ${median(x.real).toFixed(1)} | ${median(ratios).toFixed(2)} [${Math.min(...ratios).toFixed(2)}, ${Math.max(...ratios).toFixed(2)}] |`);
}
await browser.close();
server.close();

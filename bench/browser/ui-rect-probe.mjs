#!/usr/bin/env node
// Diagnosis: what the first DOM calls cost right after an animation frame. Times
// getBoundingClientRect() on the stage canvas before each move of a frame-paced pencil stroke (20
// reads, then 20 more), then single calls after a frame: the canvas, body, a bare div, a
// getAttribute, two rect reads, and an empty callback.
// Results: docs/research/stack-refactor/18-before-after.md, "Pointer-move dispatch, round 3".
//
//   node bench/browser/ui-rect-probe.mjs <build> <build> ...
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize, resolve } from "node:path";
import { parseArgs } from "node:util";

const repo = resolve(import.meta.dirname, "../..");
const { values: opt, positionals: builds } = parseArgs({ options: { browser: { type: "string", default: "chromium" } }, allowPositionals: true });
const types = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript" };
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
const pw = await import("@playwright/test");
const browser = await pw[opt.browser].launch(opt.browser === "chromium" ? { args: ["--enable-gpu", "--ignore-gpu-blocklist", "--use-angle=d3d11"] } : {});
try {
  for (const b of builds) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.goto(`${base}/bench/browser/page/index.html`);
    const r = await page.evaluate(async (b) => {
      const mod = await import(`/bench/browser/variants/ui/pencil-stroke.mjs?lib=/bench/browser/builds/${b}/index.js`);
      const E = await import("/bench/browser/variants/ui/_editor.mjs");
      const ctx = { root: document.getElementById("bench-root"), params: {}, state: {}, round: 0 };
      await mod.setup({}, ctx);
      const s = ctx.state;
      const first = [], second = [], idle = [];
      for (let k = 0; k < 4; k++) {
        s.el.setColor(k % 2 ? "#ff0044" : "#00cc66");
        await E.settle(2);
        const pts = Array.from({ length: 121 }, (_, i) => E.docToClient(s.el, 4 + (i % 56), 8 + 2 * Math.floor(i / 56) + (i % 2)));
        E.pointer(s.canvas, "pointerdown", pts[0].x, pts[0].y);
        for (let i = 1; i <= 120; i++) {
          await E.nextFrame();
          await E.nextTask();
          const t0 = performance.now();
          for (let j = 0; j < 20; j++) s.canvas.getBoundingClientRect();
          const t1 = performance.now();
          for (let j = 0; j < 20; j++) s.canvas.getBoundingClientRect();
          const t2 = performance.now();
          if (k) { first.push((t1 - t0) / 20); second.push((t2 - t1) / 20); }
          E.pointer(s.canvas, "pointermove", pts[i].x, pts[i].y);
        }
        E.pointer(s.canvas, "pointerup", pts[120].x, pts[120].y, 0);
      }
      // A single read right after a frame, without the batch.
      for (let i = 0; i < 200; i++) {
        await E.nextFrame();
        await E.nextTask();
        const t0 = performance.now();
        s.canvas.getBoundingClientRect();
        idle.push(performance.now() - t0);
      }
      const mean = (xs) => xs.reduce((a, v) => a + v, 0) / xs.length;
      const after = async (fn) => {
        const xs = [];
        for (let i = 0; i < 200; i++) {
          await E.nextFrame();
          await E.nextTask();
          const t0 = performance.now();
          fn();
          xs.push(performance.now() - t0);
        }
        return mean(xs) * 1000;
      };
      const div = document.createElement("div");
      document.body.append(div);
      const out = { first: mean(first) * 1000, second: mean(second) * 1000, idle: mean(idle) * 1000 };
      out.body = await after(() => document.body.getBoundingClientRect());
      out.div = await after(() => div.getBoundingClientRect());
      out.attrThenRect = await after(() => { s.canvas.getAttribute("width"); });
      out.rectTwice = await after(() => { s.canvas.getBoundingClientRect(); s.canvas.getBoundingClientRect(); });
      out.nowOnly = await after(() => {});
      return out;
    }, b);
    console.log(b, JSON.stringify(r));
    await page.close();
  }
} finally {
  await browser.close();
  server.close();
}

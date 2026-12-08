#!/usr/bin/env node
// Pointer-move dispatch with pieces of per-move work knocked out (or swapped) in the page, one
// condition per pencil stroke, in a shuffled order, several strokes per condition per page. Each move
// is timed after a frame like bench/browser/ui-dispatch-control.mjs (control dispatch, then the real
// move). Comparing conditions inside one page removes the page-to-page and build-to-build noise that
// separate ablation builds carry. Diagnosis only; it changes rendering while a knockout is on.
// Method and results: docs/research/stack-refactor/18-before-after.md, "Pointer-move dispatch, round 3".
//
//   node bench/browser/ui-dispatch-knockout.mjs [--rounds 6] [--per 6] [--conds none,none2,api,all]
//     [--throttle 4] [--browser firefox] [--hot] <build> <build> ...
//
// Conditions (a knockout missing from a build is a no-op there):
//   none, none2      nothing changed (none2 is the A/A row)
//   comp, fsrc       the compositor's / frame source's document listener removed
//   doclisteners     both; merged: both replaced by one listener calling both
//   predict          PointerEvent.prototype.getPredictedEvents removed (no prediction call)
//   predictjs        getPredictedEvents replaced by a JS function returning []
//   predictfake      getPredictedEvents returns one event 20 CSS px ahead (the whole cursor path runs)
//   coalesced        getCoalescedEvents removed; api: predict + coalesced; all: doclisteners + api
//   hover, pixelsui  the editor's "overlay" / "pixels" UI listeners removed
//   fsguard, compnoinval, compnopeek   instance-level variants of the two document listeners
//   rectcache        the canvas rect served from a cache
// --hot dispatches the moves back to back, without frames in between.
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize, resolve } from "node:path";
import { parseArgs } from "node:util";

const repo = resolve(import.meta.dirname, "../..");
const { values: opt, positionals: builds } = parseArgs({
  options: {
    rounds: { type: "string", default: "6" },
    per: { type: "string", default: "3" },
    throttle: { type: "string", default: "1" },
    conds: { type: "string", default: "none,comp,fsrc,doclisteners,predict,coalesced,hover,pixelsui,all" },
    browser: { type: "string", default: "chromium" },
    hot: { type: "boolean", default: false },
  },
  allowPositionals: true,
});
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
const conds = opt.conds.split(",");
const res = {};
const median = (xs) => [...xs].sort((a, b) => a - b)[xs.length >> 1];
try {
  for (let round = 0; round < Number(opt.rounds); round++) {
    for (const b of round % 2 ? [...builds].reverse() : builds) {
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      if (opt.browser === "chromium" && opt.throttle !== "1") {
        const cdp = await page.context().newCDPSession(page);
        await cdp.send("Emulation.setCPUThrottlingRate", { rate: Number(opt.throttle) });
      }
      await page.goto(`${base}/bench/browser/page/index.html`);
      const r = await page.evaluate(async ([b, conds, per, hot]) => {
        const mod = await import(`/bench/browser/variants/ui/pencil-stroke.mjs?lib=/bench/browser/builds/${b}/index.js`);
        const E = await import("/bench/browser/variants/ui/_editor.mjs");
        const ctx = { root: document.getElementById("bench-root"), params: {}, state: {}, round: 0 };
        await mod.setup({}, ctx);
        const s = ctx.state;
        const ed = s.el.ws.editor;
        const doc = ed.doc;
        const all = [...doc.listeners];
        const isComp = (f) => /this\.onChange\(/.test(String(f));
        const fsrc = all.filter((f, i) => i > 0 && /onDocChange/.test(String(f)));
        const comp = all.filter(isComp);
        const fsObj = s.el.ws.viewport?.source;
        const compObj = fsObj?.compositor;
        // One subscription for both render caches (what a merged listener would cost).
        const merged = (c) => { compObj.onChange(c); fsObj.onDocChange(c); };
        const evmap = ed.events.map;
        const overlaySet = evmap.get("overlay");
        const pixelsSet = evmap.get("pixels");
        const overlayAll = [...overlaySet];
        const pixelsAll = [...pixelsSet];
        const P = PointerEvent.prototype;
        const pred = Object.getOwnPropertyDescriptor(P, "getPredictedEvents");
        const coal = Object.getOwnPropertyDescriptor(P, "getCoalescedEvents");
        const info = { listeners: all.length, comp: comp.length, fsrc: fsrc.length, overlay: overlayAll.length, pixels: pixelsAll.length };
        const apply = (c, on) => {
          const drop = (set, fns) => { for (const f of fns) on ? set.delete(f) : set.add(f); };
          const parts = c === "all" ? ["comp", "fsrc", "predict", "coalesced"] : c === "doclisteners" ? ["comp", "fsrc"] : c === "api" ? ["predict", "coalesced"] : c.startsWith("none") ? [] : [c];
          for (const p of parts) {
            if (p === "comp") drop(doc.listeners, comp);
            if (p === "fsrc") drop(doc.listeners, fsrc);
            // Instance-level replacements (own properties shadow the class methods).
            const patch = (obj, name, fn) => { if (on) obj[name] = fn; else delete obj[name]; };
            if (p === "fsguard") patch(fsObj, "onDocChange", function (c) {
              if (c.type === "palette" || c.type === "draft") return;
              this.docVersion++;
              if (c.type === "pixels") {
                if (this.ahead.size) this.ahead.delete(c.frameId);
                if (this.aheadJob && this.aheadJob.frameId === c.frameId) this.aheadJob = null;
              } else this.dropAhead();
            });
            // The prediction call kept, but as a JS function instead of the native binding.
            if (p === "predictjs" && pred) on ? Object.defineProperty(P, "getPredictedEvents", { value: function () { return []; }, configurable: true, writable: true }) : Object.defineProperty(P, "getPredictedEvents", pred);
            // The canvas rect read served from a cache (what caching it per gesture would save).
            if (p === "rectcache") { const r0 = s.canvas.getBoundingClientRect(); patch(s.canvas, "getBoundingClientRect", () => r0); }
            // A browser prediction 20 CSS px ahead on every move (synthetic events carry none), so the
            // predicted cursor's whole path runs; the bench's own cost is one property write.
            if (p === "predictfake" && pred) on ? Object.defineProperty(P, "getPredictedEvents", { value: function () { fake[0].clientX = this.clientX + 20; fake[0].clientY = this.clientY; return fake; }, configurable: true, writable: true }) : Object.defineProperty(P, "getPredictedEvents", pred);
            if (p === "compnoinval") patch(compObj, "invalidate", function () {});
            if (p === "compnopeek") patch(compObj, "invalidate", function (layerId, frameId, rect) {
              // the tile loop without the cel lookup (wrong, measures the lookup)
              const T = 64, r = rect;
              const tx0 = Math.floor(r.x / T), ty0 = Math.floor(r.y / T);
              const tx1 = Math.floor((r.x + r.w - 1) / T), ty1 = Math.floor((r.y + r.h - 1) / T);
              const below = this.below?.frameId === frameId && this.below.layerIds.has(layerId) ? this.below : null;
              for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) if (below) { const t = ty * Math.ceil(this.width / T) + tx; below.valid[t] = 0; below.spent[t] = 0; }
            });
            if (p === "merged" && compObj) { drop(doc.listeners, [...comp, ...fsrc]); on ? doc.listeners.add(merged) : doc.listeners.delete(merged); }
            if (p === "hover") drop(overlaySet, overlayAll);
            if (p === "pixelsui") drop(pixelsSet, pixelsAll);
            if (p === "predict" && pred) on ? Object.defineProperty(P, "getPredictedEvents", { value: undefined, configurable: true, writable: true }) : Object.defineProperty(P, "getPredictedEvents", pred);
            if (p === "coalesced" && coal) on ? Object.defineProperty(P, "getCoalescedEvents", { value: undefined, configurable: true, writable: true }) : Object.defineProperty(P, "getCoalescedEvents", coal);
          }
          if (!on) {
            // keep the original order of the doc listeners
            const order = all.filter((f) => doc.listeners.has(f));
            doc.listeners.clear();
            for (const f of order) doc.listeners.add(f);
          }
        };
        const fake = [{ clientX: 0, clientY: 0 }];
        const dummy = document.createElement("div");
        let sink = 0;
        dummy.addEventListener("pointermove", (e) => (sink += e.clientX));
        const out = Object.fromEntries(conds.map((c) => [c, { ctl: [], real: [] }]));
        let k = 0;
        const stroke = async (c, record) => {
          s.el.setColor(k++ % 2 ? "#ff0044" : "#00cc66");
          await E.settle(2);
          const pts = Array.from({ length: 121 }, (_, i) => E.docToClient(s.el, 4 + (i % 56), 8 + 2 * Math.floor(i / 56) + (i % 2)));
          apply(c, true);
          E.pointer(s.canvas, "pointerdown", pts[0].x, pts[0].y);
          for (let i = 1; i <= 120; i++) {
            if (!hot) {
              await E.nextFrame();
              await E.nextTask();
            }
            const t0 = performance.now();
            E.pointer(dummy, "pointermove", pts[i].x, pts[i].y);
            const t1 = performance.now();
            E.pointer(s.canvas, "pointermove", pts[i].x, pts[i].y);
            const t2 = performance.now();
            if (record) {
              out[c].ctl.push(t1 - t0);
              out[c].real.push(t2 - t1);
            }
          }
          E.pointer(s.canvas, "pointerup", pts[120].x, pts[120].y, 0);
          apply(c, false);
        };
        for (const c of conds) await stroke(c, false); // warm-up
        let seed = 12345;
        const rnd = () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 2 ** 32);
        for (let j = 0; j < per; j++) {
          const order = [...conds];
          for (let i = order.length - 1; i > 0; i--) { const q = Math.floor(rnd() * (i + 1)); [order[i], order[q]] = [order[q], order[i]]; }
          for (const c of order) await stroke(c, true);
        }
        const mean = (xs) => {
          const q = [...xs].sort((a, b) => a - b).slice(Math.floor(xs.length * 0.1), Math.ceil(xs.length * 0.9));
          return q.reduce((a, v) => a + v, 0) / q.length;
        };
        return { info, sink, r: Object.fromEntries(conds.map((c) => [c, { ctl: mean(out[c].ctl), real: mean(out[c].real) }])) };
      }, [b, conds, Number(opt.per), opt.hot]);
      res[b] ??= { info: r.info, c: Object.fromEntries(conds.map((c) => [c, { ctl: [], real: [] }])) };
      for (const c of conds) {
        res[b].c[c].ctl.push(r.r[c].ctl * 1000);
        res[b].c[c].real.push(r.r[c].real * 1000);
      }
      await page.close();
    }
  }
} finally {
  await browser.close();
  server.close();
}
console.log(`${opt.hot ? "HOT (moves back to back, no frames), " : ""}${opt.browser}, throttle ${opt.throttle}x, ${opt.rounds} rounds x ${opt.per} strokes per condition (120 moves each); medians over rounds`);
console.log("| Build | Condition | Control µs | Move µs | Move/control [min,max] | Δ move µs vs none (median of per-round deltas) |");
console.log("|---|---|---:|---:|---|---:|");
for (const [b, x] of Object.entries(res)) {
  console.log(`<!-- ${b} ${JSON.stringify(x.info)} -->`);
  const none = x.c.none;
  for (const [c, v] of Object.entries(x.c)) {
    const ratios = v.real.map((r, i) => r / v.ctl[i]);
    const d = none ? median(v.real.map((r, i) => r - none.real[i])) : NaN;
    console.log(`| ${b} | ${c} | ${median(v.ctl).toFixed(1)} | ${median(v.real).toFixed(1)} | ${median(ratios).toFixed(2)} [${Math.min(...ratios).toFixed(2)}, ${Math.max(...ratios).toFixed(2)}] | ${d.toFixed(1)} |`);
  }
}

#!/usr/bin/env node
// DOM mutation breakdown per UI operation: how many MutationObserver records an
// operation makes, how many of them wrote a value the node already had
// ("redundant"), and which elements and attributes they came from. Not a timing
// run; timings come from the interleaved harness (run.mjs). Method and results:
// docs/research/stack-refactor/12-ui-update-layer.md
//
//   node bench/browser/ui-mutations.mjs [--lib /dist/index.js] [--ops 40] [--top 12] [--json out.json]
import { createServer } from "node:http";
import { readFile, stat, writeFile } from "node:fs/promises";
import { extname, join, normalize, resolve } from "node:path";
import { parseArgs } from "node:util";

const repo = resolve(import.meta.dirname, "../..");
const { values: opt } = parseArgs({
  options: {
    lib: { type: "string", default: "/dist/index.js" },
    ops: { type: "string", default: "40" },
    top: { type: "string", default: "12" },
    only: { type: "string" },
    json: { type: "string" },
  },
});

const types = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json" };
const server = createServer(async (req, res) => {
  let file = normalize(join(repo, decodeURIComponent(new URL(req.url, "http://x").pathname)));
  if (!file.startsWith(repo)) return res.writeHead(403).end();
  try {
    if ((await stat(file)).isDirectory()) file = join(file, "index.html");
    res.writeHead(200, { "content-type": types[extname(file)] ?? "application/octet-stream", "cache-control": "no-store" }).end(await readFile(file));
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((r) => server.listen(Number(process.env.PE_BENCH_PORT ?? 0), "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}`;

const { chromium } = await import("@playwright/test");
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });

/** Each scenario: document, untimed preparation, and one operation (index i). Runs in the page. */
const SCENARIOS = {
  "tool switch": { doc: { layers: 8 }, op: `(s, i) => key(s.canvas, "begiumv"[i % 7])` },
  "color change": { doc: { layers: 8 }, op: `(s, i) => s.q()[i % 2 ? 3 : 5].click()` },
  "same color": { doc: { layers: 8 }, prep: `(s) => s.q()[4].click()`, op: `(s) => s.q()[4].click()` },
  "pencil stroke": { doc: { layers: 8 }, prep: `(s) => s.el.setTool("pencil")`, op: `async (s, i) => {
    s.el.markSaved();
    const y = 4 + (i % 50);
    let [x0, y0] = s.at(4, y);
    pointer(s.canvas, "pointerdown", x0, y0);
    for (let k = 1; k <= 10; k++) { const [x, yy] = s.at(4 + k, y); pointer(s.canvas, "pointermove", x, yy); }
    pointer(s.canvas, "pointerup", ...s.at(14, y));
  }` },
  "layer select (32)": { doc: { layers: 32 }, op: `(s, i) => s.row(i % 2 ? 3 : 5).click()` },
  "layer toggle (32)": { doc: { layers: 32 }, op: `(s, i) => s.eye(i % 8).click()` },
  "frame step (64)": { doc: { layers: 1, frames: 64 }, op: `(s) => key(s.canvas, ".")` },
  "host status": { doc: { layers: 8 }, prep: `async (s) => { s.ctl = await s.el.getController(); s.controls = [{ id: "save", kind: "button", label: "Save", icon: "check", onClick() {} }]; s.ctl.setHostChrome({ controls: s.controls, status: { text: "Ready" } }); }`,
    op: `(s, i) => s.ctl.setHostChrome({ controls: s.controls, status: { text: "Autosaved " + i } })` },
};

const results = {};
for (const [name, sc] of Object.entries(SCENARIOS)) {
  if (opt.only && !name.includes(opt.only)) continue;
  const page = await context.newPage();
  await page.goto(`${base}/bench/browser/page/index.html`);
  const out = await page.evaluate(async ({ lib, doc, prep, op, ops }) => {
    const E = await import("/bench/browser/variants/ui/_editor.mjs");
    const { loadLib, makeProject, mountEditor, stage, settle, key, pointer, docToClient } = E;
    const { lib: L, core } = await loadLib(lib);
    const project = await makeProject(core, { size: 64, ...doc });
    const root = document.getElementById("bench-root");
    const el = await mountEditor(L, root, { project });
    const sr = el.shadowRoot;
    const s = {
      el, canvas: stage(el),
      q: () => [...sr.querySelectorAll(".quick .swatch")],
      row: (n) => sr.querySelectorAll("li.layer .layer-select")[n],
      eye: (n) => sr.querySelectorAll('[data-key$=":eye"]')[n],
      at: (x, y) => { const p = docToClient(el, x, y); return [p.x, p.y]; },
    };
    // eslint-disable-next-line no-new-func
    const compile = (src) => (src ? new Function("key", "pointer", `return (${src});`)(key, pointer) : null);
    await compile(prep)?.(s);
    await settle();
    const describe = (n) => {
      if (n.nodeType !== 1) return n.parentElement ? describe(n.parentElement) + ">#text" : "#text";
      const cls = n.getAttribute("class")?.split(/\s+/).filter(Boolean).slice(0, 2).join(".");
      const extra = n.dataset?.tool ? `[tool]` : n.dataset?.hex ? `[swatch]` : "";
      return `${n.localName}${cls ? "." + cls : ""}${extra}`;
    };
    const fire = compile(op);
    const per = [];
    const sources = {};
    let redundantTotal = 0;
    let pending = [];
    const mo = new MutationObserver((rs) => pending.push(...rs));
    mo.observe(sr, { subtree: true, attributes: true, attributeOldValue: true, childList: true, characterData: true, characterDataOldValue: true });
    for (let i = 0; i < ops; i++) {
      await fire(s, i);
      await new Promise((r) => setTimeout(r, 0));
      await settle(2);
      const recs = [...pending, ...mo.takeRecords()];
      pending = [];
      // A write is redundant when the value after it equals the value before it.
      const chains = new Map();
      for (const r of recs) {
        if (r.type !== "attributes") continue;
        const k = r.target;
        let m = chains.get(k);
        if (!m) chains.set(k, (m = new Map()));
        const list = m.get(r.attributeName) ?? [];
        list.push(r);
        m.set(r.attributeName, list);
      }
      let redundant = 0;
      for (const r of recs) {
        let label = describe(r.target);
        let red = false;
        if (r.type === "attributes") {
          label += `[${r.attributeName}]`;
          const list = chains.get(r.target).get(r.attributeName);
          const idx = list.indexOf(r);
          const after = idx + 1 < list.length ? list[idx + 1].oldValue : r.target.getAttribute(r.attributeName);
          red = after === r.oldValue;
        } else if (r.type === "childList") label += " childList";
        else label += " text";
        if (red) redundant++;
        const src = (sources[label] ??= { n: 0, redundant: 0 });
        src.n++;
        if (red) src.redundant++;
      }
      redundantTotal += redundant;
      per.push(recs.length);
    }
    mo.disconnect();
    el.remove();
    const total = per.reduce((a, b) => a + b, 0);
    return { perOp: total / ops, redundantPerOp: redundantTotal / ops, sources };
  }, { lib: opt.lib, doc: sc.doc, prep: sc.prep, op: sc.op, ops: Number(opt.ops) });
  await page.close();
  results[name] = out;
  const top = Object.entries(out.sources).sort((a, b) => b[1].n - a[1].n).slice(0, Number(opt.top));
  console.log(`\n## ${name}: ${out.perOp.toFixed(1)} records/op, ${out.redundantPerOp.toFixed(1)} redundant`);
  for (const [label, v] of top) console.log(`  ${(v.n / Number(opt.ops)).toFixed(2).padStart(6)}  (${(v.redundant / Number(opt.ops)).toFixed(2)} redundant)  ${label}`);
}
if (opt.json) await writeFile(opt.json, JSON.stringify(results, null, 2));
await browser.close();
server.close();

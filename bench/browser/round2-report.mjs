#!/usr/bin/env node
// Pairwise tables for the round-2 campaign (docs/research/stack-refactor/18-before-after.md,
// "Round 2 campaign"), built from the raw run files of bench/browser/round2-suite.sh:
//
//   node bench/browser/round2-report.mjs bench/results/r2/*.json > bench/results/r2/summary.md
//
// run.mjs compares every variant with the first one only. A three-way run (ca0823c, final, r2)
// also needs r2 against final, so this compares every pair of variants in a run (earlier variant =
// baseline), on the primary sample and on the secondary metrics of before-after-report.mjs (work,
// frameMs, syncMs), with the same clustered statistics (stats.mjs compare). Holm adjusts across
// every primary comparison of one run file, and separately across its secondary comparisons. Each
// file also gets its machine-load line: median host CPU busy share, median calibration loop and the
// rounds whose calibration exceeded 1.25x the file's median.
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { compare, holm, quantile } from "./stats.mjs";

const files = process.argv.slice(2).filter((f) => f.endsWith(".json"));
const flat = (xs) => (Array.isArray(xs) ? xs.flatMap((x) => (Array.isArray(x) ? flat(x) : [x])) : [xs]);
const nums = (xs) => flat(xs).filter((x) => typeof x === "number" && Number.isFinite(x));
const fmt = (x) => (!Number.isFinite(x) ? "n/a" : x >= 1000 ? `${(x / 1000).toFixed(2)} s` : x >= 100 ? x.toFixed(0) : x >= 10 ? x.toFixed(1) : x >= 1 ? x.toFixed(2) : x.toPrecision(2));
const r2 = (x) => (!Number.isFinite(x) ? "n/a" : x < 0.1 ? x.toFixed(3) : x.toFixed(2));
const ratio = (c) => `${r2(c.medianRatio.estimate)} [${r2(c.medianRatio.lo)}, ${r2(c.medianRatio.hi)}]`;
const pct = (x) => (Number.isFinite(x) ? `${(x * 100).toFixed(1)}%` : "n/a");

function buildName(label) {
  const dup = label.match(/ #(\d+)$/)?.[1];
  const build = label.match(/builds\/([^/?&# ]+)\//)?.[1]?.replace(/-app$/, "") ?? "dist";
  const renderer = label.match(/[?&]renderer=([a-z0-9]+)/)?.[1];
  return `${build}${renderer ? ` [${renderer}]` : ""}${dup ? ` #${dup}` : ""}`;
}
function renderers(v) {
  const seen = new Set(v.roundInfo.flatMap((i) => flat([i.metrics?.renderer, i.info?.renderers])).filter((x) => typeof x === "string"));
  return [...seen].map((r) => (r === "unset" ? "canvas2d*" : r)).join("/") || "-";
}
const env = (j) => {
  const c = j.config;
  const mobile = c.viewport.width < 800;
  return `${j.env.browser.name === "chromium" ? "" : `${j.env.browser.name} `}${c.cpuThrottle}x${mobile ? ` ${c.viewport.width}x${c.viewport.height}@${c.dpr}${c.touch ? " touch" : ""}` : ""}${j.env.browser.channel ? ` ${j.env.browser.channel}` : ""}`;
};

const primary = [];
const secondary = [];
const loads = [];
for (const file of files) {
  const j = JSON.parse(readFileSync(file, "utf8"));
  if (!Array.isArray(j.runs)) continue;
  const label = basename(file).replace(/\.json$/, "");
  const load = j.runs.flatMap((r) => r.roundLoad ?? []);
  const cal = nums(load.map((l) => l.calibrationMs));
  const calMed = quantile(cal, 0.5);
  loads.push({ label, rounds: load.length, busy: pct(quantile(nums(load.map((l) => l.hostCpuBusy)), 0.5)), busyMax: pct(Math.max(...nums(load.map((l) => l.hostCpuBusy)))), cal: fmt(calMed), slow: cal.filter((c) => c > 1.25 * calMed).length });
  const filePrimary = [];
  const fileSecondary = [];
  for (const run of j.runs) {
    const params = Object.entries(run.params).map(([k, v]) => `${k}=${v}`).join(" ") || "-";
    const vs = run.variants;
    for (let a = 0; a < vs.length; a++) {
      for (let b = a + 1; b < vs.length; b++) {
        const base = vs[a];
        const v = vs[b];
        const row = { scenario: j.scenario.name, params, env: env(j), label, pair: `${buildName(base.label)} → ${buildName(v.label)}`, rBase: renderers(base), rCand: renderers(v) };
        const idx = base.roundInfo.map((info, i) => [i, v.roundInfo.findIndex((o) => o.round === info.round)]).filter(([, k]) => k >= 0);
        if (!idx.length || base.error || v.error) {
          primary.push({ ...row, error: v.error ?? base.error ?? "no data" });
          continue;
        }
        const A = idx.map(([i]) => base.rounds[i]);
        const B = idx.map(([, k]) => v.rounds[k]);
        filePrimary.push({ ...row, A, B, raw: compare(A, B, { seed: 1 }) });
        for (const key of ["work", "frameMs", "syncMs"]) {
          const sa = idx.map(([i]) => nums(base.roundInfo[i].metrics?.[key]));
          const sb = idx.map(([, k]) => nums(v.roundInfo[k].metrics?.[key]));
          if (sa.some((x) => !x.length) || sb.some((x) => !x.length) || sa.flat().every((x) => x === 0)) continue;
          fileSecondary.push({ ...row, key, A: sa, B: sb, raw: compare(sa, sb, { seed: 1 }) });
        }
      }
    }
  }
  for (const [list, out] of [[filePrimary, primary], [fileSecondary, secondary]]) {
    const adj = holm(list.map((s) => s.raw.mannWhitney.p));
    list.forEach((s, i) => {
      const c = compare(s.A, s.B, { seed: 1, pAdjusted: adj[i] });
      const a = s.A.flat();
      const b = s.B.flat();
      out.push({ ...s, bMed: fmt(quantile(a, 0.5)), bP95: fmt(quantile(a, 0.95)), cMed: fmt(quantile(b, 0.5)), cP95: fmt(quantile(b, 0.95)), ratio: ratio(c), p95r: r2(c.p95Ratio.estimate), won: `${c.roundsCandidateFaster}/${c.roundRatios.length}`, mde: `±${pct(c.mde)}`, verdict: c.verdict + (c.clustered ? "" : " (unclustered)") });
    });
  }
}

console.log("# Round 2 campaign: all pairwise comparisons\n");
console.log(`Generated by \`node bench/browser/round2-report.mjs\` from ${loads.length} run files. Builds by frozen folder: ca0823c = before the refactor, final = round-1 tip, r2 = round-2 tip. Ratios are candidate / baseline (below 1 is faster). Holm per run file.\n`);
console.log("## Machine load per run file\n");
console.log("| Run | Rounds | Host CPU busy, median (max) | Calibration median ms | Rounds over 1.25x |");
console.log("|---|---:|---|---:|---:|");
for (const l of loads) console.log(`| ${l.label} | ${l.rounds} | ${l.busy} (${l.busyMax}) | ${l.cal} | ${l.slow} |`);
console.log("\n## Primary samples\n");
console.log("| Run | Params | CPU / device | Baseline → candidate | Renderer | Baseline median (p95) | Candidate median (p95) | Ratio [95% CI] | p95 ratio | Rounds faster | MDE | Verdict |");
console.log("|---|---|---|---|---|---|---|---|---:|---:|---:|---|");
for (const r of primary) {
  if (r.error) console.log(`| ${r.label} | ${r.params} | ${r.env} | ${r.pair} | | error: ${r.error} | | | | | | |`);
  else console.log(`| ${r.label} | ${r.params} | ${r.env} | ${r.pair} | ${r.rBase} → ${r.rCand} | ${r.bMed} (${r.bP95}) | ${r.cMed} (${r.cP95}) | ${r.ratio} | ${r.p95r} | ${r.won} | ${r.mde} | ${r.verdict} |`);
}
console.log("\n## Secondary metrics\n");
console.log("| Run | Params | CPU / device | Metric | Baseline → candidate | Baseline median (p95) | Candidate median (p95) | Ratio [95% CI] | Rounds faster | MDE | Verdict |");
console.log("|---|---|---|---|---|---|---|---|---:|---:|---|");
for (const s of secondary) console.log(`| ${s.label} | ${s.params} | ${s.env} | ${s.key} | ${s.pair} | ${s.bMed} (${s.bP95}) | ${s.cMed} (${s.cP95}) | ${s.ratio} | ${s.won} | ${s.mde} | ${s.verdict} |`);

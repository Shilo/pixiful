#!/usr/bin/env node
// Before/after tables for the round-1 campaign (docs/research/stack-refactor/18-before-after.md),
// built from the raw run files of bench/browser/before-after-suite.sh:
//
//   node bench/browser/before-after-report.mjs bench/results/final/*.json > bench/results/final/summary.md
//
// One row per comparison (every candidate against the run's first variant): medians and p95 with
// 95% CIs, the median ratio with its clustered CI, rounds won, MDE and the harness verdict (Holm
// across the comparisons of that run). Builds are named by their frozen folder: ca0823c = before,
// final = after; "?renderer=" is shown in brackets. The backend each variant actually drew with is
// read from the run (metrics.renderer or the editors mounted after the trials).
//
// Secondary metrics are tested here with the same clustered statistics (stats.mjs compare), Holm
// across the secondary comparisons of one run file:
//   work      main-thread work per animation frame of the rAF-paced HD drags (ui-hd-stroke, ui-hd-pan)
//   frameMs   main-thread work in the frames after a state event (64x64 UI scenarios, HD zoom)
//   syncMs    the synchronous part (dispatch and microtasks) of a sample=shown event
// and frame pacing is summarized without a test: p95 rAF interval and the share of intervals over
// 25 ms (1.5 frames at 60 Hz) for the drags.
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { compare, holm, quantile } from "./stats.mjs";

const files = process.argv.slice(2).filter((f) => f.endsWith(".json"));
const flat = (xs) => (Array.isArray(xs) ? xs.flatMap((x) => (Array.isArray(x) ? flat(x) : [x])) : [xs]);
const nums = (xs) => flat(xs).filter((x) => typeof x === "number" && Number.isFinite(x));
const fmt = (x) => (!Number.isFinite(x) ? "n/a" : x >= 1000 ? `${(x / 1000).toFixed(2)} s` : x >= 100 ? x.toFixed(0) : x >= 10 ? x.toFixed(1) : x >= 1 ? x.toFixed(2) : x.toPrecision(2));
const ci = (i) => `${fmt(i.estimate)} [${fmt(i.lo)}, ${fmt(i.hi)}]`;
const r2 = (x) => (!Number.isFinite(x) ? "n/a" : x < 0.1 ? x.toFixed(3) : x.toFixed(2));
const ratio = (c) => `${r2(c.medianRatio.estimate)} [${r2(c.medianRatio.lo)}, ${r2(c.medianRatio.hi)}]`;
const pct = (x) => (Number.isFinite(x) ? `${(x * 100).toFixed(1)}%` : "n/a");

/** "before", "after", "after [canvas2d]", "after #2" from a variant label. */
function buildName(label) {
  const dup = label.match(/ #(\d+)$/)?.[1];
  const build = label.match(/builds\/([^/?&# ]+)\//)?.[1]?.replace(/-app$/, "");
  const name = build === "ca0823c" ? "before" : build === "final" ? "after" : build ?? (/[?&](lib|app)=/.test(label) ? "custom" : "dist");
  const renderer = label.match(/[?&]renderer=([a-z0-9]+)/)?.[1];
  const zen = /[?&]zen=1/.test(label) ? " zen" : "";
  return `${name}${renderer ? ` [${renderer}]` : ""}${zen}${dup ? ` #${dup}` : ""}`;
}

function renderers(v) {
  const seen = new Set(v.roundInfo.flatMap((i) => flat([i.metrics?.renderer, i.info?.renderers])).filter((x) => typeof x === "string"));
  return [...seen].map((r) => (r === "unset" ? "canvas2d*" : r)).join("/") || "-";
}

const env = (j) => {
  const c = j.config;
  const mobile = c.viewport.width < 800;
  return `${c.cpuThrottle}x${mobile ? ` ${c.viewport.width}x${c.viewport.height}@${c.dpr}${c.touch ? " touch" : ""}` : ""}${j.env.browser.channel ? ` ${j.env.browser.channel}` : ""}`;
};

let runFiles = 0;
const rows = [];
const secondary = [];
const pacing = [];
for (const file of files) {
  const j = JSON.parse(readFileSync(file, "utf8"));
  // Leak and memory files (ui-leaks.mjs, ui-hd-memory.mjs) have no interleaved runs; their .md stands alone.
  if (!Array.isArray(j.runs)) continue;
  runFiles++;
  const label = basename(file).replace(/^.*?-\d{4}-\d{2}-\d{2}-\d{2}-\d{2}-\d{2}-?/, "").replace(/\.json$/, "");
  const fileSecondary = [];
  for (const run of j.runs) {
    const params = Object.entries(run.params).filter(([k]) => k !== "lib").map(([k, v]) => `${k}=${v}`).join(" ") || "-";
    const [base, ...rest] = run.variants;
    if (!base) continue;
    for (const v of rest) {
      const c = v.comparison;
      const err = v.error ?? base.error;
      if (!c || !v.summary || !base.summary) {
        rows.push({ scenario: j.scenario.name, params, env: env(j), label, base: buildName(base.label), cand: buildName(v.label), error: err ?? "no data" });
        continue;
      }
      rows.push({
        scenario: j.scenario.name, params, env: env(j), label, base: buildName(base.label), cand: buildName(v.label),
        rBase: renderers(base), rCand: renderers(v), n: `${base.summary.n}/${v.summary.n}`,
        bMed: ci(base.summary.median), bP95: fmt(base.summary.p95.estimate), cMed: ci(v.summary.median), cP95: fmt(v.summary.p95.estimate),
        ratio: ratio(c), p95r: r2(c.p95Ratio.estimate), won: `${c.roundsCandidateFaster}/${c.roundRatios.length}`, mde: `±${pct(c.mde)}`, verdict: c.verdict + (c.clustered ? "" : " (unclustered)"),
        error: v.error || base.error ? `partial: ${v.error ?? base.error}` : "",
      });
      // Secondary metrics, per round: concatenate the metric arrays of the round's trials.
      const pairs = base.roundInfo.map((info, i) => [i, v.roundInfo.findIndex((o) => o.round === info.round)]).filter(([, k]) => k >= 0);
      for (const key of ["work", "frameMs", "syncMs"]) {
        const a = pairs.map(([i]) => nums(base.roundInfo[i].metrics?.[key]));
        const b = pairs.map(([, k]) => nums(v.roundInfo[k].metrics?.[key]));
        if (!a.length || a.some((x) => !x.length) || b.some((x) => !x.length) || a.flat().every((x) => x === 0)) continue;
        const raw = compare(a, b, { seed: 1 });
        fileSecondary.push({ scenario: j.scenario.name, params, env: env(j), label, base: buildName(base.label), cand: buildName(v.label), key, a, b, raw });
      }
      // Frame pacing of the rAF-paced drags.
      const ia = nums(base.roundInfo.map((i) => i.metrics?.interval));
      const ib = nums(v.roundInfo.map((i) => i.metrics?.interval));
      if (ia.length && ib.length) {
        const over = (xs) => xs.filter((x) => x > 25).length / xs.length;
        pacing.push({ scenario: j.scenario.name, params, env: env(j), base: buildName(base.label), cand: buildName(v.label), bP95: fmt(quantile(ia, 0.95)), cP95: fmt(quantile(ib, 0.95)), bOver: pct(over(ia)), cOver: pct(over(ib)), bMax: fmt(Math.max(...ia)), cMax: fmt(Math.max(...ib)) });
      }
    }
  }
  const adj = holm(fileSecondary.map((s) => s.raw.mannWhitney.p));
  fileSecondary.forEach((s, i) => {
    const c = compare(s.a, s.b, { seed: 1, pAdjusted: adj[i] });
    const med = (xs) => quantile(xs.flat(), 0.5);
    const p95 = (xs) => quantile(xs.flat(), 0.95);
    secondary.push({ ...s, bMed: fmt(med(s.a)), bP95: fmt(p95(s.a)), cMed: fmt(med(s.b)), cP95: fmt(p95(s.b)), ratio: ratio(c), won: `${c.roundsCandidateFaster}/${c.roundRatios.length}`, mde: `±${pct(c.mde)}`, verdict: c.verdict + (c.clustered ? "" : " (unclustered)") });
  });
}

const order = (a, b) => a.scenario.localeCompare(b.scenario) || a.env.localeCompare(b.env, "en", { numeric: true }) || a.params.localeCompare(b.params, "en", { numeric: true }) || a.cand.localeCompare(b.cand);
console.log("# Before/after campaign: all comparisons\n");
console.log(`Generated by \`node bench/browser/before-after-report.mjs\` from ${runFiles} run files. Builds: before = \`ca0823c\`, after = round-1 tip (\`bench/browser/builds/final\`). Ratios are candidate / baseline (below 1 is faster). Renderer: the backend each side drew with; canvas2d* is a build without render backends. Verdicts: Holm-adjusted per run (primary) or per run file (secondary).\n`);
console.log("## Primary samples\n");
console.log("| Scenario | Params | CPU / device | Run | Baseline → candidate | Renderer | n | Baseline median ms [95% CI] | Baseline p95 | Candidate median ms [95% CI] | Candidate p95 | Ratio [95% CI] | p95 ratio | Rounds faster | MDE | Verdict |");
console.log("|---|---|---|---|---|---|---:|---|---:|---|---:|---|---:|---:|---:|---|");
for (const r of rows.sort(order)) {
  if (r.error && !r.ratio) console.log(`| ${r.scenario} | ${r.params} | ${r.env} | ${r.label} | ${r.base} → ${r.cand} | | | error: ${r.error} | | | | | | | | |`);
  else console.log(`| ${r.scenario} | ${r.params} | ${r.env} | ${r.label} | ${r.base} → ${r.cand} | ${r.rBase} → ${r.rCand} | ${r.n} | ${r.bMed} | ${r.bP95} | ${r.cMed} | ${r.cP95} | ${r.ratio} | ${r.p95r} | ${r.won} | ${r.mde} | ${r.verdict}${r.error ? ` (${r.error})` : ""} |`);
}
console.log("\n## Secondary metrics\n");
console.log("| Scenario | Params | CPU / device | Run | Metric | Baseline → candidate | Baseline median / p95 ms | Candidate median / p95 ms | Ratio [95% CI] | Rounds faster | MDE | Verdict |");
console.log("|---|---|---|---|---|---|---|---|---|---:|---:|---|");
for (const s of secondary.sort(order)) console.log(`| ${s.scenario} | ${s.params} | ${s.env} | ${s.label} | ${s.key} | ${s.base} → ${s.cand} | ${s.bMed} / ${s.bP95} | ${s.cMed} / ${s.cP95} | ${s.ratio} | ${s.won} | ${s.mde} | ${s.verdict} |`);
console.log("\n## Frame pacing of the rAF-paced drags\n");
console.log("| Scenario | Params | CPU / device | Baseline → candidate | p95 interval ms | Intervals over 25 ms | Longest interval ms |");
console.log("|---|---|---|---|---|---|---|");
for (const p of pacing.sort(order)) console.log(`| ${p.scenario} | ${p.params} | ${p.env} | ${p.base} → ${p.cand} | ${p.bP95} → ${p.cP95} | ${p.bOver} → ${p.cOver} | ${p.bMax} → ${p.cMax} |`);

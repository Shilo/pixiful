#!/usr/bin/env node
// Before/after table from load-path runs (bench/browser/load-suite.sh).
//   node bench/browser/load-report.mjs bench/results/load/*.json
// One row per scenario, parameter set and CPU throttle: baseline (first variant, the frozen
// "before" build) and candidate medians and p95 with 95% CIs, the median ratio with its
// clustered CI, rounds won and the verdict. Later files win for the same row.
import { readFileSync } from "node:fs";

const fmt = (x) => (!Number.isFinite(x) ? "n/a" : x >= 1000 ? `${(x / 1000).toFixed(2)} s` : x >= 100 ? `${x.toFixed(0)}` : x >= 10 ? x.toFixed(1) : x.toFixed(2));
const ci = (i) => `${fmt(i.estimate)} [${fmt(i.lo)}, ${fmt(i.hi)}]`;
const r2 = (x) => (Number.isFinite(x) ? x.toFixed(2) : "n/a");
const rows = new Map();
for (const file of process.argv.slice(2)) {
  const j = JSON.parse(readFileSync(file, "utf8"));
  const t = j.config.cpuThrottle;
  for (const run of j.runs) {
    const [base, cand] = run.variants;
    if (!base?.summary || !cand?.summary || !cand.comparison) continue;
    const params = Object.entries(run.params).map(([k, v]) => `${k}=${v}`).join(", ");
    const c = cand.comparison;
    rows.set(`${j.scenario.name}|${params}|${t}`, [
      j.scenario.name.replace(/^load-/, ""), params || "-", `${t}x`, String(cand.summary.n),
      ci(base.summary.median), ci(base.summary.p95), ci(cand.summary.median), ci(cand.summary.p95),
      `${r2(c.medianRatio.estimate)} [${r2(c.medianRatio.lo)}, ${r2(c.medianRatio.hi)}]`, `${c.roundsCandidateFaster}/${c.roundRatios.length}`, c.verdict,
    ]);
  }
}
console.log("| Scenario | Parameters | CPU | n | Before median ms [95% CI] | Before p95 | After median ms [95% CI] | After p95 | After/before [95% CI] | Rounds faster | Verdict |");
console.log("|---|---|---:|---:|---|---|---|---|---|---:|---|");
for (const r of [...rows.values()].sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]) || parseInt(a[2]) - parseInt(b[2]))) console.log(`| ${r.join(" | ")} |`);

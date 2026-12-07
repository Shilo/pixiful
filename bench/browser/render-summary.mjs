#!/usr/bin/env node
// Condense bench/results/<scenario>-*.json render runs into compact markdown
// tables for docs/research/stack-refactor/05-render-benchmarks.md.
//   node bench/browser/render-summary.mjs render-stroke-*-gpu.json [more files or substrings]
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const dir = join(import.meta.dirname, "../results");
const all = readdirSync(dir).filter((f) => f.endsWith(".json") && f.startsWith("render-") && !f.startsWith("render-check"));
const wanted = process.argv.slice(2);
const files = all.filter((f) => wanted.every((w) => w.split("|").some((alt) => f.includes(alt))));

const fmt = (x) => (!Number.isFinite(x) ? "n/a" : Math.abs(x) >= 100 ? x.toFixed(0) : Math.abs(x) >= 10 ? x.toFixed(1) : Math.abs(x) >= 1 ? x.toFixed(2) : x.toPrecision(2));
const med = (xs) => {
  const s = xs.filter(Number.isFinite).sort((a, b) => a - b);
  return s.length ? s[Math.floor((s.length - 1) / 2)] : NaN;
};
const short = (v) => v.replace("render/", "");
const metric = (v, k) => med(v.roundInfo.flatMap((i) => i.metrics?.[k] ?? []));

for (const f of files) {
  const j = JSON.parse(readFileSync(join(dir, f), "utf8"));
  const c = j.config;
  console.log(`\n#### ${f.replace(".json", "")}\n`);
  console.log(`${j.env.browser.name} ${j.env.browser.version}${j.env.browser.channel ? ` (${j.env.browser.channel})` : ""}, GPU \`${c.gpu}\`, CPU ${c.cpuThrottle}x, ${c.viewport.width}x${c.viewport.height} @ dpr ${c.dpr ?? 1}, ${c.rounds} rounds x ${c.trials} trials; WebGL2 ${j.env.page.gpu.webgl2?.renderer?.replace(/ANGLE \(|\(0x[0-9a-f]+\)|Direct3D11 vs_5_0 ps_5_0, /gi, "") ?? "none"}\n`);
  console.log("| Params | Variant | Median ms [95% CI] | p95 ms | Ratio vs baseline [95% CI] | Verdict (MDE) | Submit ms | Notes |");
  console.log("|---|---|---|---:|---|---|---:|---|");
  for (const run of j.runs) {
    const p = Object.entries(run.params).filter(([k]) => k !== "workload").map(([k, v]) => `${k}=${v}`).join(" ");
    for (const v of run.variants) {
      if (!v.summary) {
        console.log(`| ${p} | ${short(v.label)} | error: ${(v.error ?? "").slice(0, 90)} | | | | | |`);
        continue;
      }
      const s = v.summary;
      const cmp = v.comparison;
      const notes = [];
      const comp = metric(v, "compositeMs");
      if (comp > 0) notes.push(`JS composite ${fmt(comp)}`);
      const lost = metric(v, "lostContexts");
      if (Number.isFinite(lost) && run.params.workload === "instances") notes.push(`lost ${lost}`);
      const ip95 = metric(v, "intervalP95");
      if (Number.isFinite(ip95)) notes.push(`rAF p95 ${fmt(ip95)}, dropped ${(100 * metric(v, "dropped")).toFixed(0)}%`);
      const pres = metric(v, "presentedMs");
      if (Number.isFinite(pres)) notes.push(`presented ${fmt(pres)}; ctx ${fmt(metric(v, "contextMs"))}${Number.isFinite(metric(v, "deviceMs")) ? `, device ${fmt(metric(v, "deviceMs"))}` : ""}, program ${fmt(metric(v, "programMs"))}`);
      console.log(
        `| ${p} | ${short(v.label)}${cmp ? "" : " (base)"} | ${fmt(s.median.estimate)} [${fmt(s.median.lo)}, ${fmt(s.median.hi)}] | ${fmt(s.p95.estimate)} | ${cmp ? `${fmt(cmp.medianRatio.estimate)} [${fmt(cmp.medianRatio.lo)}, ${fmt(cmp.medianRatio.hi)}]` : ""} | ${cmp ? `${cmp.verdict} (±${(cmp.mde * 100).toFixed(0)}%, ${cmp.roundsCandidateFaster}/${cmp.roundRatios.length} rounds faster)` : ""} | ${fmt(metric(v, "submitMs"))} | ${notes.join("; ")} |`,
      );
    }
  }
}

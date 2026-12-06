#!/usr/bin/env node
// Per-event summary of UI bench results (bench/browser/scenarios/ui-*.mjs). The harness markdown
// gives the script-time statistics and verdicts; this adds the per-event metrics the UI variants
// record: frame work, DOM writes, CDP layouts and style recalcs per event, long animation frames,
// rAF pacing for the rAF-driven HD drags, and the method breakdown of profile runs.
//
//   node bench/browser/ui-report.mjs bench/results/ui/*.json > summary.md
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { describe, quantileSorted } from "./stats.mjs";

const files = process.argv.slice(2).filter((f) => f.endsWith(".json") && !basename(f).startsWith("ui-leaks") && !basename(f).startsWith("ui-hd-memory"));
const flat = (xs) => (Array.isArray(xs) ? xs.flatMap((x) => (Array.isArray(x) ? flat(x) : [x])) : []);
const q = (xs, p) => {
  const s = xs.filter(Number.isFinite).sort((a, b) => a - b);
  return s.length ? quantileSorted(s, p) : NaN;
};
const sum = (xs) => xs.reduce((a, b) => a + b, 0);
const f = (x, d = 3) => (Number.isFinite(x) ? (Math.abs(x) >= 100 ? x.toFixed(0) : Math.abs(x) >= 10 ? x.toFixed(1) : x.toPrecision(d)) : "n/a");
const ci = (c) => `${f(c.estimate)} [${f(c.lo)}, ${f(c.hi)}]`;
// A frozen build (?lib=/bench/browser/builds/<name>/index.js) is shown by its folder name.
const short = (label) => label.replace(/\?lib=[^ #]*?builds\/([^/ #]+)\/[^ #]*/, " [$1]").replace(/\?lib=[^ #]*/, "");

const main = [];
const pace = [];
const prof = [];
const ends = [];
const firsts = [];
for (const file of files) {
  const j = JSON.parse(readFileSync(file, "utf8"));
  const tag = `${j.scenario.name} ${j.config.cpuThrottle}x${j.config.gpu !== "default" ? ` ${j.config.gpu}` : ""}${j.config.viewport.width < 800 ? ` ${j.config.viewport.width}x${j.config.viewport.height}@${j.config.dpr ?? 1}` : ""}`;
  for (const run of j.runs) {
    const params = Object.entries(run.params).filter(([k]) => k !== "lib" && k !== "profile").map(([k, v]) => `${k}=${v}`).join(" ");
    for (const v of run.variants) {
      if (!v.rounds.length) continue;
      const samples = v.rounds.flat();
      const d = describe(samples);
      const ms = v.roundInfo.map((i) => i.metrics ?? {});
      const events = sum(ms.map((m) => sum(flat(m.events))));
      const frame = ms.flatMap((m) => flat(m.frameMs ?? m.work));
      const writes = sum(ms.flatMap((m) => flat(m.writes))) + sum(ms.flatMap((m) => flat(m.frameWrites)));
      const layouts = sum(v.roundInfo.map((i) => i.cdp?.LayoutCount ?? 0));
      const recalcs = sum(v.roundInfo.map((i) => i.cdp?.RecalcStyleCount ?? 0));
      const loafCount = sum(v.roundInfo.map((i) => i.loaf?.count ?? 0));
      const loafMax = Math.max(...v.roundInfo.map((i) => i.loaf?.maxMs ?? 0));
      const per = (x) => (events ? x / events : NaN);
      const row = { tag, params, label: short(v.label), d, frame, events, writes: per(writes), layouts: per(layouts), recalcs: per(recalcs), loaf: per(loafCount) * 100, loafMax, c: v.comparison };
      const isProfile = ms.some((m) => m.profile);
      const downs = ms.flatMap((m) => flat(m.downMs));
      if (downs.length && !isProfile) {
        const ws = flat(ms.map((m) => m.writes));
        const writesOn = samples.filter((_, i) => ws[i] > 0);
        ends.push({ ...row, down: q(downs, 0.5), up: q(ms.flatMap((m) => flat(m.upMs)), 0.5), dw: q(ms.flatMap((m) => flat(m.downWrites)), 0.5), uw: q(ms.flatMap((m) => flat(m.upWrites)), 0.5), mean: sum(samples) / samples.length, busy: writesOn.length, busyMed: q(writesOn, 0.5), quiet: q(samples.filter((_, i) => !(ws[i] > 0)), 0.5) });
      }
      const ready = ms.flatMap((m) => flat(m.readyMs));
      if (ready.length) firsts.push({ ...row, ready: q(ready, 0.5), input: q(ms.flatMap((m) => flat(m.inputMs)), 0.5), first: q(ms.flatMap((m) => flat(m.frameMs)), 0.5), cold: q(ms.map((m) => m.coldMs).flat(), 0.5) });
      if (!isProfile) main.push(row);
      const intervals = ms.flatMap((m) => flat(m.interval));
      if (intervals.length) {
        const works = ms.flatMap((m) => flat(m.work));
        pace.push({ ...row, i50: q(intervals, 0.5), i95: q(intervals, 0.95), slow: intervals.filter((x) => x > 25).length / intervals.length, w50: q(works, 0.5), w95: q(works, 0.95) });
      }
      if (isProfile) {
        // Sum over every trial of every round; per event.
        const acc = { script: {}, frame: {} };
        for (const m of ms) {
          for (const p of flat(m.profile ?? [])) {
            for (const phase of ["script", "frame"]) {
              for (const [name, s] of Object.entries(p[phase] ?? {})) {
                const a = (acc[phase][name] ??= { calls: 0, inclMs: 0, selfMs: 0 });
                a.calls += s.calls;
                a.inclMs += s.inclMs;
                a.selfMs += s.selfMs;
              }
            }
          }
        }
        prof.push({ ...row, acc, scriptTotal: sum(samples), frameTotal: sum(frame) });
      }
    }
  }
}

const out = [];
out.push("## Per-event results", "", "Script = dispatch + microtasks (the harness sample). Frame = main-thread work in the measured frame(s) after the event (or per rAF-paced frame for HD drags). Writes = MutationObserver records in the shadow root (script + frame). Layouts and style recalcs = CDP counts over the timed trials / events (include frame and forced layouts). LoAF = long animation frames per 100 events.", "");
out.push("| Scenario | Params | Variant | n | Script median ms [95% CI] | Script p95 [95% CI] | Frame median | Frame p95 | DOM writes/event | Layouts/event | Style recalcs/event | LoAF/100 | Longest LoAF ms | vs baseline |", "|---|---|---|---:|---|---|---:|---:|---:|---:|---:|---:|---:|---|");
for (const r of main) {
  out.push(`| ${r.tag} | ${r.params} | ${r.label} | ${r.d.n} | ${ci(r.d.median)} | ${ci(r.d.p95)} | ${f(q(r.frame, 0.5))} | ${f(q(r.frame, 0.95))} | ${f(r.writes)} | ${f(r.layouts)} | ${f(r.recalcs)} | ${f(r.loaf)} | ${f(r.loafMax)} | ${r.c ? `${ci(r.c.medianRatio)} ${r.c.verdict} (MDE ±${(r.c.mde * 100).toFixed(1)}%)` : ""} |`);
}
if (ends.length) {
  out.push("", "## Drags: pointer down, up and moves that wrote to the DOM", "", "| Scenario | Variant | Down script ms | Up script ms | Down DOM writes | Up DOM writes | Move mean ms | Moves with DOM writes | Their median ms | Other moves median ms |", "|---|---|---:|---:|---:|---:|---:|---:|---:|---:|");
  for (const r of ends) out.push(`| ${r.tag} | ${r.label} | ${f(r.down)} | ${f(r.up)} | ${f(r.dw)} | ${f(r.uw)} | ${f(r.mean)} | ${r.busy} of ${r.d.n} | ${f(r.busyMed)} | ${f(r.quiet)} |`);
}
if (firsts.length) {
  out.push("", "## Mount to first input", "", "| Scenario | Variant | Total median ms | Ready ms | First input script ms | First frame work ms | Cold first mount total ms |", "|---|---|---:|---:|---:|---:|---:|");
  for (const r of firsts) out.push(`| ${r.tag} | ${r.label} | ${f(r.d.median.estimate)} | ${f(r.ready)} | ${f(r.input)} | ${f(r.first)} | ${f(r.cold)} |`);
}
if (pace.length) {
  out.push("", "## Frame pacing (rAF-paced drags)", "", "Intervals are rAF-to-rAF (headless: virtual 60 Hz begin-frame source). Work = main-thread time from the frame's first rAF callback to a task after the frame.", "");
  out.push("| Scenario | Params | Variant | Moves | Interval p50 | Interval p95 | Intervals > 25 ms | Work p50 | Work p95 | Move dispatch median | p95 |", "|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|");
  for (const r of pace) out.push(`| ${r.tag} | ${r.params} | ${r.label} | ${r.events} | ${f(r.i50)} | ${f(r.i95)} | ${(r.slow * 100).toFixed(1)}% | ${f(r.w50)} | ${f(r.w95)} | ${f(r.d.median.estimate)} | ${f(r.d.p95.estimate)} |`);
}
if (prof.length) {
  out.push("", "## Method breakdown (profile runs)", "", "Inclusive ms per event of wrapped Workspace methods, by phase. Shares are of script time (dispatch + microtasks) and of script + frame time.", "");
  for (const r of prof) {
    const ev = r.events || 1;
    out.push(`### ${r.tag} ${r.params}`, "", `Script ${f(r.scriptTotal / ev)} ms/event, frame ${f(r.frameTotal / ev)} ms/event (${ev} events).`, "");
    out.push("| Phase | Method | Calls/event | Inclusive ms/event | Self ms/event | % of script | % of script + frame |", "|---|---|---:|---:|---:|---:|---:|");
    for (const phase of ["script", "frame"]) {
      const rows = Object.entries(r.acc[phase]).sort((a, b) => b[1].inclMs - a[1].inclMs).filter(([, s]) => s.inclMs / ev >= 0.005).slice(0, 14);
      for (const [name, s] of rows) {
        out.push(`| ${phase} | ${name} | ${f(s.calls / ev)} | ${f(s.inclMs / ev)} | ${f(s.selfMs / ev)} | ${phase === "script" ? `${((100 * s.inclMs) / r.scriptTotal).toFixed(1)}%` : ""} | ${((100 * s.inclMs) / (r.scriptTotal + r.frameTotal)).toFixed(1)}% |`);
      }
    }
    out.push("");
  }
}
console.log(out.join("\n"));

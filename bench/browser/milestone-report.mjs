// node bench/browser/milestone-report.mjs <Windows.json> <Android.json>
// Supply the November tag, December baseline, early PR, release, candidate
// and November repeat in that order. Each file is analyzed separately.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { bootstrapRatioCI, holm, mannWhitneyU, median, quantile } from "./stats.mjs";

const labels = {
  mount: "First pencil mark", down: "32 px press", main: "32 px move", work: "Brush frame work",
  up: "32 px release", lastMoveFrame: "Last move to frame task", refresh: "Animation clock span",
  finalWork: "Final callback to task", pencil: "1 px pencil", eraser: "1 px eraser",
  line: "Mirrored line move", lineWork: "Line frame work", lineUp: "Line release",
  edge: "Off-center line move", edgeWork: "Off-center line work",
  step: "Frame step", stepGap: "Longest step gap", visibility: "Layer visibility",
  tools: "Tool shortcut", pan: "Pan dispatch", panWork: "Pan frame work", panInterval: "Pan interval",
  move: "Masked Move dispatch", gesture: "Full masked drag", rotate: "Rotate", install: "Install clips",
  prune: "Recheck clips", save: "Project save", load: "Project open",
};
const ms = v => Number(v.toFixed(v < 1 ? 3 : 2));
const p = x => x < 0.001 ? "<.001" : x.toFixed(3);
const comparisons = [[0, 4], [1, 4], [2, 4], [3, 4], [0, 5]];

for (const path of process.argv.slice(2)) {
  const { config, runs, diagnostics } = JSON.parse(readFileSync(path));
  assert(!diagnostics && runs.length === 1 && config.rounds >= 5);
  assert(!config.reusePage && config.trials === 1 && config.warmup === 0 && Number(config.iterations) === 1);
  const v = runs[0].variants;
  assert.equal(v.length, 6);
  assert.equal(new Set(v.map(a => a.url)).size, 5);
  assert.equal(v[0].url, v[5].url, "Repeat the first build last");
  const rows = v.flatMap(a => {
    assert(!a.error, a.error);
    assert.equal(a.rounds.length, config.rounds);
    assert.equal(a.roundInfo.length, config.rounds);
    a.roundInfo.forEach((r, i) => assert.equal(r.round, i));
    assert.equal(new Set(a.roundInfo.flatMap(r => r.metrics.renderer)).size, 1, "Renderer changed between rounds");
    return a.roundInfo;
  });
  for (const r of rows) {
    assert(r.foreground?.focused && !r.foreground.misses);
    assert.deepEqual(r.errors, []);
    assert.equal(r.metrics.stage.length, 1);
    assert.deepEqual(r.metrics.stage, rows[0].metrics.stage);
  }
  for (const hash of ["sha256", "pencilHash", "eraserHash", "lineHash", "edgeHash", "moveHash"]) {
    const hashes = rows.map(r => {
      const values = r.metrics[hash].flat(Infinity);
      assert.equal(values.length, 1);
      assert.match(values[0], /^[0-9a-f]{64}$/);
      return values[0];
    });
    assert.equal(new Set(hashes).size, 1, hash + " diverged");
  }
  console.error(path, "rounds", config.rounds, "seed", config.seed, "geometry", rows[0].metrics.stage[0],
    "renderers", v.map(a => [...new Set(a.roundInfo.flatMap(r => r.metrics.renderer))]));
  const table = [], detail = [];
  for (const [key, label] of Object.entries(labels)) {
    const t = v.map(a => key === "main" ? a.rounds : a.roundInfo.map(r => r.metrics[key].flat(Infinity)));
    for (const g of t) for (const values of g) {
      assert(values.length && values.every(x => Number.isFinite(x) && x >= 0), key);
    }
    const ps = holm(comparisons.map(([a, b]) => mannWhitneyU(t[b].map(median), t[a].map(median)).p));
    const evidence = comparisons.map(([a, b], i) => {
      const { estimate, lo, hi } = bootstrapRatioCI(t[a], t[b], median, { clustered: true });
      const verdict = ps[i] >= .05 ? "?" : hi < 1 ? "faster" : lo > 1 ? "slower" : "?";
      return { verdict, cell: `${estimate.toFixed(3)} [${lo.toFixed(3)}, ${hi.toFixed(3)}] / ${p(ps[i])}` };
    });
    const verdicts = ps[4] < .05 ? "control split" : evidence.slice(0, 4).map(e => e.verdict).join(" ");
    const row = [label, ...t.map(g => ms(median(g.flat()))), verdicts];
    table.push(row);
    detail.push([label, ...evidence.map(e => e.cell), ...[0, 3, 4].map(i => ms(quantile(t[i].flat(), .95)))]);
  }
  for (const [group, columns] of [
    [table, ["Nov", "Dec", "Early PR", "Release", "Candidate", "Nov repeat", "Verdicts in baseline order"]],
    [detail, ["vs Nov", "vs Dec", "vs early PR", "vs release", "Nov control", "Nov p95", "Release p95", "Candidate p95"]],
  ]) {
    console.log("| Action | " + columns.join(" | ") + " |");
    console.log("|---|" + "---:|".repeat(columns.length));
    for (const row of group) console.log("| " + row.join(" | ") + " |");
    console.log();
  }
}

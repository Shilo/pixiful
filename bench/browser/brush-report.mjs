// node bench/browser/brush-report.mjs <hd-stroke.json> [...]
// Order: baseline, optional intermediate release, candidate, baseline repeat.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { bootstrapRatioCI, holm, mannWhitneyU, median, quantile } from "./stats.mjs";

const labels = {
  down: "Press", move: "Move", up: "Release", input: "All input handlers", work: "Callback to task",
  sum: "Sum of movement callbacks", interval: "Movement interval",
  lastMoveFrame: "Last move to task", refresh: "Animation clock span", finalWork: "Final callback to task",
};
const fmt = value => +value.toFixed(3);
const files = process.argv.slice(2);
assert(files.length, "Supply at least one hd-stroke result");
for (const path of files) {
  const { config, runs, diagnostics, env } = JSON.parse(readFileSync(path));
  assert(!diagnostics && !config.reusePage && config.rounds >= 5 && config.warmup >= 1);
  assert.equal(Number(config.iterations), 1);
  for (const { variants, params } of runs) {
    assert(Number(params.verify) && Number(params.releaseFrame) && params.moves > 0);
    assert(!params.profile && !params.probeRelease && !params.probeCalls && params.metric !== "down");
    const n = variants.length, last = n - 1, candidate = n - 2;
    assert(n === 3 || n === 4);
    assert.equal(new Set(variants.map(v => v.url)).size, last);
    assert.equal(variants[0].url, variants[last].url, "Missing A/A repeat");
    const stage = variants[0].roundInfo[0].metrics.stage[0];
    const hashes = new Set(), renderers = new Set();
    let windowsChecks = 0, focusedRounds = 0;
    for (const v of variants) {
      assert(!v.error && v.url.split("?")[0].endsWith("/ui/hd-stroke.mjs"), v.error);
      assert.equal(v.roundInfo.length, config.rounds);
      assert.equal(v.rounds.length, config.rounds);
      for (const [i, { round, metrics, errors, foreground }] of v.roundInfo.entries()) {
        assert.equal(i, round);
        assert.deepEqual(errors, []);
        if (!env.browser.headless) {
          assert(foreground?.focused && !foreground.misses);
          focusedRounds++;
          if (!env.browser.cdp) {
            assert(foreground.checks > 0, "Missing Windows foreground checks");
            windowsChecks += foreground.checks;
          }
        }
        assert.deepEqual(metrics.events, Array(config.trials).fill(params.moves));
        assert.equal(metrics.stage.length, config.trials);
        for (const s of metrics.stage) assert.deepEqual(s, stage);
        assert.equal(metrics.sha256.flat().length, config.trials);
        for (const hash of metrics.sha256.flat()) {
          assert.match(hash, /^[a-f0-9]{64}$/);
          hashes.add(hash);
        }
        assert.equal(metrics.renderer.length, config.trials);
        for (const renderer of metrics.renderer) {
          assert(["canvas2d", "webgl2", "webgpu"].includes(renderer), "Unknown renderer");
          renderers.add(renderer);
        }
      }
    }
    assert.equal(hashes.size, 1, "Native artwork differs");
    assert.equal(renderers.size, 1, "Renderer changed");
    console.log(path, env.browser.headless ? "Headless diagnostic" : "Foreground", params,
      { stage, focusedRounds, windowsChecks: windowsChecks || "n/a", hashes: [...hashes], renderers: [...renderers] });
    const pairs = Array.from({ length: candidate }, (_, i) => [i, candidate]);
    if (candidate === 2) pairs.push([0, 1]);
    pairs.push([0, last]);
    const earlier = candidate === 2 ? " Intermediate |" : "";
    console.log(`| Metric | Base |${earlier} Candidate | Repeat | ${pairs.map(([a, b]) => b + " vs " + a).join(" | ")} |`);
    console.log("|---|" + "---:|".repeat(n + pairs.length));
    for (const [key, name] of Object.entries(labels)) {
      const times = variants.map(v => v.roundInfo.map(({ metrics }, i) => {
        if (key === "input") {
          // One stroke per trial. Sum the measured dispatches before taking
          // medians, without counting any waits between events.
          const up = metrics.up.flat(), moves = v.rounds[i];
          return metrics.down.flat().map((down, trial) => {
            const first = trial * params.moves;
            return moves.slice(first, first + params.moves).reduce((a, b) => a + b, down) + up[trial];
          });
        }
        if (key === "sum") {
          // Each paced stroke adds a drain callback after the last move. Keep
          // all of them, including cheap callbacks without a canvas draw.
          assert.equal(metrics.work.length, config.trials);
          return metrics.work.map(work => {
            assert.equal(work.length, params.moves + 1);
            return work.reduce((a, b) => a + b, 0);
          });
        }
        const values = key === "move" ? v.rounds[i] : metrics[key].flat();
        const count = key === "work" ? params.moves + 1 : key === "move" || key === "interval" ? params.moves : 1;
        assert.equal(values.length, config.trials * count);
        assert(values.every(x => Number.isFinite(x) && x >= 0));
        return values;
      }));
      const ps = holm(pairs.map(([a, b]) => mannWhitneyU(times[a].map(median), times[b].map(median)).p));
      const stats = times.map(t => `${fmt(median(t.flat()))} / ${fmt(quantile(t.flat(), .95))}`);
      const evidence = pairs.map(([a, b], i) => {
        const { estimate, lo, hi } = bootstrapRatioCI(times[a], times[b], median, { clustered: true });
        const p = ps[i];
        const verdict = ps.at(-1) < .05 ? "split control" : p >= .05 ? "?" : hi < 1 ? "faster" : lo > 1 ? "slower" : "?";
        return `${fmt(estimate)} [${fmt(lo)}, ${fmt(hi)}] / ${p < .001 ? "<.001" : p.toFixed(4)} ${verdict}`;
      });
      console.log("| " + [name, ...stats, ...evidence].join(" | ") + " |");
    }
    const intervals = variants.map(v => v.roundInfo.flatMap(r => r.metrics.interval.flat()));
    console.log("Movement intervals above 25 ms", intervals.map(t => t.filter(x => x > 25).length), "of", intervals[0].length);
  }
}

// Report auxiliary metrics by independent round, rejecting partial runs and divergent output.
import { readFileSync } from "node:fs";
import { compare, holm, median, quantile } from "./stats.mjs";
import assert from "node:assert/strict";
const fmt = (x) => Number(x.toFixed(3));
const files = process.argv.slice(2);
const dispatchOnly = files[0] === "--dispatch";
if (dispatchOnly) files.shift();
for (const file of files) {
  const { runs, diagnostics } = JSON.parse(readFileSync(file));
  assert(!diagnostics, "Profiler data is diagnostic only");
  for (const { params, variants } of runs) {
    const metric = (v, key) => v.roundInfo.map((r) => [r.metrics[key] ?? []].flat(Infinity));
    const digest = new Set();
    const stage = variants[0].roundInfo[0]?.metrics.stage?.[0];
    const verify = params.op === "tour" || Number(params.verify);
    for (const v of variants) {
      assert(!v.error, v.error);
      assert(v.rounds.length === variants[0].rounds.length && v.roundInfo.length === v.rounds.length);
      for (const row of v.roundInfo) {
        assert.deepEqual(row.errors, []);
        if (stage) {
          assert(row.metrics.stage?.length, "Missing stroke geometry");
          for (const rect of row.metrics.stage) assert.deepEqual(rect, stage, "Stroke geometry changed");
        }
      }
      for (const hashes of metric(v, "sha256")) {
        if (verify) assert(hashes.length, "Missing artwork hash for a round");
        for (const d of hashes) {
          assert.match(d, /^[a-f0-9]{64}$/);
          digest.add(d);
        }
      }
    }
    if (verify) assert.equal(digest.size, 1, "Artwork must match in every arm and round");
    console.log(file, JSON.stringify(params), ...digest);
    if (dispatchOnly) {
      // Pair each stroke's down and up with its own move samples before computing quantiles.
      // Keep this whole-stroke comparison separate from the individual phase tests.
      assert(params.moves > 0 && params.metric !== "down" && !Number(params.probeRelease) && !Number(params.probeCalls));
      const groups = variants.map((v) => {
        assert(v.url.split("?")[0].endsWith("/ui/hd-stroke.mjs"));
        const downs = metric(v, "down"), ups = metric(v, "up");
        return v.rounds.map((moves, i) => {
          assert(downs[i].length && downs[i].length === ups[i].length && moves.length === params.moves * downs[i].length);
          return downs[i].map((down, j) => {
            const start = j * params.moves;
            return down + ups[i][j] + moves.slice(start, start + Number(params.moves)).reduce((a, b) => a + b, 0);
          });
        });
      });
      for (const [i, group] of groups.entries()) {
        const times = group.flat();
        assert(times.every(Number.isFinite));
        const ratio = i && compare(groups[0], group).medianRatio;
        console.log(variants[i].label, fmt(median(times)), fmt(quantile(times, .95)),
          ratio ? [ratio.estimate, ratio.lo, ratio.hi].map(fmt).join("/") : "baseline");
      }
      continue;
    }
    if (Number(params.probeCalls)) {
      for (const key of ["layerCalls", "mirrorLists"]) {
        const counts = variants.map((v) => metric(v, key).flat());
        assert(counts.every((a) => a.length && a.every(Number.isSafeInteger)));
        console.log(key, ...counts.map((a) => a.join(",")));
      }
      continue; // Wrapping hot methods distorts timings.
    }
    const keys =
      params.op === "tour"
        ? ["first", "backend", "stroke", "overlay", "pan", "zoom"]
        : ["call", "render", "frameTask", "work", "down", "up", "releaseFrame", "lastMoveFrame", "commit", "placeFrame", "gesture", "routing", "maxGapMs", "writes"];
    const results = [];
    for (const k of keys) {
      const groups = variants.map((v) => metric(v, k));
      if (!groups[0].flat().length) continue;
      const times = groups.map((xs) => [median(xs.flat()), quantile(xs.flat(), 0.95)].map(fmt));
      const gap = ["frameTask", "releaseFrame", "lastMoveFrame", "placeFrame", "gesture"].includes(k)
        ? groups.map((xs) => xs.flat())
        : variants.map((v) => metric(v, params.op === "tour" ? k + "Gap" : "interval").flat());
      const misses = gap.map((xs) => [xs.filter((x) => x > 25).length, xs.filter((x) => x > 50).length, xs.length]);
      const pairs = groups.slice(1).map((g) => compare(groups[0], g));
      results.push({ k, times, misses, pairs });
    }
    const ps = holm(results.flatMap((r) => r.pairs.map((p) => p.mannWhitney.p)));
    for (const { k, times, misses, pairs } of results) {
      console.log(
        k,
        times.map((t) => t.join("/")).join(" "),
        ...pairs.map((p) =>
          [p.medianRatio.estimate, p.medianRatio.lo, p.medianRatio.hi, ps.shift()].map(fmt).join("/") +
          " p95=" + [p.p95Ratio.estimate, p.p95Ratio.lo, p.p95Ratio.hi].map(fmt).join("/"),
        ),
        misses[0][2] ? misses.map((m) => m.join("/")).join(" ") : "",
      );
    }
  }
}

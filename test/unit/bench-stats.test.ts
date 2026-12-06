import { describe, expect, it } from "vitest";
import {
  bootstrapCI,
  bootstrapRatioCI,
  compare,
  describe as describeSamples,
  hodgesLehmann,
  holm,
  mannWhitneyU,
  median,
  normalCdf,
  outlierFraction,
  percentile,
  quantile,
  rank,
  rng,
} from "../../bench/browser/stats.mjs";

const noisy = (n: number, center: number, seed: number, spread = 0.1) => {
  const r = rng(seed);
  // Right-skewed timing-like noise: a base plus an occasional long tail.
  return Array.from({ length: n }, () => center * (1 + spread * (r() - 0.5)) + (r() < 0.05 ? center * r() : 0));
};
const rounds = (count: number, perRound: number, center: number, seed: number) =>
  Array.from({ length: count }, (_, i) => noisy(perRound, center, seed * 1000 + i));

describe("quantiles", () => {
  it("interpolates linearly between order statistics (type 7)", () => {
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(median([5, 1, 3])).toBe(3);
    expect(quantile([1, 2, 3, 4], 0.95)).toBeCloseTo(3.85, 12);
    expect(percentile([1, 2, 3, 4], 0)).toBe(1);
    expect(percentile([1, 2, 3, 4], 100)).toBe(4);
    expect(median([7])).toBe(7);
    expect(median([])).toBeNaN();
  });

  it("does not reorder the input", () => {
    const xs = [3, 1, 2];
    median(xs);
    expect(xs).toEqual([3, 1, 2]);
  });
});

describe("bootstrap", () => {
  it("is reproducible for a seed and brackets the estimate", () => {
    const xs = noisy(200, 10, 3);
    const a = bootstrapCI(xs, median, { seed: 9 });
    const b = bootstrapCI(xs, median, { seed: 9 });
    expect(a).toEqual(b);
    expect(a.lo).toBeLessThanOrEqual(a.estimate);
    expect(a.hi).toBeGreaterThanOrEqual(a.estimate);
    expect(a.hi - a.lo).toBeLessThan(1);
  });

  it("collapses to a point for a constant sample", () => {
    const ci = bootstrapCI([5, 5, 5, 5, 5]);
    expect(ci).toEqual({ estimate: 5, lo: 5, hi: 5 });
  });

  it("returns NaN bounds when there is too little data", () => {
    expect(bootstrapCI([1]).lo).toBeNaN();
  });

  it("covers the true median ratio in most repeated experiments", () => {
    let covered = 0;
    const trials = 40;
    for (let t = 0; t < trials; t++) {
      const a = noisy(60, 10, 100 + t, 0.4);
      const b = noisy(60, 20, 500 + t, 0.4);
      const ci = bootstrapRatioCI(a, b, median, { seed: t, resamples: 500 });
      if (ci.lo <= 2 && ci.hi >= 2) covered++;
    }
    expect(covered / trials).toBeGreaterThan(0.85);
  });

  it("resamples whole rounds when clustered", () => {
    const a = rounds(8, 20, 10, 1);
    const b = rounds(8, 20, 5, 2);
    const ci = bootstrapRatioCI(a, b, median, { clustered: true, seed: 4 });
    expect(ci.estimate).toBeCloseTo(0.5, 1);
    expect(ci.lo).toBeLessThan(ci.estimate);
    expect(ci.hi).toBeGreaterThan(ci.estimate);
    expect(ci.hi).toBeLessThan(0.6);
  });
});

describe("Mann-Whitney U", () => {
  it("matches the textbook asymptotic result for separated samples", () => {
    // scipy.stats.mannwhitneyu([1..5], [6..10], method="asymptotic") -> U = 0, p = 0.01219
    const r = mannWhitneyU([1, 2, 3, 4, 5], [6, 7, 8, 9, 10]);
    expect(r.u).toBe(0);
    expect(r.p).toBeCloseTo(0.01219, 4);
    expect(r.probSuperiority).toBe(0);
    expect(r.rankBiserial).toBe(-1);
  });

  it("is symmetric and gives p = 1 for identical samples", () => {
    const a = [1, 2, 3, 4, 5, 6];
    expect(mannWhitneyU(a, a).p).toBe(1);
    const x = mannWhitneyU([1, 5, 9, 12], [2, 3, 4, 20, 21]);
    const y = mannWhitneyU([2, 3, 4, 20, 21], [1, 5, 9, 12]);
    expect(x.p).toBeCloseTo(y.p, 12);
    expect(x.u + y.u).toBe(20);
  });

  it("handles ties with average ranks", () => {
    const r = rank([10, 20, 20, 30]);
    expect(r.ranks).toEqual([1, 2.5, 2.5, 4]);
    expect(r.ties).toEqual([2]);
    // All values tied: no variance, no evidence of a difference.
    expect(mannWhitneyU([1, 1, 1], [1, 1, 1]).p).toBe(1);
  });

  it("detects a shift in large noisy samples but not between two draws of the same distribution", () => {
    expect(mannWhitneyU(noisy(300, 10, 1), noisy(300, 11, 2)).p).toBeLessThan(0.001);
    expect(mannWhitneyU(noisy(300, 10, 3), noisy(300, 10, 4)).p).toBeGreaterThan(0.01);
  });
});

describe("helpers", () => {
  it("computes the normal CDF", () => {
    expect(normalCdf(0)).toBeCloseTo(0.5, 7);
    expect(normalCdf(1.959964)).toBeCloseTo(0.975, 6);
    expect(normalCdf(-1.959964)).toBeCloseTo(0.025, 6);
  });

  it("applies the Holm step-down adjustment", () => {
    const adj = holm([0.01, 0.04, 0.03]);
    expect(adj[0]).toBeCloseTo(0.03, 12);
    expect(adj[1]).toBeCloseTo(0.06, 12);
    expect(adj[2]).toBeCloseTo(0.06, 12);
  });

  it("estimates the Hodges-Lehmann shift", () => {
    expect(hodgesLehmann([1, 2, 3], [11, 12, 13])).toBe(10);
  });

  it("reports Tukey outliers without removing them", () => {
    expect(outlierFraction([1, 1, 1, 1, 1, 1, 1, 100])).toBeCloseTo(1 / 8, 12);
  });

  it("describes a sample with intervals for the median and p95", () => {
    const d = describeSamples(noisy(100, 4, 5));
    expect(d.n).toBe(100);
    expect(d.median.lo).toBeLessThanOrEqual(d.median.estimate);
    expect(d.p95.estimate).toBeGreaterThan(d.median.estimate);
  });
});

describe("compare", () => {
  it("calls a clear speed-up faster and a slowdown slower", () => {
    const base = rounds(10, 30, 10, 1);
    expect(compare(base, rounds(10, 30, 7, 2)).verdict).toBe("faster");
    expect(compare(base, rounds(10, 30, 13, 3)).verdict).toBe("slower");
  });

  it("does not claim a difference between two runs of the same distribution", () => {
    const c = compare(rounds(10, 40, 10, 4), rounds(10, 40, 10, 5));
    expect(["equivalent", "no significant difference"]).toContain(c.verdict);
    expect(c.clustered).toBe(true);
    expect(c.mde).toBeGreaterThan(0);
  });

  it("keeps the verdict honest when the data are too noisy", () => {
    const wide = (seed: number, center: number) => Array.from({ length: 6 }, (_, i) => noisy(5, center, seed * 10 + i, 1.5));
    const c = compare(wide(1, 10), wide(2, 10.5));
    expect(c.verdict).toBe("no significant difference");
    expect(c.mde).toBeGreaterThan(0.05);
  });

  it("falls back to an unclustered interval with few rounds", () => {
    const c = compare(rounds(2, 50, 10, 6), rounds(2, 50, 5, 7));
    expect(c.clustered).toBe(false);
    expect(c.verdict).toBe("faster");
  });

  it("respects an adjusted p-value", () => {
    const c = compare(rounds(10, 30, 10, 8), rounds(10, 30, 9.5, 9), { pAdjusted: 0.5 });
    expect(c.verdict).not.toBe("faster");
  });
});

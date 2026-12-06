// Robust statistics for noisy benchmark samples. Plain ES module with no
// dependencies so it runs in Node (the runner) and in Vitest. See
// docs/research/stack-refactor/04-benchmark-methodology.md for why each
// method is used.

/** Seeded PRNG (mulberry32) so bootstrap results are reproducible. */
export function rng(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const sorted = (xs) => Float64Array.from(xs).sort();

/** Quantile with linear interpolation between order statistics (Hyndman-Fan type 7, as R and NumPy default). */
export function quantileSorted(s, q) {
  const n = s.length;
  if (n === 0) return NaN;
  if (n === 1) return s[0];
  const h = (n - 1) * Math.min(1, Math.max(0, q));
  const lo = Math.floor(h);
  const hi = Math.min(n - 1, lo + 1);
  return s[lo] + (h - lo) * (s[hi] - s[lo]);
}

export const quantile = (xs, q) => quantileSorted(sorted(xs), q);
export const percentile = (xs, p) => quantile(xs, p / 100);
export const median = (xs) => quantile(xs, 0.5);

export function mean(xs) {
  if (xs.length === 0) return NaN;
  let s = 0;
  for (const x of xs) s += x;
  return s / xs.length;
}

/** Sample standard deviation (n - 1). */
export function stddev(xs) {
  if (xs.length < 2) return NaN;
  const m = mean(xs);
  let s = 0;
  for (const x of xs) s += (x - m) ** 2;
  return Math.sqrt(s / (xs.length - 1));
}

/** Median absolute deviation, unscaled. */
export function mad(xs) {
  const m = median(xs);
  return median(xs.map((x) => Math.abs(x - m)));
}

function resample(xs, rand, out) {
  const n = xs.length;
  for (let i = 0; i < n; i++) out[i] = xs[(rand() * n) | 0];
  return out;
}

/**
 * Percentile bootstrap confidence interval of `stat` over one sample.
 * Returns { estimate, lo, hi }.
 */
export function bootstrapCI(xs, stat = median, { resamples = 2000, confidence = 0.95, seed = 1 } = {}) {
  const estimate = stat(xs);
  if (xs.length < 2) return { estimate, lo: NaN, hi: NaN };
  const rand = rng(seed);
  const buf = new Array(xs.length);
  const stats = new Float64Array(resamples);
  for (let b = 0; b < resamples; b++) stats[b] = stat(resample(xs, rand, buf));
  stats.sort();
  const a = (1 - confidence) / 2;
  return { estimate, lo: quantileSorted(stats, a), hi: quantileSorted(stats, 1 - a) };
}

/**
 * Bootstrap CI of stat(b) / stat(a), the ratio of a candidate to a baseline.
 * Without clusters the two samples are resampled independently. With
 * clusters (arrays of per-round samples, aligned by round index for a and
 * b), whole rounds are resampled together, which keeps the pairing that
 * interleaving creates and respects within-round correlation (drift, load).
 */
export function bootstrapRatioCI(a, b, stat = median, { resamples = 2000, confidence = 0.95, seed = 1, clustered = false } = {}) {
  const flat = (rounds) => rounds.flat();
  const estimate = clustered ? stat(flat(b)) / stat(flat(a)) : stat(b) / stat(a);
  const rand = rng(seed);
  const stats = new Float64Array(resamples);
  if (clustered) {
    const r = Math.min(a.length, b.length);
    if (r < 2) return { estimate, lo: NaN, hi: NaN };
    for (let k = 0; k < resamples; k++) {
      const ra = [];
      const rb = [];
      for (let i = 0; i < r; i++) {
        const j = (rand() * r) | 0;
        for (const x of a[j]) ra.push(x);
        for (const x of b[j]) rb.push(x);
      }
      stats[k] = stat(rb) / stat(ra);
    }
  } else {
    if (a.length < 2 || b.length < 2) return { estimate, lo: NaN, hi: NaN };
    const ba = new Array(a.length);
    const bb = new Array(b.length);
    for (let k = 0; k < resamples; k++) stats[k] = stat(resample(b, rand, bb)) / stat(resample(a, rand, ba));
  }
  stats.sort();
  const al = (1 - confidence) / 2;
  return { estimate, lo: quantileSorted(stats, al), hi: quantileSorted(stats, 1 - al) };
}

/** Standard normal CDF (Abramowitz-Stegun 7.1.26 via erf, |error| < 1.5e-7). */
export function normalCdf(z) {
  const t = 1 / (1 + 0.3275911 * (Math.abs(z) / Math.SQRT2));
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(z * z) / 2);
  return z >= 0 ? (1 + y) / 2 : (1 - y) / 2;
}

/** Average ranks (1-based) with ties sharing the mean rank. Returns ranks in input order and the tie groups' sizes. */
export function rank(values) {
  const idx = values.map((v, i) => i).sort((i, j) => values[i] - values[j]);
  const ranks = new Array(values.length);
  const ties = [];
  for (let i = 0; i < idx.length; ) {
    let j = i;
    while (j + 1 < idx.length && values[idx[j + 1]] === values[idx[i]]) j++;
    const r = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) ranks[idx[k]] = r;
    if (j > i) ties.push(j - i + 1);
    i = j + 1;
  }
  return { ranks, ties };
}

/**
 * Two-sided Mann-Whitney U test (normal approximation with tie and
 * continuity correction; adequate for n >= 8 per group, which every
 * benchmark here exceeds). Returns U for sample a, z, p, and effect sizes:
 * probability of superiority P(a > b) + 0.5 P(a = b), and rank-biserial
 * r = 2 * P - 1 (positive when a tends to be larger).
 */
export function mannWhitneyU(a, b) {
  const n1 = a.length;
  const n2 = b.length;
  if (n1 === 0 || n2 === 0) return { u: NaN, z: NaN, p: NaN, probSuperiority: NaN, rankBiserial: NaN };
  const { ranks, ties } = rank([...a, ...b]);
  let r1 = 0;
  for (let i = 0; i < n1; i++) r1 += ranks[i];
  const u = r1 - (n1 * (n1 + 1)) / 2;
  const mu = (n1 * n2) / 2;
  const n = n1 + n2;
  const tieTerm = ties.reduce((s, t) => s + (t ** 3 - t), 0);
  const variance = ((n1 * n2) / 12) * (n + 1 - tieTerm / (n * (n - 1)));
  let z = 0;
  let p = 1;
  if (variance > 0) {
    const diff = u - mu;
    z = (Math.sign(diff) * Math.max(0, Math.abs(diff) - 0.5)) / Math.sqrt(variance);
    p = z === 0 ? 1 : Math.min(1, 2 * (1 - normalCdf(Math.abs(z))));
  }
  const probSuperiority = u / (n1 * n2);
  return { u, z, p, probSuperiority, rankBiserial: 2 * probSuperiority - 1 };
}

/** Holm-Bonferroni step-down adjustment. Returns adjusted p-values in input order. */
export function holm(ps) {
  const order = ps.map((p, i) => i).sort((i, j) => ps[i] - ps[j]);
  const adj = new Array(ps.length);
  let running = 0;
  order.forEach((i, k) => {
    running = Math.max(running, Math.min(1, (ps.length - k) * ps[i]));
    adj[i] = running;
  });
  return adj;
}

/** Hodges-Lehmann shift estimate: median of all pairwise differences b - a (subsampled above maxPairs). */
export function hodgesLehmann(a, b, { maxPairs = 250_000, seed = 1 } = {}) {
  const diffs = [];
  if (a.length * b.length <= maxPairs) {
    for (const x of a) for (const y of b) diffs.push(y - x);
  } else {
    const rand = rng(seed);
    for (let k = 0; k < maxPairs; k++) diffs.push(b[(rand() * b.length) | 0] - a[(rand() * a.length) | 0]);
  }
  return median(diffs);
}

/** Fraction of samples flagged as outliers by Tukey's fences (1.5 IQR); reported, never removed. */
export function outlierFraction(xs) {
  if (xs.length < 4) return 0;
  const s = sorted(xs);
  const q1 = quantileSorted(s, 0.25);
  const q3 = quantileSorted(s, 0.75);
  const f = 1.5 * (q3 - q1);
  let n = 0;
  for (const x of s) if (x < q1 - f || x > q3 + f) n++;
  return n / s.length;
}

/** Summary of one variant's samples. */
export function describe(xs, { seed = 1, resamples = 2000 } = {}) {
  const p95 = (v) => quantile(v, 0.95);
  return {
    n: xs.length,
    mean: mean(xs),
    stddev: stddev(xs),
    min: xs.length ? Math.min(...xs) : NaN,
    max: xs.length ? Math.max(...xs) : NaN,
    median: bootstrapCI(xs, median, { seed, resamples }),
    p95: bootstrapCI(xs, p95, { seed: seed + 1, resamples }),
    mad: mad(xs),
    outlierFraction: outlierFraction(xs),
  };
}

// z(0.975) + z(0.8): multiplier from a CI half-width (z = 1.96) to the
// smallest effect detectable with 80% power at a two-sided 5% level.
const MDE_FACTOR = (1.959964 + 0.841621) / 1.959964;

/**
 * Compare a candidate (b) to a baseline (a). Both arguments are arrays of
 * rounds (each an array of samples, same round order). The verdict uses
 * the clustered bootstrap CI of the median ratio when there are at least
 * `minRounds` rounds, else the unclustered one, and also requires the
 * Mann-Whitney p-value (on per-round medians when clustered; after any external multiple-comparison adjustment
 * passed as `pAdjusted`) to be below alpha. A result inside the
 * equivalence band (default +/-3%) is reported as equivalent; anything else
 * is "no significant difference", together with the minimum detectable
 * effect so nobody reads it as "the same".
 */
export function compare(aRounds, bRounds, { alpha = 0.05, equivalence = 0.03, minRounds = 5, seed = 1, resamples = 2000, pAdjusted } = {}) {
  const a = aRounds.flat();
  const b = bRounds.flat();
  const clustered = Math.min(aRounds.length, bRounds.length) >= minRounds;
  const confidence = 1 - alpha;
  const ratio = bootstrapRatioCI(clustered ? aRounds : a, clustered ? bRounds : b, median, { resamples, confidence, seed, clustered });
  const p95Ratio = bootstrapRatioCI(clustered ? aRounds : a, clustered ? bRounds : b, (v) => quantile(v, 0.95), { resamples, confidence, seed: seed + 7, clustered });
  // With enough rounds, test per-round medians: trials within a round share
  // machine state, so pooled trials are not independent and a pooled test
  // reports differences between identical variants (seen in A/A runs).
  const mw = clustered ? mannWhitneyU(bRounds.map(median), aRounds.map(median)) : mannWhitneyU(b, a);
  const p = pAdjusted ?? mw.p;
  // Paired view: per-round median ratios. Interleaving makes each round a pair.
  const roundRatios = [];
  for (let i = 0; i < Math.min(aRounds.length, bRounds.length); i++) {
    if (aRounds[i].length && bRounds[i].length) roundRatios.push(median(bRounds[i]) / median(aRounds[i]));
  }
  const wins = roundRatios.filter((r) => r < 1).length;
  // Half-width in log space so faster and slower are symmetric.
  const halfWidth = (Math.log(ratio.hi) - Math.log(ratio.lo)) / 2;
  const mde = Number.isFinite(halfWidth) ? Math.expm1(halfWidth * MDE_FACTOR) : NaN;
  let verdict;
  if (!Number.isFinite(ratio.lo)) verdict = "insufficient data";
  else if (p < alpha && ratio.hi < 1) verdict = "faster";
  else if (p < alpha && ratio.lo > 1) verdict = "slower";
  else if (ratio.lo >= 1 - equivalence && ratio.hi <= 1 + equivalence) verdict = "equivalent";
  else verdict = "no significant difference";
  return {
    clustered,
    rounds: Math.min(aRounds.length, bRounds.length),
    medianRatio: ratio,
    p95Ratio,
    mannWhitney: { ...mw, pAdjusted: p },
    hodgesLehmannShift: hodgesLehmann(a, b, { seed }),
    roundRatios,
    roundsCandidateFaster: wins,
    mde,
    verdict,
  };
}

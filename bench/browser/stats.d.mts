export interface Interval {
  estimate: number;
  lo: number;
  hi: number;
}
export interface MannWhitney {
  u: number;
  z: number;
  p: number;
  probSuperiority: number;
  rankBiserial: number;
}
export interface Description {
  n: number;
  mean: number;
  stddev: number;
  min: number;
  max: number;
  median: Interval;
  p95: Interval;
  mad: number;
  outlierFraction: number;
}
export type Verdict = "faster" | "slower" | "equivalent" | "no significant difference" | "insufficient data";
export interface Comparison {
  clustered: boolean;
  rounds: number;
  medianRatio: Interval;
  p95Ratio: Interval;
  mannWhitney: MannWhitney & { pAdjusted: number };
  hodgesLehmannShift: number;
  roundRatios: number[];
  roundsCandidateFaster: number;
  mde: number;
  verdict: Verdict;
}
type Stat = (xs: ArrayLike<number> & number[]) => number;
interface BootOptions {
  resamples?: number;
  confidence?: number;
  seed?: number;
}
export function rng(seed?: number): () => number;
export function quantileSorted(s: ArrayLike<number>, q: number): number;
export function quantile(xs: ArrayLike<number>, q: number): number;
export function percentile(xs: ArrayLike<number>, p: number): number;
export function median(xs: ArrayLike<number>): number;
export function mean(xs: ArrayLike<number>): number;
export function stddev(xs: ArrayLike<number>): number;
export function mad(xs: number[]): number;
export function bootstrapCI(xs: number[], stat?: Stat, options?: BootOptions): Interval;
export function bootstrapRatioCI(a: number[] | number[][], b: number[] | number[][], stat?: Stat, options?: BootOptions & { clustered?: boolean }): Interval;
export function normalCdf(z: number): number;
export function rank(values: number[]): { ranks: number[]; ties: number[] };
export function mannWhitneyU(a: number[], b: number[]): MannWhitney;
export function holm(ps: number[]): number[];
export function hodgesLehmann(a: number[], b: number[], options?: { maxPairs?: number; seed?: number }): number;
export function outlierFraction(xs: number[]): number;
export function describe(xs: number[], options?: { seed?: number; resamples?: number }): Description;
export function compare(
  aRounds: number[][],
  bRounds: number[][],
  options?: { alpha?: number; equivalence?: number; minRounds?: number; seed?: number; resamples?: number; pAdjusted?: number },
): Comparison;

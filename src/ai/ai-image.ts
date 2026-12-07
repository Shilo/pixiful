/**
 * Image sizing shared by the general-image adapters (OpenAI, Gemini) and the
 * AI SDK bridge: the nearest common aspect ratio and the ≤ 1024 px source fit.
 * Not an entry: tests import these helpers directly.
 */
import type { AiActionInfo, AiMask, AiRaster } from "./types.js";

export type Size = { width: number; height: number };

/** How many runs `a` takes on `frames` frames of `size`: 1 unless it declares `framesPerRun` and has more. */
export function runParts(a: Pick<AiActionInfo, "framesPerRun" | "reference"> | null | undefined, size: Size, frames: number): number {
  const tiers = a?.framesPerRun;
  if (!Array.isArray(tiers) || !tiers.length) return 1;
  const side = Math.max(size.width, size.height);
  const per = (tiers.find((t) => side <= t.side) ?? tiers[tiers.length - 1]!).frames;
  const n = frames - (a!.reference === "current" ? 1 : 0);
  return per >= 1 && n > per ? Math.ceil(n / per) : 1;
}

/** `list` in `parts` runs, in order, as even as possible. */
export function splitEven<T>(list: readonly T[], parts: number): T[][] {
  const out: T[][] = [];
  for (let i = 0, at = 0; i < parts; i++) {
    const n = Math.ceil((list.length - at) / (parts - i));
    out.push(list.slice(at, at + n));
    at += n;
  }
  return out;
}

/** Aspect ratios general image models commonly accept. */
export const RATIOS = ["1:1", "2:3", "3:2", "3:4", "4:3", "4:5", "5:4", "9:16", "16:9", "21:9"] as const;

/** The ratio in `ratios` closest to width:height (by log distance). */
export function chooseRatio(width: number, height: number, ratios: readonly string[] = RATIOS): string {
  const want = Math.log(width / height);
  let best = "1:1";
  let gap = Infinity;
  for (const r of ratios) {
    const [a, b] = r.split(":").map(Number) as [number, number];
    const d = Math.abs(Math.log(a / b) - want);
    if (d < gap) [best, gap] = [r, d];
  }
  return best;
}

/**
 * A source for a general image model: longest side ≤ `max`. Larger sources are box-downscaled by
 * the integer factor `k` (each box becomes its most common color, so pixel art keeps hard edges);
 * smaller ones keep their pixels (`k` 1) and get an integer nearest-neighbor `scale` that stays ≤ `max`.
 */
export function fitSource(r: AiRaster, max = 1024): { raster: AiRaster; scale: number; k: number } {
  const side = Math.max(r.width, r.height);
  if (side <= max) return { raster: r, scale: Math.max(1, Math.floor(max / side)), k: 1 };
  const k = Math.ceil(side / max);
  // A view at an offset that isn't a multiple of 4 can't be read as 32-bit pixels: copy it first.
  const bytes = r.data.byteOffset % 4 ? r.data.slice() : r.data;
  const px = new Uint32Array(bytes.buffer, bytes.byteOffset, r.width * r.height);
  const counts = new Map<number, number>();
  const out = boxes(r.width, r.height, k, (x0, y0, x1, y1) => {
    counts.clear();
    let best = 0;
    let most = 0;
    for (let y = y0; y < y1; y++) {
      for (let i = y * r.width + x0, end = y * r.width + x1; i < end; i++) {
        const n = (counts.get(px[i]!) ?? 0) + 1;
        counts.set(px[i]!, n);
        if (n > most) [best, most] = [px[i]!, n];
      }
    }
    return best;
  }, Uint32Array);
  return { raster: { width: out.width, height: out.height, data: new Uint8ClampedArray(out.data.buffer) }, scale: 1, k };
}

/** A mask shrunk by the same factor as its source: a box may change if any pixel in it may. */
export function fitMask(m: AiMask, k: number): AiMask {
  if (k <= 1) return m;
  return boxes(m.width, m.height, k, (x0, y0, x1, y1) => {
    for (let y = y0; y < y1; y++) for (let i = y * m.width + x0, end = y * m.width + x1; i < end; i++) if (m.data[i]) return 1;
    return 0;
  }, Uint8Array);
}

function boxes<A extends Uint32Array | Uint8Array>(
  width: number, height: number, k: number,
  pick: (x0: number, y0: number, x1: number, y1: number) => number,
  Out: new (n: number) => A,
): { width: number; height: number; data: A } {
  const w = Math.ceil(width / k);
  const h = Math.ceil(height / k);
  const data = new Out(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data[y * w + x] = pick(x * k, y * k, Math.min(width, x * k + k), Math.min(height, y * k + k));
  return { width: w, height: h, data };
}

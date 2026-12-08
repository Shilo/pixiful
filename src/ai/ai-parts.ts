/**
 * How an action that takes a limited number of frames per run is split into
 * runs. Shared by the runtime, the surface's price and the PixelLab adapter;
 * kept apart from ai-image so the surface doesn't load the image sizing helpers.
 */
import type { AiActionInfo } from "./types.js";

type Size = { readonly width: number; readonly height: number };

/**
 * How many runs `a` takes on `frames` frames of `size`: 1 unless it declares `framesPerRun` and has more, or
 * makes each new frame in its own run (`perFrame`: its `frames` option, from `values` or its default).
 */
export function runParts(a: Pick<AiActionInfo, "framesPerRun" | "reference" | "perFrame" | "options"> | null | undefined, size: Size, frames: number,
  values?: Readonly<Record<string, unknown>>): number {
  if (a?.perFrame) {
    const o = a.options?.find((x) => x.id === "frames");
    return Math.max(1, Math.min(16, Math.round(Number(values?.frames ?? o?.default) || 1)));
  }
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

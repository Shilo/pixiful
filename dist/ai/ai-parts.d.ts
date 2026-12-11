/**
 * How an action that takes a limited number of frames per run is split into
 * runs. Shared by the runtime, the surface's price and the PixelLab adapter;
 * kept apart from ai-image so the surface doesn't load the image sizing helpers.
 */
import type { AiActionInfo } from "./types.js";
type Size = {
    readonly width: number;
    readonly height: number;
};
/**
 * How many runs `a` takes on `frames` frames of `size`: 1 unless it declares `framesPerRun` and has more, or
 * makes each new frame in its own run (`perFrame`: its `frames` option, from `values` or its default).
 */
export declare function runParts(a: Pick<AiActionInfo, "framesPerRun" | "reference" | "perFrame" | "options"> | null | undefined, size: Size, frames: number, values?: Readonly<Record<string, unknown>>): number;
/** `list` in `parts` runs, in order, as even as possible. */
export declare function splitEven<T>(list: readonly T[], parts: number): T[][];
export {};

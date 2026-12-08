/**
 * Code the OpenAI and Gemini adapters share, beyond the transport in
 * ai-http.ts (image sizing lives in ai-image.ts, which the AI SDK bridge uses
 * too). Not an entry: tests import these helpers directly, and no public
 * subpath exports them.
 */
import type { AiActionInfo, AiCost, AiErrorCode, AiModelInfo, AiRequest } from "./types.js";
/** A token count as an AiCost, with who bills it. */
export declare const tokenCost: (total: unknown, note: string) => AiCost;
/** A model list read; a failure other than one of the `fatal` codes falls back (the list is a nicety). */
export declare function listOr(read: () => Promise<readonly AiModelInfo[]>, fallback: () => readonly AiModelInfo[], fatal?: readonly AiErrorCode[]): Promise<readonly AiModelInfo[]>;
/**
 * The pixel-art wording general image models get after the user's prompt
 * (spec §4.2). Adapters return it as `sentPrompt`, so provenance shows it.
 */
export declare function pixelPrompt(r: AiRequest, plainBackground: boolean): string;
/**
 * Fill in between for general image models: one image call per new frame, each sent the start frame, the end
 * (the next frame, or an attached picture) and the frame made before it. Same id as PixelLab's.
 */
export declare const FILL_BETWEEN: AiActionInfo;
/** How many in-betweens `r` asks for: 2–6, default 3. */
export declare const inBetweens: (r: AiRequest) => number;
/** The words for in-between `k` of `n` (1-based); `prev`: the frame before it is sent as the third picture. */
export declare function betweenPrompt(r: AiRequest, k: number, n: number, prev: boolean, max: number): string;

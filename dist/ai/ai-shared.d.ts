/**
 * Code the OpenAI and Gemini adapters share, beyond the transport in
 * ai-http.ts (image sizing lives in ai-image.ts, which the AI SDK bridge uses
 * too). Not an entry: tests import these helpers directly, and no public
 * subpath exports them.
 */
import type { AiActionInfo, AiCost, AiErrorCode, AiModelInfo, AiRaster, AiRequest } from "./types.js";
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
/**
 * The words for in-between `k` of `n` (1-based); `prev`: the frame before it is sent as the third picture.
 * `plainBackground` false: the model makes real transparency, so no backdrop is asked for (as `pixelPrompt`).
 */
export declare function betweenPrompt(r: AiRequest, k: number, n: number, prev: boolean, max: number, plainBackground?: boolean): string;
/** Enhance prompt on OpenAI and Gemini: one short call to a small text model on the same key. */
export declare const ENHANCE: NonNullable<AiModelInfo["enhance"]>;
/**
 * The system instruction for a small text model rewriting the person's words for a pixel-art run: their intent
 * and subject kept, an edit describing only the change, motion for frames, plain text within the limit.
 */
export declare function enhanceInstruction(r: AiRequest, max: number): string;
/** The pictures a rewrite is told about: the art an edit or action changes, else the first frame and the end of Fill in between. */
export declare function enhancePictures(r: AiRequest): AiRaster[];
/** Tokens for the rewrite's longest answer (a few characters a token, with room for a model that thinks a little). */
export declare const enhanceTokens: (max: number) => number;
/**
 * The whole part of a reply cut off by its length limit: up to its last complete sentence, else its last clause
 * break; "" when nothing whole remains.
 */
export declare function wholeWords(t: string): string;

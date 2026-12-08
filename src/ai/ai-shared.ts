/**
 * Code the OpenAI and Gemini adapters share, beyond the transport in
 * ai-http.ts (image sizing lives in ai-image.ts, which the AI SDK bridge uses
 * too). Not an entry: tests import these helpers directly, and no public
 * subpath exports them.
 */
import type { AiActionInfo, AiCost, AiErrorCode, AiModelInfo, AiRequest } from "./types.js";
import { withCaptions } from "./ai-captions.js";

/** A token count as an AiCost, with who bills it. */
export const tokenCost = (total: unknown, note: string): AiCost =>
  typeof total === "number" ? { units: { amount: total, unit: "tokens" }, note } : { note };

/** A model list read; a failure other than one of the `fatal` codes falls back (the list is a nicety). */
export async function listOr(
  read: () => Promise<readonly AiModelInfo[]>,
  fallback: () => readonly AiModelInfo[],
  fatal: readonly AiErrorCode[] = ["auth", "forbidden", "cancelled"],
): Promise<readonly AiModelInfo[]> {
  try {
    return await read();
  } catch (e) {
    if (fatal.includes((e as { code?: AiErrorCode })?.code!)) throw e;
    return fallback();
  }
}

/**
 * The pixel-art wording general image models get after the user's prompt
 * (spec §4.2). Adapters return it as `sentPrompt`, so provenance shows it.
 */
export function pixelPrompt(r: AiRequest, plainBackground: boolean): string {
  const colors = r.palette?.colors ?? [];
  let s = `${r.prompt}\n\nPixel art, ${r.size.width}×${r.size.height} pixels, hard edges, no anti-aliasing, flat colors`;
  if (colors.length && colors.length <= 32) s += `, only these colors: ${colors.join(", ")}`;
  if (plainBackground && r.background === "transparent") s += ", plain single-color background";
  return `${s}.`;
}

/**
 * Fill in between for general image models: one image call per new frame, each sent the start frame, the end
 * (the next frame, or an attached picture) and the frame made before it. Same id as PixelLab's.
 */
export const FILL_BETWEEN: AiActionInfo = {
  id: "fill-between",
  label: "Fill in between",
  description: "Draws new frames between this frame and the next, or a picture you attach, one at a time.",
  group: "Frames",
  input: "frames",
  insert: "between",
  prompt: "optional",
  promptHint: "What happens between them (optional)",
  output: "frames",
  options: [{ id: "frames", label: "Frames", type: "number", min: 2, max: 6, step: 1, default: 3 }],
  pictures: { max: 1, use: "the end frame", as: "End" },
  perFrame: true,
};

/** How many in-betweens `r` asks for: 2–6, default 3. */
export const inBetweens = (r: AiRequest) => Math.min(6, Math.max(2, Math.round(Number(r.options?.frames) || 3)));

/** The words for in-between `k` of `n` (1-based); `prev`: the frame before it is sent as the third picture. */
export function betweenPrompt(r: AiRequest, k: number, n: number, prev: boolean, max: number): string {
  const line = `Frame ${k} of ${n} of a smooth animation from the first picture to the second; same character, palette, pixel style, size.${prev ? " The third picture is the frame before this one." : ""}`;
  return withCaptions(pixelPrompt({ ...r, prompt: r.prompt ? `${line}\n${r.prompt}` : line }, true), r.attachments?.slice(0, 1), max);
}

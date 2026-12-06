/**
 * Code the OpenAI and Gemini adapters share, beyond the transport in
 * ai-http.ts (image sizing lives in ai-image.ts, which the AI SDK bridge uses
 * too). Not an entry: tests import these helpers directly, and no public
 * subpath exports them.
 */
import type { AiCost, AiErrorCode, AiModelInfo, AiRequest } from "./types.js";


/** The page's fetch, called through globalThis so it stays bound. */
export const pageFetch = (f?: typeof fetch): typeof fetch => f ?? ((i, init) => globalThis.fetch(i, init));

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

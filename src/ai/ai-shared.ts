/**
 * Code the OpenAI and Gemini adapters share, beyond the transport in
 * ai-http.ts (image sizing lives in ai-image.ts, which the AI SDK bridge uses
 * too). Not an entry: tests import these helpers directly, and no public
 * subpath exports them.
 */
import type { AiActionInfo, AiCost, AiErrorCode, AiModelInfo, AiRaster, AiRequest } from "./types.js";
import { CLAUSE, lastBreak, SENTENCE, withCaptions } from "./ai-captions.js";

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
  keys: { label: "aiCore.fillBetween.label", description: "aiCore.fillBetween.description", promptHint: "aiCore.fillBetween.promptHint" },
  description: "Draws new frames between this frame and the next, or a picture you attach, one at a time.",
  group: "Frames",
  input: "frames",
  insert: "between",
  prompt: "optional",
  promptHint: "What happens between them (optional)",
  output: "frames",
  options: [{ id: "frames", label: "Frames", type: "number", min: 2, max: 6, step: 1, default: 3, keys: { label: "aiCore.fillBetween.frames" } }],
  pictures: { max: 1, use: "the end frame", as: "End", keys: { use: "aiCore.fillBetween.picturesUse", as: "aiCore.fillBetween.picturesAs" } },
  perFrame: true,
};

/** How many in-betweens `r` asks for: 2–6, default 3. */
export const inBetweens = (r: AiRequest) => Math.min(6, Math.max(2, Math.round(Number(r.options?.frames) || 3)));

/**
 * The words for in-between `k` of `n` (1-based); `prev`: the frame before it is sent as the third picture.
 * `plainBackground` false: the model makes real transparency, so no backdrop is asked for (as `pixelPrompt`).
 */
export function betweenPrompt(r: AiRequest, k: number, n: number, prev: boolean, max: number, plainBackground = true): string {
  const line = `Frame ${k} of ${n} of a smooth animation from the first picture to the second; same character, palette, pixel style, size. Draw the subject only once, partway between where it is in the first and second pictures, not at both places.${prev ? " The third picture is the frame before this one." : ""}`;
  return withCaptions(pixelPrompt({ ...r, prompt: r.prompt ? `${line}\n${r.prompt}` : line }, plainBackground), r.attachments?.slice(0, 1), max);
}

// ───────── Enhance prompt (general text models) ─────────

/** Enhance prompt on OpenAI and Gemini: one short call to a small text model on the same key. */
export const ENHANCE: NonNullable<AiModelInfo["enhance"]> = { costHint: "under 0.1¢", keys: { costHint: "aiCore.enhance.costHint" } };

/** The longest rewrite asked for: concise detail suits small sprites, and the field takes at most `max`. */
const enhanceLimit = (max: number) => Math.max(40, Math.min(max, 400));

/**
 * The system instruction for a small text model rewriting the person's words for a pixel-art run: their intent
 * and subject kept, an edit describing only the change, motion for frames, plain text within the limit.
 */
export function enhanceInstruction(r: AiRequest, max: number): string {
  const { width: w, height: h } = r.size;
  const task = r.action === "fill-between"
    ? "The words describe the motion between two animation frames (the pictures show the first and the last): describe how the subject moves between them, in order, not how it looks."
    : r.action
      ? "The words go with an action that changes existing art (shown in the picture): describe only what the action should do."
      : r.source
        ? `The words describe a change to existing ${w}×${h} pixel art${r.mask ? " inside a selected area" : ""} (shown in the picture): describe only the change to make, not the whole picture, and don't restate what is already there.`
        : `The words describe a new ${w}×${h} pixel-art sprite${r.background === "transparent" ? " on a transparent background: describe the subject alone, with no background or scene" : ""}.`;
  const notes = (r.attachments ?? []).map((a) => (typeof a.note === "string" ? a.note.trim() : "")).filter(Boolean);
  return [
    "You rewrite prompts for a pixel-art image generator.",
    "Rewrite the person's words into one clearer, more detailed prompt. Keep their intent, their subject and every detail they gave; add only concrete visual details that fit (pose, shapes, materials, colors, lighting), never a new subject.",
    task,
    notes.length ? `Their notes on attached pictures, which the generator gets separately (don't repeat them): ${notes.join("; ")}.` : "",
    `Keep it brief: at most ${enhanceLimit(max)} characters, fewer when the words need less. Answer with the prompt only, as plain text on one line: no Markdown, no quotes, no lists, no preamble.`,
  ].filter(Boolean).join("\n");
}

/** The pictures a rewrite is told about: the art an edit or action changes, else the first frame and the end of Fill in between. */
export function enhancePictures(r: AiRequest): AiRaster[] {
  if (r.action === "fill-between") {
    const [start, next] = r.frames ?? [];
    const end = r.attachments?.[0]?.image ?? next;
    return [start, end].filter((x): x is AiRaster => !!x);
  }
  return r.source ? [r.source] : [];
}

/** Tokens for the rewrite's longest answer (a few characters a token, with room for a model that thinks a little). */
export const enhanceTokens = (max: number) => Math.ceil(enhanceLimit(max) / 2) + 256;

/**
 * The whole part of a reply cut off by its length limit: up to its last complete sentence, else its last clause
 * break; "" when nothing whole remains.
 */
export function wholeWords(t: string): string {
  const s = t.trim();
  if (/[.!?。！？]["'”’)]?$/.test(s)) return s;
  const at = lastBreak(s + " ", SENTENCE, true, 1, s.length);
  if (at > 0) return s.slice(0, at).trim();
  const c = lastBreak(s, CLAUSE, false, 1, s.length);
  return c > 0 ? s.slice(0, c).trim() : "";
}

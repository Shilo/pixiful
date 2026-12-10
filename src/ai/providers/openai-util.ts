/**
 * OpenAI adapter helpers, kept out of the adapter's entry so the
 * `pixiful/ai/openai` subpath exports only the provider. Tests import them directly.
 */
import type { Size } from "../ai-image.js";

const FIXED: readonly Size[] = [
  { width: 1024, height: 1024 },
  { width: 1536, height: 1024 },
  { width: 1024, height: 1536 },
];

/** OpenAI's smallest flexible size in pixels (816×816 square). */
const MIN_PIXELS = 655_360;

/**
 * The supported size closest in aspect ratio to the target. Flexible: sides multiples of 16, and OpenAI's fewest
 * pixels, or the target's own count up to 1024² when it has more. Output tokens follow the pixel count, and core
 * resamples to the canvas anyway: live on 9 December 2026, GPT Image 2.6 Flare at low quality took 719 output
 * tokens at 816×816 against 824 at 1024×1024 (13% less), and the sprite looked the same at 32–64 px.
 */
export function chooseSize(target: Size, flexible = false): Size {
  const want = Math.min(3, Math.max(1 / 3, target.width / target.height));
  if (flexible) {
    const area = Math.min(1024 * 1024, Math.max(MIN_PIXELS, target.width * target.height));
    // Rounded up, so the count never falls under the minimum.
    const up16 = (n: number) => Math.ceil(n / 16) * 16;
    return { width: up16(Math.sqrt(area * want)), height: up16(Math.sqrt(area / want)) };
  }
  let best = FIXED[0]!;
  for (const s of FIXED) if (Math.abs(Math.log(s.width / s.height / want)) < Math.abs(Math.log(best.width / best.height / want))) best = s;
  return best;
}

/**
 * Enhance prompt's text models, the next tried when a key can't use one (404). Checked 7–8 December 2026 against
 * developers.openai.com/api/docs/models/gpt-6-luna and /gpt-5.6-luna: both current, text and image in, Responses
 * API, reasoning effort "none" (default medium). GPT-6 Luna: $0.10 / $0.50 per million tokens; GPT-5.6 Luna:
 * $0.20 / $1.20. A typical call (300 tokens in, 100 out) is about $0.00008 on GPT-6 Luna.
 */
export const ENHANCE_MODELS = ["gpt-6-luna", "gpt-5.6-luna"] as const;

export interface ResponsesReply {
  status?: string;
  output_text?: unknown;
  output?: { type?: string; content?: { type?: string; text?: unknown; refusal?: unknown }[] }[];
  usage?: { total_tokens?: number };
}

/** The model's refusal, when it declined (a "refusal" content item), else "". */
export function responseRefusal(body: ResponsesReply): string {
  const r = (body.output ?? []).flatMap((o) => o?.content ?? []).find((c) => c?.type === "refusal");
  return r ? (typeof r.refusal === "string" && r.refusal.trim()) || "refused" : "";
}

/** The answer's text: every output_text part of its messages, in order. */
export function responseText(body: ResponsesReply): string {
  if (typeof body.output_text === "string") return body.output_text.trim();
  return (body.output ?? []).filter((o) => o?.type === "message").flatMap((o) => o.content ?? [])
    .filter((c) => c?.type === "output_text" && typeof c.text === "string").map((c) => c.text as string).join("").trim();
}


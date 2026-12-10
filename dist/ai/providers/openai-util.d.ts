/**
 * OpenAI adapter helpers, kept out of the adapter's entry so the
 * `pixiful/ai/openai` subpath exports only the provider. Tests import them directly.
 */
import type { Size } from "../ai-image.js";
/**
 * The supported size closest in aspect ratio to the target. Flexible: sides multiples of 16, and OpenAI's fewest
 * pixels, or the target's own count up to 1024² when it has more. Output tokens follow the pixel count, and core
 * resamples to the canvas anyway: live on 9 December 2026, GPT Image 2.6 Flare at low quality took 719 output
 * tokens at 816×816 against 824 at 1024×1024 (13% less), and the sprite looked the same at 32–64 px.
 */
export declare function chooseSize(target: Size, flexible?: boolean): Size;
/**
 * Enhance prompt's text models, the next tried when a key can't use one (404). Checked 7–8 December 2026 against
 * developers.openai.com/api/docs/models/gpt-6-luna and /gpt-5.6-luna: both current, text and image in, Responses
 * API, reasoning effort "none" (default medium). GPT-6 Luna: $0.10 / $0.50 per million tokens; GPT-5.6 Luna:
 * $0.20 / $1.20. A typical call (300 tokens in, 100 out) is about $0.00008 on GPT-6 Luna.
 */
export declare const ENHANCE_MODELS: readonly ["gpt-6-luna", "gpt-5.6-luna"];
export interface ResponsesReply {
    status?: string;
    output_text?: unknown;
    output?: {
        type?: string;
        content?: {
            type?: string;
            text?: unknown;
            refusal?: unknown;
        }[];
    }[];
    usage?: {
        total_tokens?: number;
    };
}
/** The model's refusal, when it declined (a "refusal" content item), else "". */
export declare function responseRefusal(body: ResponsesReply): string;
/** The answer's text: every output_text part of its messages, in order. */
export declare function responseText(body: ResponsesReply): string;

/**
 * OpenAI adapter helpers, kept out of the adapter's entry so the
 * `pixiful/ai/openai` subpath exports only the provider. Tests import them directly.
 */
import type { Size } from "../ai-image.js";
/** The supported size closest in aspect ratio to the target (flexible: about 1024² pixels, sides multiples of 16). */
export declare function chooseSize(target: Size, flexible?: boolean): Size;

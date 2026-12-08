import type { OpenAiOptions } from "./providers/openai.js";
import type { AiProviderDefinition } from "./types.js";
export { AiError, isAiError } from "./ai-error.js";
export type * from "./types.js";
export declare function pixelLab(opts?: {
    baseURL?: string;
}): AiProviderDefinition;
/**
 * OpenAI, or a service that implements the OpenAI Images API through `baseURL` (https, or http on
 * localhost): then every model its GET /models lists is offered (or the `models` given), never
 * OpenAI's own list. `auth: "none"` (with `baseURL`) is for a local server that takes no key.
 */
export declare function openAi(opts?: {
    baseURL?: string;
    id?: string;
    label?: string;
    models?: OpenAiOptions["models"];
    auth?: "key" | "none";
}): AiProviderDefinition;
export declare function gemini(opts?: {
    baseURL?: string;
}): AiProviderDefinition;

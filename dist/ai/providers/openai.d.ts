import type { AiModelInfo, AiProvider } from "../types.js";
export interface OpenAiOptions {
    /** A service that implements the OpenAI Images API (https, or http on localhost only). Every model it lists is offered. */
    readonly baseURL?: string;
    /** Shown in messages and cost notes. Default "OpenAI", or the host of `baseURL`. */
    readonly label?: string;
    /** The models to offer instead of reading GET /models: ids, or ids with overrides. */
    readonly models?: readonly (string | (Partial<AiModelInfo> & {
        readonly id: string;
    }))[];
}
/** `key` null: a service that takes no key (a local server); no Authorization header is sent. */
export declare function createOpenAiProvider(key: string | null, opts?: OpenAiOptions): AiProvider;

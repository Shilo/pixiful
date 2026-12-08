/**
 * The AiError class, its duck-typed guard and key redaction: the small part of
 * the AI runtime that the `pixiful/ai` entry needs. ai-http.ts re-exports it.
 */
import type { AiCost, AiErrorCode, AiFailure } from "./types.js";
export declare class AiError extends Error implements AiFailure {
    readonly name = "AiError";
    readonly code: AiErrorCode;
    readonly status?: number;
    readonly retryAfterMs?: number;
    readonly detail?: string;
    readonly cost?: AiCost;
    constructor(code: AiErrorCode, message: string, init?: {
        status?: number;
        retryAfterMs?: number;
        detail?: string;
        cost?: AiCost;
    });
}
/** Duck-typed on name + code, so third-party providers need no import. */
export declare function isAiError(e: unknown): e is AiFailure;
/** Removes the literal key and common secret shapes from text that may be shown or reported. */
export declare function redact(text: string, key?: string | null): string;
/**
 * A provider's base URL, normalized, without trailing slashes. Throws unless it is https, or http
 * on this device (localhost, 127.0.0.1, [::1]): the key would otherwise travel in clear text.
 * Also throws for a query, a fragment or credentials, which paths appended to it would break or leak.
 */
export declare function baseUrl(url: string): string;

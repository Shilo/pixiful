/**
 * The AiError class, its duck-typed guard and key redaction: the small part of
 * the AI runtime that the `pixiful/ai` entry needs. ai-http.ts re-exports it.
 */
import type { Keyed } from "../errors.js";
import type { AiCost, AiErrorCode, AiFailure } from "./types.js";
/** What an AiError may carry besides its code and message. `key` and `vars` name the catalog message that says `message`. */
export interface AiErrorInit extends Keyed {
    status?: number;
    retryAfterMs?: number;
    detail?: string;
    cost?: AiCost;
}
export declare class AiError extends Error implements AiFailure {
    readonly name = "AiError";
    readonly code: AiErrorCode;
    readonly status?: number;
    readonly retryAfterMs?: number;
    readonly detail?: string;
    readonly cost?: AiCost;
    /** The catalog message that says `message` (see `Keyed`), and what fills its placeholders. */
    readonly key?: string;
    readonly vars?: Readonly<Record<string, unknown>>;
    constructor(code: AiErrorCode, message: string, init?: AiErrorInit);
}
/**
 * Names the catalog message of a plain result (a warning, a Keep that was refused) beside its English text:
 * the `Keyed` fields, set so that they are not listed. A host that logs, stores or compares such an object
 * sees what it saw before; the editor reads `key` and `vars` from it. A copy made by spreading loses them.
 */
export declare function withKey<T extends object>(target: T, key: string | undefined, vars?: Readonly<Record<string, unknown>>): T & Keyed;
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

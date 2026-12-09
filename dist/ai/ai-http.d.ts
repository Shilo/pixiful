/**
 * The transport helpers shared by the built-in adapters and published for
 * third-party providers as `pixiful/ai/http`: `http()` with safe fetch
 * defaults and status → AiError mapping, the job poller, `sleep()`, `fail()`,
 * plus AiError, its duck-typed guard and key redaction (from ai-error.ts).
 * Lazy: never imported by eager editor code.
 */
import { AiError, type AiErrorInit } from "./ai-error.js";
import type { AiErrorCode } from "./types.js";
export { AiError, isAiError, redact } from "./ai-error.js";
export interface HttpOptions {
    readonly fetch: typeof fetch;
    /** The provider's key, if any: redacted from every message and detail. */
    readonly key?: string | null;
    /**
     * Provider-specific error mapping for a non-2xx reply: the parsed body, and `init` (status,
     * redacted detail, Retry-After) ready to pass to `fail()`. Return undefined for the default status table.
     */
    readonly mapError?: (body: unknown, init: HttpFailure) => AiError | undefined;
}
export interface HttpRequest {
    readonly method?: string;
    readonly headers?: Record<string, string>;
    /** Sent as application/json. */
    readonly json?: unknown;
    /** Sent as multipart/form-data. */
    readonly form?: FormData;
    readonly signal?: AbortSignal;
    /** "same-origin": send the page's cookies to its own origin (a host provider's session). Default "omit". */
    readonly credentials?: "omit" | "same-origin";
    /** "blob": resolve with the 2xx body as a Blob (an image download) instead of parsed JSON. */
    readonly as?: "json" | "blob";
}
type Init = AiErrorInit;
/** What `http()` knows about a failed reply. */
export interface HttpFailure {
    status: number;
    /** The most useful text in the reply, redacted and clipped to 500 characters. */
    detail: string;
    retryAfterMs?: number;
}
/**
 * An AiError. Leave `message` out unless it says something specific and short the person can act
 * on; without one the editor shows its standard text for the code. Raw provider text goes in
 * `init.detail` (shown only under Details). `init.key` (with `init.vars`) names the message in the editor's
 * catalogs, for a provider whose words are translated there; without it the message shows as written.
 */
export declare function fail(code: AiErrorCode, message?: string, init?: Init): AiError;
/** Default status table: 401 auth, 402 quota, 403 forbidden, 400/404/409/422 invalid, 413 too-large, 429/529 rate-limit, other unavailable. */
export declare function statusCode(status: number): AiErrorCode;
/** Retry-After as seconds or an HTTP date. */
export declare function retryAfter(value: string | null | undefined, now?: number): number | undefined;
/** The most useful text in a JSON error body (FastAPI, OpenAI and Google shapes). */
export declare function errorText(body: unknown): string;
/**
 * One HTTP call with safe defaults (no cookies, no cache, no redirects, no
 * referrer). Resolves with the parsed JSON body of a 2xx response, or with a
 * Blob for `as: "blob"`; otherwise throws an AiError. Never attaches the
 * request, its headers or the key.
 */
export declare function http(o: HttpOptions, url: string, r: HttpRequest & {
    readonly as: "blob";
}): Promise<{
    status: number;
    body: Blob;
}>;
export declare function http<T = unknown>(o: HttpOptions, url: string, r?: HttpRequest): Promise<{
    status: number;
    body: T;
}>;
/** Resolves after `ms`, or rejects with "cancelled" when the signal aborts. */
export declare function sleep(ms: number, signal: AbortSignal): Promise<void>;
export interface PollOptions<J> {
    readonly signal: AbortSignal;
    /** One free status read. */
    read(): Promise<J>;
    /** True when the job has finished (either way). */
    settled(job: J): boolean;
    /** Called after each read (progress reporting). */
    tick?(job: J): void;
    /** Best-effort remote cancel, sent without the aborted signal. */
    cancel(): Promise<unknown>;
    /** Defaults: 2 s first wait, ×1.5, at most 8 s; 3 retries of a failed read. */
    readonly first?: number;
    readonly max?: number;
    readonly retries?: number;
}
/**
 * Polls a paid job until it settles. Reads are free and idempotent, so a
 * network or 5xx failure is retried up to `retries` times in a row. On abort
 * the remote job is cancelled (best effort) and "cancelled" is thrown.
 */
export declare function poll<J>(o: PollOptions<J>): Promise<J>;

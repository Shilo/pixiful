/**
 * The AiError class, its duck-typed guard and key redaction: the small part of
 * the AI runtime that the `pixiful/ai` entry needs. ai-http.ts re-exports it.
 */
import type { AiErrorCode, AiFailure } from "./types.js";

export class AiError extends Error implements AiFailure {
  override readonly name = "AiError";
  readonly code: AiErrorCode;
  readonly status?: number;
  readonly retryAfterMs?: number;
  readonly detail?: string;

  constructor(code: AiErrorCode, message: string, init: { status?: number; retryAfterMs?: number; detail?: string } = {}) {
    super(message);
    this.code = code;
    if (init.status !== undefined) this.status = init.status;
    if (init.retryAfterMs !== undefined) this.retryAfterMs = init.retryAfterMs;
    if (init.detail !== undefined) this.detail = init.detail;
  }
}

/** Duck-typed on name + code, so third-party providers need no import. */
export function isAiError(e: unknown): e is AiFailure {
  return (
    typeof e === "object" &&
    e !== null &&
    (e as { name?: unknown }).name === "AiError" &&
    typeof (e as { code?: unknown }).code === "string" &&
    typeof (e as { message?: unknown }).message === "string"
  );
}

const SECRET_PATTERNS = [/Bearer\s+\S+/gi, /sk-[\w-]{16,}/g, /AIza[\w-]{30,}/g, /x-goog-api-key\S*/gi];

/** Removes the literal key and common secret shapes from text that may be shown or reported. */
export function redact(text: string, key?: string | null): string {
  let out = text;
  if (key && key.length >= 4) out = out.split(key).join("••••");
  for (const re of SECRET_PATTERNS) out = out.replace(re, "••••");
  return out;
}

/**
 * A provider's base URL without trailing slashes. Throws unless it is https, or http on this
 * device (localhost, 127.0.0.1, [::1]): the key would otherwise travel in clear text.
 */
export function baseUrl(url: string): string {
  const u = new URL(url);
  if (u.protocol !== "https:" && !(u.protocol === "http:" && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(u.hostname))) {
    throw new TypeError(`Use an https:// base URL (${u.host}); only localhost may use http.`);
  }
  return url.replace(/\/+$/, "");
}

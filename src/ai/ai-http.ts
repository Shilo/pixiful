/**
 * The transport helpers shared by the built-in adapters and published for
 * third-party providers as `pixiful/ai/http`: `http()` with safe fetch
 * defaults and status → AiError mapping, the job poller, `sleep()`, `fail()`,
 * plus AiError, its duck-typed guard and key redaction (from ai-error.ts).
 * Lazy: never imported by eager editor code.
 */
import { AiError, redact, type AiErrorInit } from "./ai-error.js";
import type { AiErrorCode } from "./types.js";

export { AiError, isAiError, redact } from "./ai-error.js";

// ───────── transport ─────────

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
export function fail(code: AiErrorCode, message = "", init: Init = {}): AiError {
  return new AiError(code, message, init);
}

/** Default status table: 401 auth, 402 quota, 403 forbidden, 400/404/409/422 invalid, 413 too-large, 429/529 rate-limit, other unavailable. */
export function statusCode(status: number): AiErrorCode {
  if (status === 401) return "auth";
  if (status === 402) return "quota";
  if (status === 403) return "forbidden";
  if (status === 413) return "too-large";
  if (status === 429 || status === 529) return "rate-limit";
  if (status >= 400 && status < 500) return "invalid";
  return "unavailable";
}

/** Retry-After as seconds or an HTTP date. */
export function retryAfter(value: string | null | undefined, now = Date.now()): number | undefined {
  if (!value) return undefined;
  const s = Number(value);
  if (Number.isFinite(s)) return s >= 0 ? Math.round(s * 1000) : undefined;
  const t = Date.parse(value);
  return Number.isNaN(t) ? undefined : Math.max(0, t - now);
}

/** The most useful text in a JSON error body (FastAPI, OpenAI and Google shapes). */
export function errorText(body: unknown): string {
  if (typeof body === "string") return body;
  if (!body || typeof body !== "object") return "";
  const b = body as { detail?: unknown; error?: unknown; message?: unknown };
  if (typeof b.detail === "string") return b.detail;
  if (Array.isArray(b.detail)) {
    const d = b.detail[0] as { msg?: unknown; loc?: unknown } | undefined;
    if (d && typeof d.msg === "string") return Array.isArray(d.loc) ? `${d.loc.join(".")}: ${d.msg}` : d.msg;
  }
  if (b.error && typeof b.error === "object") return errorText(b.error);
  if (typeof b.error === "string") return b.error;
  return typeof b.message === "string" ? b.message : "";
}

const clip = (s: string, key?: string | null) => redact(s, key).slice(0, 500);

/**
 * One HTTP call with safe defaults (no cookies, no cache, no redirects, no
 * referrer). Resolves with the parsed JSON body of a 2xx response, or with a
 * Blob for `as: "blob"`; otherwise throws an AiError. Never attaches the
 * request, its headers or the key.
 */
export async function http(o: HttpOptions, url: string, r: HttpRequest & { readonly as: "blob" }): Promise<{ status: number; body: Blob }>;
export async function http<T = unknown>(o: HttpOptions, url: string, r?: HttpRequest): Promise<{ status: number; body: T }>;
export async function http(o: HttpOptions, url: string, r: HttpRequest = {}): Promise<{ status: number; body: unknown }> {
  const headers: Record<string, string> = { ...r.headers };
  let body: BodyInit | undefined;
  if (r.json !== undefined) {
    headers["content-type"] = "application/json";
    body = JSON.stringify(r.json);
  } else if (r.form) body = r.form;
  let res: Response;
  // Called unbound: a browser's fetch passed as `{ fetch: window.fetch }` refuses any other `this`.
  const f = o.fetch;
  try {
    res = await f(url, {
      method: r.method ?? (body ? "POST" : "GET"),
      headers,
      body,
      signal: r.signal,
      mode: "cors",
      credentials: r.credentials ?? "omit",
      cache: "no-store",
      redirect: "error",
      referrerPolicy: "no-referrer",
    });
  } catch (e) {
    if (r.signal?.aborted || (e as { name?: unknown })?.name === "AbortError") throw fail("cancelled");
    throw fail("network", "", { detail: clip(String((e as { message?: unknown })?.message ?? e), o.key) });
  }
  if (res.ok && r.as === "blob") {
    let blob: Blob | undefined;
    try {
      blob = await res.blob();
    } catch {
      if (r.signal?.aborted) throw fail("cancelled");
    }
    if (!blob?.size) throw fail("bad-response", "", { status: res.status });
    return { status: res.status, body: blob };
  }
  let text = "";
  try {
    text = await res.text();
  } catch {
    if (r.signal?.aborted) throw fail("cancelled");
  }
  let parsed: unknown = text;
  try {
    parsed = text ? JSON.parse(text) : undefined;
  } catch {
    /* keep the text */
  }
  if (res.ok) {
    if (parsed === undefined || typeof parsed !== "object") throw fail("bad-response", "", { status: res.status, detail: clip(text, o.key) });
    return { status: res.status, body: parsed };
  }
  const detail = clip(errorText(parsed) || text || `HTTP ${res.status}`, o.key);
  const wait = retryAfter(res.headers.get("retry-after"));
  const init: HttpFailure = { status: res.status, detail, ...(wait !== undefined && { retryAfterMs: wait }) };
  throw o.mapError?.(parsed, init) ?? fail(statusCode(res.status), "", init);
}

/** Resolves after `ms`, or rejects with "cancelled" when the signal aborts. */
export function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(fail("cancelled"));
    const done = () => {
      clearTimeout(t);
      reject(fail("cancelled"));
    };
    const t = setTimeout(() => {
      signal.removeEventListener("abort", done);
      resolve();
    }, ms);
    signal.addEventListener("abort", done, { once: true });
  });
}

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
export async function poll<J>(o: PollOptions<J>): Promise<J> {
  let delay = o.first ?? 2000;
  let failures = 0;
  try {
    for (;;) {
      await sleep(delay, o.signal);
      delay = Math.min(delay * 1.5, o.max ?? 8000);
      let job: J;
      try {
        job = await o.read();
      } catch (e) {
        const code = (e as { code?: unknown })?.code;
        if ((code === "network" || code === "unavailable") && failures++ < (o.retries ?? 3) && !o.signal.aborted) continue;
        throw e;
      }
      failures = 0;
      o.tick?.(job);
      if (o.settled(job)) return job;
    }
  } catch (e) {
    if (o.signal.aborted) {
      o.cancel().catch(() => {});
      throw fail("cancelled");
    }
    throw e;
  }
}

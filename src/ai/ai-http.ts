/**
 * Shared by the provider adapters and the runtime: the AiError class, its
 * duck-typed guard, and key redaction. Adapters add their transport helper
 * here. Lazy: never imported by eager editor code.
 */
import type { AiErrorCode, AiFailure, AiRequest } from "./types.js";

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

// ───────── transport (shared by the built-in adapters) ─────────

export interface HttpOptions {
  readonly fetch: typeof fetch;
  /** The provider's key: redacted from every message and detail. */
  readonly key: string;
  /** "PixelLab": used in messages. */
  readonly label: string;
  /** Provider-specific error mapping; return undefined for the default table. */
  readonly mapError?: (status: number, body: unknown, detail: string, retryAfterMs: number | undefined) => AiError | undefined;
}

export interface HttpRequest {
  readonly method?: string;
  readonly headers?: Record<string, string>;
  /** Sent as application/json. */
  readonly json?: unknown;
  /** Sent as multipart/form-data. */
  readonly form?: FormData;
  readonly signal?: AbortSignal;
}

const MESSAGES: Partial<Record<AiErrorCode, string>> = {
  auth: "{P} didn't accept the key.",
  forbidden: "Your {P} account can't use this yet.",
  quota: "Your {P} account is out of credit.",
  "rate-limit": "{P} is busy or you've hit its rate limit.",
  refused: "{P} declined this prompt or image.",
  "too-large": "{P} can't handle an image this size.",
  unsupported: "{P} can't do this.",
  invalid: "{P} rejected the request.",
  network: "Couldn't reach {P}.",
  cancelled: "Stopped.",
  unavailable: "{P} had a problem. Try again later.",
  "bad-response": "{P} didn't return an image.",
};

/** An AiError with the default plain-English message for its code. */
export function fail(code: AiErrorCode, label: string, init: { status?: number; retryAfterMs?: number; detail?: string } = {}, message?: string): AiError {
  return new AiError(code, message ?? (MESSAGES[code] ?? "{P} had a problem.").replace("{P}", label), init);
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

const clip = (s: string, key: string) => redact(s, key).slice(0, 500);

/**
 * One HTTP call with safe defaults (no cookies, no cache, no redirects, no
 * referrer). Resolves with the parsed JSON body of a 2xx response; otherwise
 * throws an AiError. Never attaches the request, its headers or the key.
 */
export async function http<T = unknown>(o: HttpOptions, url: string, r: HttpRequest = {}): Promise<{ status: number; body: T }> {
  const headers: Record<string, string> = { ...r.headers };
  let body: BodyInit | undefined;
  if (r.json !== undefined) {
    headers["content-type"] = "application/json";
    body = JSON.stringify(r.json);
  } else if (r.form) body = r.form;
  let res: Response;
  try {
    res = await o.fetch(url, {
      method: r.method ?? (body ? "POST" : "GET"),
      headers,
      body,
      signal: r.signal,
      mode: "cors",
      credentials: "omit",
      cache: "no-store",
      redirect: "error",
      referrerPolicy: "no-referrer",
    });
  } catch (e) {
    if (r.signal?.aborted || (e as { name?: unknown })?.name === "AbortError") throw fail("cancelled", o.label);
    throw fail("network", o.label, { detail: clip(String((e as { message?: unknown })?.message ?? e), o.key) });
  }
  let text = "";
  try {
    text = await res.text();
  } catch {
    if (r.signal?.aborted) throw fail("cancelled", o.label);
  }
  let parsed: unknown = text;
  try {
    parsed = text ? JSON.parse(text) : undefined;
  } catch {
    /* keep the text */
  }
  if (res.ok) {
    if (parsed === undefined || typeof parsed !== "object") throw fail("bad-response", o.label, { status: res.status, detail: clip(text, o.key) });
    return { status: res.status, body: parsed as T };
  }
  const detail = clip(errorText(parsed) || text || `HTTP ${res.status}`, o.key);
  const wait = retryAfter(res.headers.get("retry-after"));
  const mapped = o.mapError?.(res.status, parsed, detail, wait);
  if (mapped) throw mapped;
  const init: { status: number; detail: string; retryAfterMs?: number } = { status: res.status, detail };
  if (wait !== undefined) init.retryAfterMs = wait;
  throw fail(statusCode(res.status), o.label, init);
}

/** Resolves after `ms`, or rejects with "cancelled" when the signal aborts. */
export function sleep(ms: number, signal: AbortSignal, label: string): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(fail("cancelled", label));
    const done = () => {
      clearTimeout(t);
      reject(fail("cancelled", label));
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
  readonly label: string;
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
      await sleep(delay, o.signal, o.label);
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
      throw fail("cancelled", o.label);
    }
    throw e;
  }
}

/**
 * The pixel-art wording general image models get after the user's prompt
 * (spec §4.2). Adapters return it as `sentPrompt`, so provenance shows it.
 */
export function pixelPrompt(r: AiRequest, plainBackground: boolean): string {
  const colors = r.palette?.colors ?? [];
  let s = `${r.prompt}\n\nPixel art, ${r.size.width}×${r.size.height} pixels, hard edges, no anti-aliasing, flat colors`;
  if (colors.length && colors.length <= 32) s += `, only these colors: ${colors.join(", ")}`;
  if (plainBackground && r.background === "transparent") s += ", plain single-color background";
  return `${s}.`;
}

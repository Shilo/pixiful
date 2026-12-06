/**
 * Gemini image adapter (https://generativelanguage.googleapis.com/v1beta,
 * header x-goog-api-key, never ?key=). Raw fetch, no dependencies. General
 * image models without masks or transparency: core keys out the plain
 * background and clips to the selection. See docs/architecture/ai-providers.md §4.3.
 */
import { fail, http, pixelPrompt, redact, type HttpOptions } from "../ai-http.js";
import type { AiCost, AiModelInfo, AiProvider, AiRequest, AiResult } from "../types.js";

const LABEL = "Gemini";
const RATIOS = ["1:1", "2:3", "3:2", "3:4", "4:3", "4:5", "5:4", "9:16", "16:9", "21:9"] as const;
const WIDE = [...RATIOS, "1:4", "4:1", "1:8", "8:1"] as const;

interface Seed {
  readonly id: string;
  readonly label: string;
  readonly ratios: readonly string[];
}

/**
 * Current image models, checked 6 December 2026 against the Gemini API docs
 * (ai.google.dev/gemini-api/docs/models, /image-generation, /deprecations).
 * Filtered by GET /models. gemini-3.1-flash-image is deprecated in favor of
 * gemini-nano-banana-2.1; gemini-2.5-flash-image shuts down 15 March 2027.
 * generateContent stays supported next to the newer Interactions API.
 */
const SEEDS: readonly Seed[] = [
  { id: "gemini-nano-banana-2.1", label: "Nano Banana 2.1", ratios: WIDE },
  { id: "gemini-3.1-flash-image", label: "Nano Banana 2", ratios: WIDE },
  { id: "gemini-3.1-flash-lite-image", label: "Nano Banana 2 Lite", ratios: RATIOS },
  { id: "gemini-3-pro-image", label: "Nano Banana Pro", ratios: RATIOS },
  { id: "gemini-2.5-flash-image", label: "Nano Banana", ratios: RATIOS },
];

const info = (s: Seed): AiModelInfo => ({
  id: s.id,
  label: s.label,
  description: "General images, converted to pixels.",
  output: "image",
  edit: "source",
  transparency: "none",
  palette: "hint",
  maxCount: 1,
  maxPromptLength: 1000,
  costHint: "Billed by Google in tokens",
});

/** The supported aspect ratio closest to the target. */
export function chooseRatio(width: number, height: number, ratios: readonly string[] = RATIOS): string {
  const want = Math.log(width / height);
  let best = "1:1";
  let gap = Infinity;
  for (const r of ratios) {
    const [a, b] = r.split(":").map(Number) as [number, number];
    const d = Math.abs(Math.log(a / b) - want);
    if (d < gap) [best, gap] = [r, d];
  }
  return best;
}

const REFUSED = /SAFETY|PROHIBITED|BLOCKLIST|SPII|RECITATION/;

type Part = { text?: string; thought?: boolean; inlineData?: { mimeType?: string; data?: string }; inline_data?: { mime_type?: string; data?: string } };
interface GenerateResponse {
  candidates?: { content?: { parts?: Part[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
  usageMetadata?: { totalTokenCount?: number };
  modelVersion?: string;
}

export function createGeminiProvider(key: string, opts: { baseURL?: string; fetch?: typeof fetch } = {}): AiProvider {
  const base = (opts.baseURL ?? "https://generativelanguage.googleapis.com/v1beta").replace(/\/+$/, "");
  const headers = { "x-goog-api-key": key };
  const conn = (f: typeof fetch): HttpOptions => ({ fetch: f, key, label: LABEL, mapError });
  const pageFetch: typeof fetch = opts.fetch ?? ((i, init) => globalThis.fetch(i, init));
  const list = (signal: AbortSignal) =>
    http<{ models?: { name?: unknown; supportedGenerationMethods?: unknown }[] }>(conn(pageFetch), `${base}/models?pageSize=1000`, { headers, signal });

  return {
    async models(signal) {
      try {
        const { body } = await list(signal);
        const listed = (body.models ?? []).map((m) => ({
          id: typeof m.name === "string" ? m.name.replace(/^models\//, "") : "",
          methods: Array.isArray(m.supportedGenerationMethods) ? m.supportedGenerationMethods : [],
        }));
        const found = SEEDS.filter((s) => listed.some((m) => m.id === s.id)).map(info);
        if (found.length) return found;
        // No known id: offer the image models the key can see, before guessing.
        const images = listed.filter((m) => m.id.includes("image") && m.methods.includes("generateContent"));
        return images.length ? images.map((m) => info({ id: m.id, label: m.id, ratios: RATIOS })) : SEEDS.map(info);
      } catch (e) {
        if ((e as { code?: string }).code === "auth" || (e as { code?: string }).code === "cancelled") throw e;
        return SEEDS.map(info); // the list is a nicety; fall back silently
      }
    },

    async verify(signal) {
      await list(signal);
      return {};
    },

    async run(r: AiRequest, ctx): Promise<AiResult> {
      if (r.action || r.frames) throw fail("unsupported", LABEL);
      const seed = SEEDS.find((s) => s.id === r.model);
      const sentPrompt = pixelPrompt(r, true);
      const parts: object[] = [{ text: sentPrompt }];
      if (r.source) {
        // Integer nearest-neighbor upscale so the longest side is at most 1024; no pad.
        const scale = Math.max(1, Math.floor(1024 / Math.max(r.source.width, r.source.height)));
        parts.push({ inlineData: { mimeType: "image/png", data: await ctx.codec.base64(await ctx.codec.png(r.source, { scale })) } });
      }
      ctx.progress({ stage: "sending" });
      const { body } = await http<GenerateResponse>(conn(ctx.fetch), `${base}/models/${encodeURIComponent(r.model)}:generateContent`, {
        headers,
        signal: ctx.signal,
        json: {
          contents: [{ role: "user", parts }],
          generationConfig: {
            responseModalities: ["IMAGE"],
            imageConfig: { aspectRatio: chooseRatio(r.size.width, r.size.height, seed?.ratios) },
          },
        },
      });
      ctx.progress({ stage: "receiving" });
      const block = body.promptFeedback?.blockReason;
      const cand = body.candidates?.[0];
      if (block || REFUSED.test(cand?.finishReason ?? "")) throw fail("refused", LABEL, { detail: block ?? cand?.finishReason ?? "" });
      const images = [];
      const texts: string[] = [];
      for (const p of cand?.content?.parts ?? []) {
        if (p.thought) continue;
        const data = p.inlineData?.data ?? p.inline_data?.data;
        const type = p.inlineData?.mimeType ?? p.inline_data?.mime_type ?? "image/png";
        if (data && type.startsWith("image/")) images.push({ image: ctx.codec.blob(data, type), fit: "resample" as const });
        else if (typeof p.text === "string") texts.push(p.text);
      }
      if (!images.length) {
        const detail = redact(texts.join(" ") || cand?.finishReason || "No image in the response", key).slice(0, 500);
        throw fail("bad-response", LABEL, { detail });
      }
      const total = body.usageMetadata?.totalTokenCount;
      const cost: AiCost =
        typeof total === "number" ? { units: { amount: total, unit: "tokens" }, note: "Billed by Google" } : { note: "Billed by Google" };
      return { images: images.slice(0, 1), model: body.modelVersion ?? r.model, cost, sentPrompt };
    },
  };

  function mapError(status: number, body: unknown, detail: string, retryAfterMs: number | undefined) {
    const err = (body as { error?: { status?: unknown; details?: { reason?: unknown; retryDelay?: unknown }[] } } | undefined)?.error;
    const reasons = (err?.details ?? []).map((d) => `${d?.reason ?? ""}`).join(" ");
    const delay = (err?.details ?? []).map((d) => d?.retryDelay).find((d): d is string => typeof d === "string");
    const wait = retryAfterMs ?? (delay && /^[\d.]+s$/.test(delay) ? Math.round(parseFloat(delay) * 1000) : undefined);
    const init = { status, detail, ...(wait !== undefined ? { retryAfterMs: wait } : {}) };
    if (/API_KEY_INVALID|API_KEY_EXPIRED/.test(reasons) || (status === 400 && /api key/i.test(detail))) return fail("auth", LABEL, init);
    if (status === 429) return fail("rate-limit", LABEL, init);
    if (status === 403) return fail("forbidden", LABEL, init);
    if (status === 404) return fail("unsupported", LABEL, init);
    return undefined;
  }
}

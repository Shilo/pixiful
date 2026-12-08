/**
 * Gemini image adapter (https://generativelanguage.googleapis.com/v1beta,
 * header x-goog-api-key, never ?key=). Raw fetch, no dependencies. General
 * image models without masks or transparency: core keys out the plain
 * background and clips to the selection. See docs/architecture/ai-providers.md §4.3.
 */
import { baseUrl } from "../ai-error.js";
import { fail, http, redact, type HttpFailure, type HttpOptions } from "../ai-http.js";
import { chooseRatio, fitSource, RATIOS } from "../ai-image.js";
import { betweenPrompt, FILL_BETWEEN, inBetweens, listOr, pixelPrompt, tokenCost } from "../ai-shared.js";
import { withCaptions } from "../ai-captions.js";
import type { AiModelInfo, AiOutputImage, AiProvider, AiRaster, AiReadContext, AiRequest, AiResult, AiRunContext } from "../types.js";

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
  kind: "image",
  edit: "source",
  palette: "hint",
  maxPromptLength: 1000,
  costHint: "Billed by Google",
  // Further inlineData parts after the source (or alone for a create): the models take several images in any mode.
  attachments: { max: { create: 3, layer: 3, selection: 3 }, as: { all: "Reference" }, note: "Pictures can't be used here." },
  actions: [FILL_BETWEEN],
});

const REFUSED = /SAFETY|PROHIBITED|BLOCKLIST|SPII|RECITATION/;

type Part = { text?: string; thought?: boolean; inlineData?: { mimeType?: string; data?: string }; inline_data?: { mime_type?: string; data?: string } };
interface GenerateResponse {
  candidates?: { content?: { parts?: Part[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
  usageMetadata?: { totalTokenCount?: number };
  modelVersion?: string;
}

export function createGeminiProvider(key: string, opts: { baseURL?: string } = {}): AiProvider {
  const base = baseUrl(opts.baseURL ?? "https://generativelanguage.googleapis.com/v1beta");
  const headers = { "x-goog-api-key": key };
  const conn = (f: typeof fetch): HttpOptions => ({ fetch: f, key, mapError });
  const list = ({ signal, fetch }: AiReadContext) =>
    http<{ models?: { name?: unknown; supportedGenerationMethods?: unknown }[] }>(conn(fetch), `${base}/models?pageSize=1000`, { headers, signal });

  return {
    models(ctx) {
      // A key restricted from ListModels (403) can still generate: then the known models are offered.
      return listOr(async () => {
        const { body } = await list(ctx);
        const listed = (body.models ?? []).map((m) => ({
          id: typeof m.name === "string" ? m.name.replace(/^models\//, "") : "",
          methods: Array.isArray(m.supportedGenerationMethods) ? m.supportedGenerationMethods : [],
        }));
        const found = SEEDS.filter((s) => listed.some((m) => m.id === s.id)).map(info);
        if (found.length) return found;
        // No known id: offer the image models the key can see, before guessing.
        const images = listed.filter((m) => m.id.includes("image") && m.methods.includes("generateContent"));
        return images.length ? images.map((m) => info({ id: m.id, label: m.id, ratios: RATIOS })) : SEEDS.map(info);
      }, () => SEEDS.map(info), ["auth", "cancelled"]);
    },

    async verify(ctx) {
      try {
        await list(ctx);
      } catch (e) {
        // Google answers a bad key with API_KEY_INVALID (auth). A 403 that only blocks listing still lets
        // the key generate; a project without the API, or a key limited to websites, never can.
        if ((e as { code?: unknown })?.code !== "forbidden" || (e as Error).message) throw e;
      }
      return {};
    },

    async run(r: AiRequest, ctx): Promise<AiResult> {
      if (r.action === "fill-between") return between(r, ctx);
      if (r.action || r.frames) throw fail("unsupported");
      // A picture's caption has no field of its own here: a line each after the prompt.
      const sentPrompt = withCaptions(pixelPrompt(r, true), r.attachments, 8_000);
      // The source, then the attached pictures.
      const { images, tokens, model } = await generate(r, ctx, sentPrompt, [...(r.source ? [r.source] : []), ...(r.attachments ?? []).map((a) => a.image)]);
      return { images, model, cost: tokenCost(tokens, "Billed by Google"), sentPrompt };
    },
  };

  /**
   * Fill in between: one call per new frame, each sent the start frame, the end (an attached picture, else the
   * next frame) and the frame made before it.
   */
  async function between(r: AiRequest, ctx: AiRunContext): Promise<AiResult> {
    const [start, next] = r.frames ?? [];
    const end = r.attachments?.[0]?.image ?? next;
    if (!start || !end) throw fail("unsupported", "Fill in between needs the next frame or a picture to end on.");
    const n = inBetweens(r);
    const images: AiOutputImage[] = [];
    let tokens = 0;
    let counted = false;
    let prev: AiRaster | undefined;
    let first = "";
    let model = r.model;
    for (let k = 1; k <= n; k++) {
      ctx.progress({ stage: "sending", fraction: (k - 1) / n });
      const prompt = betweenPrompt(r, k, n, !!prev, 8_000);
      const out = await generate(r, ctx, prompt, [start, end, ...(prev ? [prev] : [])]);
      const img = out.images[0]!;
      prev = img.image instanceof Blob ? await ctx.codec.decode(img.image) : img.image;
      images.push(img);
      first ||= prompt;
      model = out.model;
      if (typeof out.tokens === "number") (tokens += out.tokens), (counted = true);
    }
    return { images, model, cost: tokenCost(counted ? tokens : undefined, "Billed by Google"), sentPrompt: first };
  }

  /** One generateContent call: the words, then each picture (longest side at most 1024: box-downscaled when larger, else an integer nearest-neighbor upscale; no pad). */
  async function generate(r: AiRequest, ctx: AiRunContext, text: string, pictures: readonly AiRaster[]) {
    const seed = SEEDS.find((s) => s.id === r.model);
    const parts: object[] = [{ text }];
    for (const image of pictures) {
      const { raster, scale } = fitSource(image);
      parts.push({ inlineData: { mimeType: "image/png", data: await ctx.codec.base64(await ctx.codec.png(raster, { scale })) } });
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
    if (block || REFUSED.test(cand?.finishReason ?? "")) throw fail("refused", "", { detail: block ?? cand?.finishReason ?? "" });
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
      throw fail("bad-response", "", { detail });
    }
    return { images: images.slice(0, 1), model: body.modelVersion ?? r.model, tokens: body.usageMetadata?.totalTokenCount };
  }

  function mapError(body: unknown, { status, detail, retryAfterMs }: HttpFailure) {
    const err = (body as { error?: { status?: unknown; details?: { reason?: unknown; retryDelay?: unknown }[] } } | undefined)?.error;
    const reasons = (err?.details ?? []).map((d) => `${d?.reason ?? ""}`).join(" ");
    const delay = (err?.details ?? []).map((d) => d?.retryDelay).find((d): d is string => typeof d === "string");
    const wait = retryAfterMs ?? (delay && /^[\d.]+s$/.test(delay) ? Math.round(parseFloat(delay) * 1000) : undefined);
    const init = { status, detail, ...(wait !== undefined ? { retryAfterMs: wait } : {}) };
    if (/API_KEY_INVALID|API_KEY_EXPIRED/.test(reasons) || (status === 400 && /api key/i.test(detail))) return fail("auth", "", init);
    if (status === 429) return fail("rate-limit", "", init);
    // Requests carry no referrer, so a key limited to websites is refused everywhere.
    if (status === 403) return fail("forbidden", /_DISABLED/.test(reasons) ? "Turn on the Gemini API for this key." : /REFERRER_B/.test(reasons) ? "Use a key without website limits." : "", init);
    if (status === 404) return fail("unsupported", "", init);
    return undefined;
  }
}

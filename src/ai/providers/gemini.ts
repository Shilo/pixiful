/**
 * Gemini image adapter (https://generativelanguage.googleapis.com/v1beta,
 * header x-goog-api-key, never ?key=). Raw fetch, no dependencies. General
 * image models without masks: core clips to the selection and, except on Nano
 * Banana 3 (native alpha), keys out the plain background. See docs/architecture/ai-providers.md §4.3.
 */
import { baseUrl } from "../ai-error.js";
import { fail, http, redact, type HttpFailure, type HttpOptions } from "../ai-http.js";
import { chooseRatio, fitSource, RATIOS } from "../ai-image.js";
import { betweenPrompt, ENHANCE, enhanceInstruction, enhancePictures, enhanceTokens, FILL_BETWEEN, inBetweens, listOr, pixelPrompt, tokenCost, wholeWords } from "../ai-shared.js";
import { withCaptions } from "../ai-captions.js";
import type { AiEnhanceContext, AiModelInfo, AiOutputImage, AiProvider, AiRaster, AiReadContext, AiRequest, AiResult, AiRunContext } from "../types.js";

const WIDE = [...RATIOS, "1:4", "4:1", "1:8", "8:1"] as const;

interface Seed {
  readonly id: string;
  readonly label: string;
  readonly ratios: readonly string[];
  /** Takes generationConfig.imageConfig.background "transparent" and answers with an alpha PNG. */
  readonly transparent?: boolean;
  /** Google's cap on images per prompt, the source included, where it is below the 4 an edit with 3 pictures sends. */
  readonly inputs?: number;
}

/**
 * Current image models, checked 9 December 2026 against a live key's GET /v1beta/models and the Gemini API docs
 * (ai.google.dev/gemini-api/docs/models, /image-generation, /pricing). Filtered by GET /models. Google recommends
 * gemini-nano-banana-3 for new work, the one with native alpha (imageConfig.background "transparent" through
 * generateContent, verified live 9 December 2026). gemini-3.1-flash-image is deprecated in favor of
 * gemini-nano-banana-2.1; gemini-2.5-flash-image shuts down 15 March 2027. generateContent stays supported next
 * to the newer Interactions API. Nano Banana 2 Lite also takes the ratios up to 8:1 (its model page counts 14, Vertex AI
 * lists them; 4:1 checked live 9 December 2026). Images per prompt (Vertex AI model pages): 14, except Nano Banana's 3.
 */
const SEEDS: readonly Seed[] = [
  { id: "gemini-nano-banana-3", label: "Nano Banana 3", ratios: WIDE, transparent: true },
  { id: "gemini-nano-banana-2.1", label: "Nano Banana 2.1", ratios: WIDE },
  { id: "gemini-3.1-flash-image", label: "Nano Banana 2", ratios: WIDE },
  { id: "gemini-3.1-flash-lite-image", label: "Nano Banana 2 Lite", ratios: WIDE },
  { id: "gemini-3-pro-image", label: "Nano Banana Pro", ratios: RATIOS },
  { id: "gemini-2.5-flash-image", label: "Nano Banana", ratios: RATIOS, inputs: 3 },
];

/**
 * The catalog group of this adapter's words (`aiProviderGemini` in src/locales/en.json): the adapter has no language,
 * so each piece of English text the editor shows has, beside it, the key of the same words there.
 */
const K = "aiProviderGemini.";
/** The catalog message of an error (`error.<name>`), for `fail()`'s init. */
const named = (name: string) => ({ key: `${K}error.${name}` });

const info = (s: Seed): AiModelInfo => ({
  id: s.id,
  // A model's name is a product's name: no key.
  label: s.label,
  keys: { description: `${K}model.description`, costHint: `${K}model.costHint` },
  description: "General images, converted to pixels.",
  kind: "image",
  edit: "source",
  ...(s.transparent && { transparency: "native" as const }),
  palette: "hint",
  maxPromptLength: 1000,
  costHint: "Billed by Google",
  // Further inlineData parts after the source (or alone for a create): the models take several images in any mode,
  // the source counting toward a model's cap on images per prompt.
  attachments: { max: { create: 3, layer: Math.min(3, (s.inputs ?? 4) - 1), selection: Math.min(3, (s.inputs ?? 4) - 1) }, as: { all: "Reference", keys: { all: `${K}pictures.as.reference` } }, note: "Pictures can't be used here.", keys: { note: `${K}pictures.note` } },
  actions: [{ ...FILL_BETWEEN, enhance: ENHANCE }],
  enhance: ENHANCE,
});

/**
 * Enhance prompt's text models, the next tried when a key can't use one (404). Checked 7–8 December 2026 against
 * ai.google.dev/gemini-api/docs/models: Gemini 3.1 Flash-Lite (GA, minimal thinking by default, $0.25 / $1.50 per million
 * tokens), then 3.5 Flash-Lite ($0.30 / $2.50). A typical call (300 tokens in, 100 out) is about $0.0002. Pictures go at
 * low media resolution (generationConfig.mediaResolution, ai.google.dev/api/generate-content): 280 tokens each on
 * Gemini 3 instead of 1,120.
 */
const ENHANCE_MODELS = ["gemini-3.1-flash-lite", "gemini-3.5-flash-lite"] as const;

const REFUSED = /SAFETY|PROHIBITED|BLOCKLIST|SPII|RECITATION/;

const seedOf = (r: AiRequest) => SEEDS.find((s) => s.id === r.model);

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
      // A plain background to key out, unless the model draws the transparency itself.
      const sentPrompt = withCaptions(pixelPrompt(r, !seedOf(r)?.transparent), r.attachments, 8_000);
      // The source, then the attached pictures.
      const { images, tokens, model } = await generate(r, ctx, sentPrompt, [...(r.source ? [r.source] : []), ...(r.attachments ?? []).map((a) => a.image)]);
      return { images, model, cost: tokenCost(tokens, "Billed by Google"), sentPrompt };
    },

    enhance,
  };

  /** Enhance prompt: one generateContent call to a small text model with the words, what they are for and the art they change. */
  async function enhance(r: AiRequest, ctx: AiEnhanceContext) {
    const parts: object[] = [{ text: r.prompt }];
    for (const img of enhancePictures(r)) {
      const { raster, scale } = fitSource(img, 512);
      parts.push({ inlineData: { mimeType: "image/png", data: await ctx.codec.base64(await ctx.codec.png(raster, { scale })) } });
    }
    let last: unknown;
    for (const model of ENHANCE_MODELS) {
      try {
        const { body } = await http<GenerateResponse>(conn(ctx.fetch), `${base}/models/${model}:generateContent`, {
          headers,
          signal: ctx.signal,
          json: {
            systemInstruction: { parts: [{ text: enhanceInstruction(r, ctx.maxLength) }] },
            contents: [{ role: "user", parts }],
            generationConfig: {
              responseMimeType: "text/plain",
              maxOutputTokens: enhanceTokens(ctx.maxLength) + 1024,
              ...(parts.length > 1 && { mediaResolution: "MEDIA_RESOLUTION_LOW" }),
            },
          },
        });
        const block = body.promptFeedback?.blockReason;
        const cand = body.candidates?.[0];
        const reason = cand?.finishReason ?? "";
        if (block || REFUSED.test(reason)) throw fail("refused", "Gemini wouldn't rewrite these words.", { detail: block ?? reason, ...named("wontRewrite") });
        const said = (cand?.content?.parts ?? []).filter((p) => !p.thought && typeof p.text === "string").map((p) => p.text).join("").trim();
        // Cut off by its length limit: only the whole sentences (or clauses) it got to.
        const prompt = reason === "MAX_TOKENS" ? wholeWords(said) : said;
        if (!prompt) throw fail("bad-response", reason === "MAX_TOKENS" ? "Gemini ran out of room before it finished the words." : "", { detail: reason || "No text in the response", ...(reason === "MAX_TOKENS" && named("outOfRoom")) });
        return { prompt, cost: tokenCost(body.usageMetadata?.totalTokenCount, "Billed by Google") };
      } catch (e) {
        if ((e as { code?: unknown })?.code !== "unsupported") throw e;
        last = e;
      }
    }
    throw last;
  }

  /**
   * Fill in between: one call per new frame, each sent the start frame, the end (an attached picture, else the
   * next frame) and the frame made before it.
   */
  async function between(r: AiRequest, ctx: AiRunContext): Promise<AiResult> {
    const [start, next] = r.frames ?? [];
    const end = r.attachments?.[0]?.image ?? next;
    if (!start || !end) throw fail("unsupported", "Fill in between needs the next frame or a picture to end on.", named("fillBetweenNeeds"));
    const n = inBetweens(r);
    const images: AiOutputImage[] = [];
    let tokens = 0;
    let counted = false;
    let prev: AiRaster | undefined;
    let first = "";
    let model = r.model;
    for (let k = 1; k <= n; k++) {
      ctx.progress({ stage: "sending", fraction: (k - 1) / n });
      // Native alpha needs no plain background to key out.
      const prompt = betweenPrompt(r, k, n, !!prev, 8_000, !seedOf(r)?.transparent);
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
    const seed = seedOf(r);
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
          imageConfig: {
            aspectRatio: chooseRatio(r.size.width, r.size.height, seed?.ratios),
            // Native alpha comes back as PNG (Nano Banana 3 answers JPEG otherwise).
            ...(seed?.transparent && r.background === "transparent" && { background: "transparent" }),
          },
        },
      },
    });
    ctx.progress({ stage: "receiving" });
    const block = body.promptFeedback?.blockReason;
    const cand = body.candidates?.[0];
    if (block || REFUSED.test(cand?.finishReason ?? "")) throw fail("refused", "", { detail: block ?? cand?.finishReason ?? "" });
    const texts: string[] = [];
    for (const p of cand?.content?.parts ?? []) {
      if (p.thought) continue;
      const data = p.inlineData?.data ?? p.inline_data?.data;
      const type = p.inlineData?.mimeType ?? p.inline_data?.mime_type ?? "image/png";
      // Each request consumes just the first image. Avoid decoding later parts.
      if (data && type.startsWith("image/")) {
        const image = ctx.codec.blob(data, type);
        return { images: [{ image, fit: "resample" as const }], model: body.modelVersion ?? r.model, tokens: body.usageMetadata?.totalTokenCount };
      }
      if (typeof p.text === "string") texts.push(p.text);
    }
    const detail = redact(texts.join(" ") || cand?.finishReason || "No image in the response", key).slice(0, 500);
    throw fail("bad-response", "", { detail });
  }

  function mapError(body: unknown, { status, detail, retryAfterMs }: HttpFailure) {
    type Detail = { reason?: unknown; retryDelay?: unknown; violations?: { quotaValue?: unknown }[] };
    const err = (body as { error?: { status?: unknown; details?: Detail[] } } | undefined)?.error;
    const details = Array.isArray(err?.details) ? err.details : [];
    const reasons = details.map((d) => `${d?.reason ?? ""}`).join(" ");
    const delay = details.map((d) => d?.retryDelay).find((d): d is string => typeof d === "string");
    const wait = retryAfterMs ?? (delay && /^[\d.]+s$/.test(delay) ? Math.round(parseFloat(delay) * 1000) : undefined);
    const init = { status, detail, ...(wait !== undefined ? { retryAfterMs: wait } : {}) };
    // A bad classic key is a 400 API_KEY_INVALID; a bad "AQ." key a 401 (ACCESS_TOKEN_TYPE_UNSUPPORTED), auth by status.
    if (/API_KEY_INVALID|API_KEY_EXPIRED/.test(reasons) || (status === 400 && /api key/i.test(detail))) return fail("auth", "", init);
    // A quota of 0 (a free-tier key on an image model, which has no free tier) never frees up: no credit, not a wait.
    // Prepaid credit used up is a 402, quota by status.
    const none = details.some((d) => Array.isArray(d?.violations) && d.violations.some((v) => `${v?.quotaValue}` === "0")) || /\blimit: 0\b/.test(detail);
    if (status === 429 && none) return fail("quota", "", { status, detail });
    if (status === 429) return fail("rate-limit", "", init);
    // Requests carry no referrer, so a key limited to websites is refused everywhere.
    if (status === 403) {
      return /_DISABLED/.test(reasons) ? fail("forbidden", "Turn on the Gemini API for this key.", { ...init, ...named("apiOff") })
        : /REFERRER_B/.test(reasons) ? fail("forbidden", "Use a key without website limits.", { ...init, ...named("websiteLimits") })
        : fail("forbidden", "", init);
    }
    if (status === 404) return fail("unsupported", "", init);
    return undefined;
  }
}

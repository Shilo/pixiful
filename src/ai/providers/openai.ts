/**
 * OpenAI Images adapter (https://api.openai.com/v1, Bearer auth), or any
 * service that implements the OpenAI Images API (POST /images/generations and
 * /images/edits) through `baseURL`, with or without a key. Raw fetch, no dependencies.
 * General image models: the adapter asks for pixel art in words, and core
 * resamples, snaps and clips. See docs/architecture/ai-providers.md §4.2.
 */
import { baseUrl } from "../ai-error.js";
import { fail, http, type HttpFailure, type HttpOptions } from "../ai-http.js";
import { fitMask, fitSource, type Size } from "../ai-image.js";
import { betweenPrompt, ENHANCE, enhanceInstruction, enhancePictures, enhanceTokens, FILL_BETWEEN, inBetweens, listOr, pixelPrompt, tokenCost } from "../ai-shared.js";
import { wholeWords, withCaptions } from "../ai-captions.js";
import type { AiEnhanceContext, AiModelInfo, AiOutputImage, AiProvider, AiRaster, AiReadContext, AiRequest, AiResult, AiRunContext } from "../types.js";
import { chooseSize, ENHANCE_MODELS, responseRefusal, responseText, type ResponsesReply } from "./openai-util.js";

export interface OpenAiOptions {
  /** A service that implements the OpenAI Images API (https, or http on localhost only). Every model it lists is offered. */
  readonly baseURL?: string;
  /** Shown in messages and cost notes. Default "OpenAI", or the host of `baseURL`. */
  readonly label?: string;
  /** The models to offer instead of reading GET /models: ids, or ids with overrides. */
  readonly models?: readonly (string | (Partial<AiModelInfo> & { readonly id: string }))[];
}

/**
 * The tier drives the API's `quality` (the separate Quality option is gone; a request's own
 * `options.quality`, from a host, is still sent when no tier sets one).
 */
const TIERS = [
  { label: "Fast", options: { quality: "low" }, keys: { label: "aiProviderOpenai.tier.fast" } },
  { label: "Better", options: { quality: "medium" }, keys: { label: "aiProviderOpenai.tier.better" } },
  { label: "Best", options: { quality: "high" }, keys: { label: "aiProviderOpenai.tier.best" } },
] as const;

/**
 * The catalog group of this adapter's words (`aiProviderOpenai` in src/locales/en.json): the adapter has no language,
 * so each piece of English text the editor shows has, beside it, the key of the same words there.
 */
const K = "aiProviderOpenai.";
/** The catalog message of an error (`error.<name>`) that names the service, for `fail()`'s init. */
const named = (name: string, provider?: string) => ({ key: `${K}error.${name}`, ...(provider && { vars: { provider } }) });

/** Further `image[]` parts on /images/edits after the source; a create with pictures goes there too. */
const PICTURES: AiModelInfo["attachments"] = {
  max: { create: 4, layer: 4, selection: 4 },
  as: { all: "Reference", keys: { all: `${K}pictures.as.reference` } },
  note: "Pictures can't be used here.",
  keys: { note: `${K}pictures.note` },
};

/** GPT Image models take quality, background, output_format and `image[]`; others get the classic Images fields. */
const isGpt = (id: string) => /^gpt-image-/.test(id);

interface Seed {
  readonly id: string;
  readonly label: string;
  readonly transparent: boolean;
  /** Accepts any WIDTHxHEIGHT: sides multiples of 16, aspect 1:3 to 3:1, 655,360 to 8,294,400 pixels. */
  readonly flexible?: boolean;
}

/**
 * Current GPT Image models, checked live on 9 December 2026 (GET /models, validation errors and paid calls)
 * and against developers.openai.com/api/docs/guides/image-generation. 2.6 and 2.5 take `background:
 * "transparent"` and any size within the limits above. gpt-image-2 takes the same sizes, but answers
 * "Transparent background is not supported for this model." (deprecated: shutdown 10 February 2027).
 * gpt-image-1 (23 October 2026), gpt-image-1.5 and gpt-image-1-mini (1 December 2026) are shut down.
 */
const SEEDS: readonly Seed[] = [
  { id: "gpt-image-2.6-sunburst", label: "GPT Image 2.6 Sunburst", transparent: true, flexible: true },
  { id: "gpt-image-2.6-flare", label: "GPT Image 2.6 Flare", transparent: true, flexible: true },
  { id: "gpt-image-2.5-sunburst", label: "GPT Image 2.5 Sunburst", transparent: true, flexible: true },
  { id: "gpt-image-2.5-flare", label: "GPT Image 2.5 Flare", transparent: true, flexible: true },
  { id: "gpt-image-2", label: "GPT Image 2", transparent: false, flexible: true },
];

/** Shut down: never offered even if a list still names them (GET /models' `shutdown_date` covers later ones). */
const RETIRED = /^gpt-image-1(\.5|-mini)?$/;

/** A GET /models entry: OpenAI adds `shutdown_date` ("YYYY-MM-DD", or null) to every model (seen 9 December 2026). */
interface Listed {
  readonly id: string;
  readonly shutdown?: string;
}
/** Shut down by now: its `shutdown_date` has come. */
const isShutDown = (m: Listed, now = Date.now()) => !!m.shutdown && Date.parse(m.shutdown) <= now;

const info = (s: Seed, billed?: string): AiModelInfo => ({
  id: s.id,
  // A model's name is a product's name: no key. "Billed by OpenAI" has one; another service's name makes other words.
  label: s.label,
  keys: { description: `${K}model.description`, ...(billed === "OpenAI" && { costHint: `${K}model.costHint` }) },
  description: "General images, converted to pixels.",
  kind: "image",
  // "source", not "mask": live on 9 December 2026, GPT Image 2.5, 2.6 and 2 each left the mask's alpha-0 area
  // blank and made the change outside it (OpenAI: GPT Image masks are only prompt guidance), so a box edit changed
  // nothing. The window goes out whole without a mask, as on Gemini, and core clips the result to the box.
  edit: "source",
  transparency: s.transparent ? "native" : "none",
  palette: "hint",
  maxPromptLength: 1000,
  ...(isGpt(s.id) && { maxCount: 4, tiers: TIERS, attachments: PICTURES, actions: [billed ? { ...FILL_BETWEEN, enhance: ENHANCE } : FILL_BETWEEN] }),
  ...(billed && { costHint: `Billed by ${billed}`, enhance: ENHANCE }),
});

const seedOf = (id: string): Seed =>
  SEEDS.find((s) => s.id === id) ??
  (isGpt(id) ? { id, label: id.replace(/^gpt-image-/, "GPT Image ").replace(/-/g, " "), transparent: false } : { id, label: id, transparent: false });

/** `key` null: a service that takes no key (a local server); no Authorization header is sent. */
export function createOpenAiProvider(key: string | null, opts: OpenAiOptions = {}): AiProvider {
  const compat = !!opts.baseURL;
  const base = baseUrl(opts.baseURL ?? "https://api.openai.com/v1");
  const label = opts.label ?? (compat ? new URL(base).host : "OpenAI");
  const billed = compat ? undefined : label;
  const headers: Record<string, string> = key ? { authorization: `Bearer ${key}` } : {};
  const conn = (f: typeof fetch): HttpOptions => ({ fetch: f, key, mapError });

  const list = async ({ signal, fetch }: AiReadContext): Promise<Listed[]> =>
    ((await http<{ data?: { id?: unknown; shutdown_date?: unknown }[] }>(conn(fetch), `${base}/models`, { headers, signal })).body.data ?? [])
      .filter((m) => typeof m?.id === "string")
      .map((m) => ({ id: m.id as string, ...(typeof m.shutdown_date === "string" && { shutdown: m.shutdown_date }) }));

  const provider: AiProvider = {
    async models(ctx) {
      if (opts.models) return opts.models.map((m) => (typeof m === "string" ? info(seedOf(m), billed) : { ...info(seedOf(m.id), billed), ...m }));
      // A compatible service: every model it lists, never OpenAI's own seeds; a failure is reported.
      if (compat) return (await list(ctx)).filter((m) => !isShutDown(m)).map((m) => info(seedOf(m.id)));
      return listOr(async () => {
        const listed = await list(ctx);
        const ids = new Set(listed.filter((m) => !isShutDown(m)).map((m) => m.id));
        const dead = new Set(listed.filter((m) => isShutDown(m)).map((m) => m.id));
        const known = SEEDS.filter((s) => ids.has(s.id));
        // Newer family members the seed table doesn't know yet (skip dated snapshots).
        const extra = [...ids]
          .filter((id) => isGpt(id) && !/-\d{4}-\d{2}-\d{2}$/.test(id) && !RETIRED.test(id) && !SEEDS.some((s) => s.id === id))
          .sort()
          .map(seedOf);
        const all = [...known, ...extra];
        return (all.length ? all : SEEDS.filter((s) => !dead.has(s.id))).map((s) => info(s, billed));
      }, () => SEEDS.map((s) => info(s, billed)));
    },

    async verify(ctx) {
      try {
        await list(ctx);
      } catch (e) {
        // With the models named by the app, a service without GET /models still has a usable key.
        const code = (e as { code?: unknown })?.code;
        if (!opts.models || !(code === "unsupported" || code === "invalid" || code === "bad-response")) throw e;
      }
      return {};
    },

    async run(r, ctx) {
      const gpt = isGpt(r.model);
      if (r.action === "fill-between" && gpt) return between(r, ctx);
      if (r.action) throw fail("unsupported");
      const seed = seedOf(r.model);
      const size = gpt ? chooseSize(r.size, seed.flexible) : { width: 1024, height: 1024 };
      // A picture's caption has no field of its own here: a line each after the prompt (the API takes 32,000 characters).
      const prompt = withCaptions(pixelPrompt(r, !(gpt && seed.transparent)), gpt ? r.attachments : [], 32_000);
      const fields = fieldsOf(r, size, prompt, Math.max(1, Math.floor(r.count) || 1));
      const o = conn(ctx.fetch);
      ctx.progress({ stage: "sending" });

      let box: { x: number; y: number; width: number; height: number } | undefined;
      let body: ImagesResponse;
      // Attached pictures (GPT Image only): further image[] parts after the source, nearest-neighbor scaled like it.
      const pics = gpt ? r.attachments ?? [] : [];
      const form = new FormData();
      for (const [name, value] of Object.entries(fields)) form.append(name, String(value));
      const attach = async () => {
        for (const [i, a] of pics.entries()) {
          const { raster, scale } = fitSource(a.image);
          form.append("image[]", await ctx.codec.png(raster, { scale }), `picture-${i + 1}.png`);
        }
      };
      if (!r.source && !pics.length) {
        body = (await http<ImagesResponse>(o, `${base}/images/generations`, { headers, signal: ctx.signal, json: fields })).body;
      } else if (!r.source) {
        // A create with pictures: /images/generations takes none, so the pictures alone go to /images/edits, without a mask.
        await attach();
        body = (await http<ImagesResponse>(o, `${base}/images/edits`, { headers, signal: ctx.signal, form })).body;
      } else {
        // Sources over 1024 px are box-downscaled first; then an integer nearest-neighbor upscale that fits, centered on a transparent pad.
        const { raster: src, k } = fitSource(r.source);
        const scale = Math.max(1, Math.floor(Math.min(size.width / src.width, size.height / src.height)));
        const fits = src.width * scale <= size.width && src.height * scale <= size.height;
        const pad = fits ? size : undefined;
        const w = src.width * scale;
        const h = src.height * scale;
        box = fits ? { x: (size.width - w) >> 1, y: (size.height - h) >> 1, width: w, height: h } : undefined;
        form.append(gpt ? "image[]" : "image", await ctx.codec.png(src, pad ? { scale, pad } : { scale }), "image.png");
        await attach();
        // Never on GPT Image (see `info`): only another service's model that a host marks `edit: "mask"` gets one.
        if (r.mask && !gpt) form.append("mask", await ctx.codec.maskPng(fitMask(r.mask, k), pad ? { change: "transparent", scale, pad } : { change: "transparent", scale }), "mask.png");
        body = (await http<ImagesResponse>(o, `${base}/images/edits`, { headers, signal: ctx.signal, form })).body;
      }
      return parse(body, r, ctx, prompt, box, size);
    },
  };
  // OpenAI's own text models: a compatible service (baseURL) may have none, so it gets no Enhance button.
  if (!compat) provider.enhance = enhance;
  return provider;

  /** Enhance prompt: one Responses call to a small text model with the words, what they are for and the art they change. */
  async function enhance(r: AiRequest, ctx: AiEnhanceContext) {
    const content: object[] = [{ type: "input_text", text: r.prompt }];
    for (const img of enhancePictures(r)) {
      const { raster, scale } = fitSource(img, 512);
      content.push({ type: "input_image", image_url: `data:image/png;base64,${await ctx.codec.base64(await ctx.codec.png(raster, { scale }))}`, detail: "low" });
    }
    let last: unknown;
    for (const model of ENHANCE_MODELS) {
      try {
        const { body } = await http<ResponsesReply>(conn(ctx.fetch), `${base}/responses`, {
          headers,
          signal: ctx.signal,
          json: {
            model,
            instructions: enhanceInstruction(r, ctx.maxLength),
            input: [{ role: "user", content }],
            reasoning: { effort: "none" },
            max_output_tokens: enhanceTokens(ctx.maxLength),
            store: false,
          },
        });
        const no = responseRefusal(body);
        if (no) throw fail("refused", `${label} wouldn't rewrite these words.`, { detail: no.slice(0, 500), ...named("wontRewrite", label) });
        // Cut off by its length limit: only the whole sentences (or clauses) it got to.
        const cut = body.status === "incomplete";
        const prompt = cut ? wholeWords(responseText(body)) : responseText(body);
        if (!prompt) throw fail("bad-response", cut ? `${label} ran out of room before it finished the words.` : "", { detail: body.status ? `Response ${body.status}` : "No text in the response", ...(cut && named("outOfRoom", label)) });
        return { prompt, cost: tokenCost(body.usage?.total_tokens, `Billed by ${label}`) };
      } catch (e) {
        if ((e as { code?: unknown })?.code !== "unsupported") throw e;
        last = e;
      }
    }
    throw last;
  }

  /** The form fields of one request. GPT Image always answers in base64 and takes its own fields; other models are asked for base64. */
  function fieldsOf(r: AiRequest, size: Size, prompt: string, n: number): Record<string, string | number> {
    const seed = seedOf(r.model);
    const fields: Record<string, string | number> = { model: r.model, prompt, n, size: `${size.width}x${size.height}` };
    if (isGpt(r.model)) {
      fields.quality = typeof r.options?.quality === "string" ? r.options.quality : "medium";
      if (seed.transparent) fields.background = r.background === "transparent" ? "transparent" : "opaque";
      fields.output_format = "png";
      // No `complexity` (low, medium or high; default high): live on 9 December 2026, a masked pixel edit at "low"
      // changed 5% of the art outside the mask and dropped part of a grass strip, while the default changed none.
    } else fields.response_format = "b64_json";
    return fields;
  }

  /**
   * Fill in between: one /images/edits call per new frame, each sent the start frame, the end (an attached
   * picture, else the next frame) and the frame made before it, all scaled and centered like an edit's source.
   */
  async function between(r: AiRequest, ctx: AiRunContext): Promise<AiResult> {
    const [start, next] = r.frames ?? [];
    const end = r.attachments?.[0]?.image ?? next;
    if (!start || !end) throw fail("unsupported", "Fill in between needs the next frame or a picture to end on.", named("fillBetweenNeeds"));
    const seed = seedOf(r.model);
    const size = chooseSize(r.size, seed.flexible);
    const fit = (img: AiRaster) => {
      const { raster } = fitSource(img);
      const scale = Math.max(1, Math.floor(Math.min(size.width / raster.width, size.height / raster.height)));
      const w = raster.width * scale;
      const h = raster.height * scale;
      const fits = w <= size.width && h <= size.height;
      return { raster, scale, fits, box: { x: (size.width - w) >> 1, y: (size.height - h) >> 1, width: w, height: h } };
    };
    const first = fit(start);
    const n = inBetweens(r);
    const images: AiOutputImage[] = [];
    const said: string[] = [];
    let tokens = 0;
    let counted = false;
    let prev: AiRaster | undefined;
    for (let k = 1; k <= n; k++) {
      ctx.progress({ stage: "sending", fraction: (k - 1) / n });
      // A transparent model is sent background "transparent": asking for a backdrop too would contradict it.
      const prompt = betweenPrompt(r, k, n, !!prev, 32_000, !seed.transparent);
      const form = new FormData();
      for (const [name, value] of Object.entries(fieldsOf(r, size, prompt, 1))) form.append(name, String(value));
      for (const [i, img] of [start, end, ...(prev ? [prev] : [])].entries()) {
        const f = fit(img);
        form.append("image[]", await ctx.codec.png(f.raster, f.fits ? { scale: f.scale, pad: size } : { scale: f.scale }), `frame-${i + 1}.png`);
      }
      const body = (await http<ImagesResponse>(conn(ctx.fetch), `${base}/images/edits`, { headers, signal: ctx.signal, form })).body;
      const out = (await parse(body, r, ctx, prompt, first.fits ? first.box : undefined, size)).images[0]!;
      prev = out.image instanceof Blob ? await ctx.codec.decode(out.image) : out.image;
      images.push(out);
      said.push(prompt);
      if (typeof body.usage?.total_tokens === "number") (tokens += body.usage.total_tokens), (counted = true);
    }
    return { images, model: r.model, cost: tokenCost(counted ? tokens : undefined, `Billed by ${label}`), sentPrompt: said[0] };
  }

  async function parse(
    body: ImagesResponse,
    r: AiRequest,
    ctx: AiRunContext,
    sentPrompt: string,
    box: { x: number; y: number; width: number; height: number } | undefined,
    canvas: Size,
  ): Promise<AiResult> {
    ctx.progress({ stage: "receiving" });
    const images = [];
    for (const d of body.data ?? []) {
      if (typeof d?.b64_json !== "string" || !d.b64_json) continue;
      const blob = ctx.codec.blob(d.b64_json, "image/png");
      if (!box) {
        images.push({ image: blob, fit: "resample" as const });
        continue;
      }
      // Crop the content box back out (scaled if the output size differs from the canvas).
      const full = await ctx.codec.decode(blob);
      const sx = full.width / canvas.width;
      const sy = full.height / canvas.height;
      images.push({
        image: ctx.codec.crop(full, Math.round(box.x * sx), Math.round(box.y * sy), Math.round(box.width * sx), Math.round(box.height * sy)),
        fit: "resample" as const,
      });
    }
    if (!images.length) throw fail("bad-response");
    return { images, model: r.model, cost: tokenCost(body.usage?.total_tokens, `Billed by ${label}`), sentPrompt };
  }

  function mapError(body: unknown, init: HttpFailure) {
    const { status, detail } = init;
    const e = (body as { error?: { code?: unknown; type?: unknown; param?: unknown } } | undefined)?.error;
    const code = `${typeof e?.code === "string" ? e.code : ""} ${typeof e?.type === "string" ? e.type : ""}`;
    if (/moderation_blocked|content_policy|safety/.test(code)) return fail("refused", "", init);
    if (/insufficient_quota|billing_hard_limit/.test(code)) return fail("quota", "", init);
    // Before 403: a model a project may not use answers 403 model_not_found, and Enhance prompt then tries the next.
    // The Images API answers a model it doesn't know (a text model, a typo) with 400, param "model".
    if (status === 404 || /model_not_found/.test(code) || (status === 400 && e?.param === "model")) return fail("unsupported", "", init);
    if (status === 403) return /verif/i.test(detail) ? fail("forbidden", `Verify your ${label} organization to use this model, then try again.`, { ...init, ...named("verifyOrganization", label) }) : fail("forbidden", "", init);
    return undefined;
  }
}

interface ImagesResponse {
  data?: { b64_json?: string }[];
  usage?: { total_tokens?: number };
}

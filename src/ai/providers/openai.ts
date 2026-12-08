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
import { betweenPrompt, FILL_BETWEEN, inBetweens, listOr, pixelPrompt, tokenCost } from "../ai-shared.js";
import { withCaptions } from "../ai-captions.js";
import type { AiModelInfo, AiOutputImage, AiProvider, AiRaster, AiReadContext, AiRequest, AiResult, AiRunContext } from "../types.js";
import { chooseSize } from "./openai-util.js";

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
  { label: "Fast", options: { quality: "low" } },
  { label: "Better", options: { quality: "medium" } },
  { label: "Best", options: { quality: "high" } },
] as const;

/** Further `image[]` parts on /images/edits (the mask applies to the first); a create with pictures goes there too. */
const PICTURES: AiModelInfo["attachments"] = {
  max: { create: 4, layer: 4, selection: 4 },
  as: { all: "Reference" },
  note: "Pictures can't be used here.",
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
 * Current GPT Image models, checked 6 December 2026 against
 * developers.openai.com/api/docs/models, /models/{id}, /deprecations and the
 * images reference. 2.6: transparency and custom sizes are not in the
 * reference, so the adapter uses fixed sizes and core keys out the background.
 * gpt-image-2 is deprecated (shutdown 10 February 2027; transparency in preview).
 * gpt-image-1 (23 October 2026), gpt-image-1.5 and gpt-image-1-mini (1 December 2026) are shut down.
 */
const SEEDS: readonly Seed[] = [
  { id: "gpt-image-2.6-sunburst", label: "GPT Image 2.6 Sunburst", transparent: false },
  { id: "gpt-image-2.6-flare", label: "GPT Image 2.6 Flare", transparent: false },
  { id: "gpt-image-2.5-sunburst", label: "GPT Image 2.5 Sunburst", transparent: true, flexible: true },
  { id: "gpt-image-2.5-flare", label: "GPT Image 2.5 Flare", transparent: true, flexible: true },
  { id: "gpt-image-2", label: "GPT Image 2", transparent: false, flexible: true },
];

/** Shut down: never offered even if a list still names them. */
const RETIRED = /^gpt-image-1(\.5|-mini)?$/;

const info = (s: Seed, billed?: string): AiModelInfo => ({
  id: s.id,
  label: s.label,
  description: "General images, converted to pixels.",
  kind: "image",
  edit: isGpt(s.id) ? "mask" : "source",
  transparency: s.transparent ? "native" : "none",
  palette: "hint",
  maxPromptLength: 1000,
  ...(isGpt(s.id) && { maxCount: 4, tiers: TIERS, attachments: PICTURES, actions: [FILL_BETWEEN] }),
  ...(billed && { costHint: `Billed by ${billed}` }),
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

  const list = async ({ signal, fetch }: AiReadContext) =>
    ((await http<{ data?: { id?: unknown }[] }>(conn(fetch), `${base}/models`, { headers, signal })).body.data ?? [])
      .map((m) => m.id)
      .filter((id): id is string => typeof id === "string");

  return {
    async models(ctx) {
      if (opts.models) return opts.models.map((m) => (typeof m === "string" ? info(seedOf(m), billed) : { ...info(seedOf(m.id), billed), ...m }));
      // A compatible service: every model it lists, never OpenAI's own seeds; a failure is reported.
      if (compat) return (await list(ctx)).map((id) => info(seedOf(id)));
      return listOr(async () => {
        const ids = new Set(await list(ctx));
        const known = SEEDS.filter((s) => ids.has(s.id));
        // Newer family members the seed table doesn't know yet (skip dated snapshots).
        const extra = [...ids]
          .filter((id) => isGpt(id) && !/-\d{4}-\d{2}-\d{2}$/.test(id) && !RETIRED.test(id) && !SEEDS.some((s) => s.id === id))
          .sort()
          .map(seedOf);
        const all = [...known, ...extra];
        return (all.length ? all : SEEDS).map((s) => info(s, billed));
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
        if (r.mask) form.append("mask", await ctx.codec.maskPng(fitMask(r.mask, k), pad ? { change: "transparent", scale, pad } : { change: "transparent", scale }), "mask.png");
        body = (await http<ImagesResponse>(o, `${base}/images/edits`, { headers, signal: ctx.signal, form })).body;
      }
      return parse(body, r, ctx, prompt, box, size);
    },
  };

  /** The form fields of one request. GPT Image always answers in base64 and takes its own fields; other models are asked for base64. */
  function fieldsOf(r: AiRequest, size: Size, prompt: string, n: number): Record<string, string | number> {
    const seed = seedOf(r.model);
    const fields: Record<string, string | number> = { model: r.model, prompt, n, size: `${size.width}x${size.height}` };
    if (isGpt(r.model)) {
      fields.quality = typeof r.options?.quality === "string" ? r.options.quality : "medium";
      if (seed.transparent) fields.background = r.background === "transparent" ? "transparent" : "opaque";
      fields.output_format = "png";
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
    if (!start || !end) throw fail("unsupported", "Fill in between needs the next frame or a picture to end on.");
    const size = chooseSize(r.size, seedOf(r.model).flexible);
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
      const prompt = betweenPrompt(r, k, n, !!prev, 32_000);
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
    const e = (body as { error?: { code?: unknown; type?: unknown } } | undefined)?.error;
    const code = `${typeof e?.code === "string" ? e.code : ""} ${typeof e?.type === "string" ? e.type : ""}`;
    if (/moderation_blocked|content_policy|safety/.test(code)) return fail("refused", "", init);
    if (/insufficient_quota|billing_hard_limit/.test(code)) return fail("quota", "", init);
    if (status === 403) return fail("forbidden", /verif/i.test(detail) ? `Verify your ${label} organization to use this model, then try again.` : "", init);
    if (status === 404 || /model_not_found/.test(code)) return fail("unsupported", "", init);
    return undefined;
  }
}

interface ImagesResponse {
  data?: { b64_json?: string }[];
  usage?: { total_tokens?: number };
}

/**
 * OpenAI Images adapter (https://api.openai.com/v1, Bearer auth), or any
 * OpenAI-compatible service through `baseURL`. Raw fetch, no dependencies.
 * General image models: the adapter asks for pixel art in words, and core
 * resamples, snaps and clips. See docs/architecture/ai-providers.md §4.2.
 */
import { fail, http, pixelPrompt, type HttpOptions } from "../ai-http.js";
import type { AiCost, AiModelInfo, AiOptionInfo, AiProvider, AiRequest, AiResult, AiRunContext } from "../types.js";

type Size = { width: number; height: number };

const QUALITY: AiOptionInfo = {
  id: "quality",
  label: "Quality",
  type: "choice",
  default: "medium",
  choices: [
    { value: "low", label: "Low" },
    { value: "medium", label: "Medium" },
    { value: "high", label: "High" },
  ],
  hint: "Higher quality takes longer and uses more tokens.",
};

const FIXED: readonly Size[] = [
  { width: 1024, height: 1024 },
  { width: 1536, height: 1024 },
  { width: 1024, height: 1536 },
];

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

const info = (s: Seed): AiModelInfo => ({
  id: s.id,
  label: s.label,
  description: "General images, converted to pixels.",
  output: "image",
  edit: "mask",
  transparency: s.transparent ? "native" : "none",
  palette: "hint",
  maxCount: 4,
  maxPromptLength: 1000,
  options: [QUALITY],
  costHint: "Billed by OpenAI in tokens",
});

const seedOf = (id: string): Seed =>
  SEEDS.find((s) => s.id === id) ?? { id, label: id.replace(/^gpt-image-/, "GPT Image ").replace(/-/g, " "), transparent: false };

/** The supported size closest in aspect ratio to the target (flexible: about 1024² pixels, sides multiples of 16). */
export function chooseSize(target: Size, flexible = false): Size {
  const want = Math.min(3, Math.max(1 / 3, target.width / target.height));
  if (flexible) {
    const r16 = (n: number) => Math.round(n / 16) * 16;
    return { width: r16(1024 * Math.sqrt(want)), height: r16(1024 / Math.sqrt(want)) };
  }
  let best = FIXED[0]!;
  for (const s of FIXED) if (Math.abs(Math.log(s.width / s.height / want)) < Math.abs(Math.log(best.width / best.height / want))) best = s;
  return best;
}

export function createOpenAiProvider(key: string, opts: { baseURL?: string; fetch?: typeof fetch } = {}): AiProvider {
  const base = (opts.baseURL ?? "https://api.openai.com/v1").replace(/\/+$/, "");
  const label = "OpenAI";
  const headers = { authorization: `Bearer ${key}` };
  const conn = (f: typeof fetch): HttpOptions => ({ fetch: f, key, label, mapError });
  const pageFetch: typeof fetch = opts.fetch ?? ((i, init) => globalThis.fetch(i, init));

  const list = (signal: AbortSignal) => http<{ data?: { id?: unknown }[] }>(conn(pageFetch), `${base}/models`, { headers, signal });

  return {
    async models(signal) {
      let body: { data?: { id?: unknown }[] };
      try {
        body = (await list(signal)).body;
      } catch (e) {
        // A compatible service without a model list still gets the seeds; a bad key is reported.
        if (["auth", "forbidden", "cancelled"].includes((e as { code?: string }).code ?? "")) throw e;
        return SEEDS.map(info);
      }
      const ids = new Set((body.data ?? []).map((m) => m.id).filter((id): id is string => typeof id === "string"));
      const known = SEEDS.filter((s) => ids.has(s.id)).map(info);
      // Newer family members the seed table doesn't know yet (skip dated snapshots).
      const extra = [...ids]
        .filter((id) => /^gpt-image-/.test(id) && !/-\d{4}-\d{2}-\d{2}$/.test(id) && !RETIRED.test(id) && !SEEDS.some((s) => s.id === id))
        .sort()
        .map((id) => info(seedOf(id)));
      const all = [...known, ...extra];
      // A compatible service may list its models differently: offer the seeds and let it decide.
      return all.length ? all : SEEDS.map(info);
    },

    async verify(signal) {
      await list(signal);
      return {};
    },

    async run(r, ctx) {
      if (r.action) throw fail("unsupported", label);
      const seed = seedOf(r.model);
      const size = chooseSize(r.size, seed.flexible);
      const native = seed.transparent;
      const prompt = pixelPrompt(r, !native);
      const quality = typeof r.options?.quality === "string" ? r.options.quality : "medium";
      const n = Math.max(1, Math.min(4, Math.floor(r.count) || 1));
      const sizeText = `${size.width}x${size.height}`;
      const background = native ? (r.background === "transparent" ? "transparent" : "opaque") : undefined;
      const o = conn(ctx.fetch);
      ctx.progress({ stage: "sending" });

      let box: { x: number; y: number; width: number; height: number } | undefined;
      let body: ImagesResponse;
      if (!r.source) {
        body = (
          await http<ImagesResponse>(o, `${base}/images/generations`, {
            headers,
            signal: ctx.signal,
            json: { model: r.model, prompt, n, size: sizeText, quality, ...(background ? { background } : {}), output_format: "png" },
          })
        ).body;
      } else {
        const src = r.source;
        // Integer nearest-neighbor upscale that fits the canvas, centered on a transparent pad.
        const scale = Math.max(1, Math.floor(Math.min(size.width / src.width, size.height / src.height)));
        const fits = src.width * scale <= size.width && src.height * scale <= size.height;
        const pad = fits ? size : undefined;
        const w = src.width * scale;
        const h = src.height * scale;
        box = fits ? { x: (size.width - w) >> 1, y: (size.height - h) >> 1, width: w, height: h } : undefined;
        const form = new FormData();
        form.append("model", r.model);
        form.append("prompt", prompt);
        form.append("n", String(n));
        form.append("size", sizeText);
        form.append("quality", quality);
        if (background) form.append("background", background);
        form.append("output_format", "png");
        form.append("image[]", await ctx.codec.png(src, pad ? { scale, pad } : { scale }), "image.png");
        if (r.mask) form.append("mask", await ctx.codec.maskPng(r.mask, pad ? { change: "transparent", scale, pad } : { change: "transparent", scale }), "mask.png");
        body = (await http<ImagesResponse>(o, `${base}/images/edits`, { headers, signal: ctx.signal, form })).body;
      }
      return parse(body, r, ctx, prompt, box, size);
    },
  };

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
    if (!images.length) throw fail("bad-response", label);
    const total = body.usage?.total_tokens;
    const cost: AiCost =
      typeof total === "number" ? { units: { amount: total, unit: "tokens" }, note: "Billed by OpenAI" } : { note: "Billed by OpenAI" };
    return { images, model: r.model, cost, sentPrompt };
  }

  function mapError(status: number, body: unknown, detail: string, retryAfterMs: number | undefined) {
    const e = (body as { error?: { code?: unknown; type?: unknown } } | undefined)?.error;
    const code = `${typeof e?.code === "string" ? e.code : ""} ${typeof e?.type === "string" ? e.type : ""}`;
    const init = { status, detail, ...(retryAfterMs !== undefined ? { retryAfterMs } : {}) };
    if (/moderation_blocked|content_policy|safety/.test(code)) return fail("refused", label, init);
    if (/insufficient_quota|billing_hard_limit/.test(code)) return fail("quota", label, init);
    if (status === 403) return fail("forbidden", label, init);
    if (status === 404 || /model_not_found/.test(code)) return fail("unsupported", label, init);
    return undefined;
  }
}

interface ImagesResponse {
  data?: { b64_json?: string }[];
  usage?: { total_tokens?: number };
}

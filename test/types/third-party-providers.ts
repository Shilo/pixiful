/**
 * Type test: two third-party providers written only against the public port
 * (`pixiful` types and `pixiful/ai/http`), adapted from the round-2 architecture
 * review's sketches. They must keep compiling: a hosted service behind the
 * host's proxy (auth "host") and a local Stable Diffusion server (auth "none").
 * Never run; `npm run typecheck` covers them.
 */
import { AiError, fail, http, poll, type HttpOptions } from "../../src/ai/http.js";
import type { AiModelInfo, AiOptionInfo, AiOutputImage, AiProvider, AiProviderDefinition, AiRaster, AiRequest, AiRunContext } from "../../src/index.js";

// ── a hosted pixel service, called through the host's own proxy ──

const STYLES = [
  { id: "fast", label: "Fast", min: 16, max: 384 },
  { id: "walk", label: "Walk cycle", min: 48, max: 48, frames: true },
] as const;

const styleModel = (s: (typeof STYLES)[number]): AiModelInfo => ({
  id: s.id,
  label: s.label,
  kind: "pixel",
  edit: "source",
  transparency: "native",
  palette: "enforce",
  limits: { maxWidth: s.max, maxHeight: s.max, minSide: s.min },
  // maxCount defaults to 1.
  ...("frames" in s ? { actions: [{ id: "walk", label: "Walk cycle", input: "none", prompt: "required", output: "frames" }] } : { maxCount: 4 }),
});

export function proxied(proxy: string): AiProviderDefinition {
  return {
    id: "proxied",
    label: "Proxied pixels",
    origin: new URL(proxy).host,
    auth: "host",
    connect: async (): Promise<AiProvider> => ({
      models: () => STYLES.map(styleModel),
      async run(r: AiRequest, ctx: AiRunContext) {
        if (!STYLES.some((s) => s.id === r.model)) throw fail("unsupported");
        const o: HttpOptions = {
          fetch: ctx.fetch,
          mapError: (_body, init) => (init.status === 402 ? fail("quota", "Your proxied pixel credits ran out.", init) : undefined),
        };
        ctx.progress({ stage: "sending" });
        const { body } = await http<{ job?: string; images?: string[] }>(o, proxy, { json: { prompt: r.prompt, model: r.model, ...r.size }, signal: ctx.signal });
        const done = body.job
          ? await poll<{ status?: string; images?: string[] }>({
              signal: ctx.signal,
              read: async () => (await http<{ status?: string; images?: string[] }>(o, `${proxy}/${body.job}`, { signal: ctx.signal })).body,
              settled: (j) => j.status !== "running",
              cancel: () => http(o, `${proxy}/${body.job}`, { method: "DELETE" }),
            })
          : body;
        // `fit` is optional: exact when the image is the target size, else resampled.
        const images: AiOutputImage[] = (done.images ?? []).map((b) => ({ image: ctx.codec.blob(b) }));
        if (!images.length) throw new AiError("bad-response", "");
        return { images };
      },
    }),
  };
}

// ── a local Stable Diffusion server: no key at all ──

export function localDiffusion(base = "http://127.0.0.1:7860"): AiProviderDefinition {
  return {
    id: "local-sd",
    label: "Stable Diffusion (local)",
    origin: new URL(base).host,
    auth: "none",
    connect: async (): Promise<AiProvider> => {
      // models() and verify() get the editor's fetch, so tests can inject one.
      const get = async <T>(path: string, signal: AbortSignal, f: typeof fetch = fetch): Promise<T> => (await http<T>({ fetch: f }, base + path, { signal })).body;
      return {
        async verify(signal, ctx) {
          await get("/sdapi/v1/options", signal, ctx?.fetch);
        },
        async models(signal, ctx) {
          const models = await get<{ title: string; model_name: string }[]>("/sdapi/v1/sd-models", signal, ctx?.fetch);
          const steps: AiOptionInfo = { id: "steps", label: "Steps", type: "number", min: 1, max: 80, step: 1, default: 20 };
          return models.map((m): AiModelInfo => ({ id: m.title, label: m.model_name, kind: "image", edit: "mask", palette: "hint", maxCount: 8, options: [steps], timeoutMs: 600_000 }));
        },
        async run(r: AiRequest, ctx: AiRunContext) {
          const scale = Math.max(1, Math.floor(512 / Math.max(r.size.width, r.size.height)));
          const init = r.source && (await ctx.codec.base64(await ctx.codec.png(r.source, { scale })));
          const { body } = await http<{ images?: string[] }>({ fetch: ctx.fetch }, base + (init ? "/sdapi/v1/img2img" : "/sdapi/v1/txt2img"), {
            json: { prompt: r.prompt, steps: Number(r.options?.steps ?? 20), width: r.size.width * scale, height: r.size.height * scale, ...(init && { init_images: [init] }) },
            signal: ctx.signal,
          });
          return { images: (body.images ?? []).map((b) => ({ image: ctx.codec.blob(b), fit: "resample" as const })) };
        },
      };
    },
  };
}

// The palette strip both sketches needed, from public types alone.
export function strip(colors: readonly string[]): AiRaster {
  const data = new Uint8ClampedArray(colors.length * 4);
  colors.forEach((c, i) => {
    const n = parseInt(c.slice(1), 16);
    data.set([n >> 16, (n >> 8) & 255, n & 255, 255], i * 4);
  });
  return { width: colors.length, height: 1, data };
}

// A model written for a newer Pixiful still type-checks only with known values.
// @ts-expect-error "vector" is not a kind this version knows (the runtime hides such models)
export const future: AiModelInfo = { id: "v", label: "V", kind: "vector", edit: "none" };

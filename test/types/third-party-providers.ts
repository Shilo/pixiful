/**
 * Type test: two third-party providers written only against the public port
 * (`pixiful` types and `pixiful/ai/http`), adapted from the round-2 architecture
 * review's sketches. They must keep compiling: a hosted service behind the
 * host's proxy (auth "host") and a local Stable Diffusion server (auth "none").
 * Also the two examples from public-api.md §9, "Writing a provider", and its
 * "A key your app already holds" example.
 * Never run; `npm run typecheck` covers them.
 */
import { AiError, fail, http, poll, type HttpOptions } from "../../src/ai/http.js";
import { pixelLab } from "../../src/ai/index.js";
import type { AiModelInfo, AiOptionInfo, AiOutputImage, AiProvider, AiProviderDefinition, AiRaster, AiReadContext, AiRequest, AiRunContext } from "../../src/index.js";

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
      // models() and verify() get the editor's fetch and signal, so tests can inject one.
      const get = async <T>(path: string, { signal, fetch }: AiReadContext): Promise<T> => (await http<T>({ fetch }, base + path, { signal })).body;
      return {
        async verify(ctx) {
          await get("/sdapi/v1/options", ctx);
        },
        async models(ctx) {
          const models = await get<{ title: string; model_name: string }[]>("/sdapi/v1/sd-models", ctx);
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

// ── public-api.md §9 "Writing a provider", kept in step with the doc (imports mapped to src) ──

interface Job { id: string; status: "running" | "done" | "failed"; images?: string[] }

export function jobsProvider(api: string, key: string): AiProvider {
  const auth = { authorization: `Bearer ${key}` };
  return {
    models: () => [{ id: "sprite", label: "Sprite", kind: "pixel", edit: "none" }],
    async run(req, ctx) {
      // Always the editor's fetch (ctx.fetch), never the global one: hosts and tests inject it.
      const o: HttpOptions = { fetch: ctx.fetch, key, mapError: (_body, init) => (init.status === 402 ? fail("quota", "", init) : undefined) };
      const { body } = await http<Job>(o, `${api}/jobs`, { headers: auth, json: { prompt: req.prompt }, signal: ctx.signal });
      const job = await poll({
        signal: ctx.signal,
        read: async () => (await http<Job>(o, `${api}/jobs/${body.id}`, { headers: auth, signal: ctx.signal })).body,
        settled: (j) => j.status !== "running",
        cancel: () => http(o, `${api}/jobs/${body.id}`, { method: "DELETE", headers: auth }),
      });
      if (job.status === "failed" || !job.images?.length) throw fail("bad-response");
      return { images: job.images.map((b64) => ({ image: ctx.codec.blob(b64) })) };
    },
  };
}

export function acmePixels(): AiProviderDefinition {
  return {
    id: "acme",
    label: "Acme Pixels",
    origin: "api.acme.example",
    auth: "key",
    key: { label: "API key", getUrl: "https://acme.example/keys" },
    links: { terms: "https://acme.example/terms", privacy: "https://acme.example/privacy" },
    connect: async (key) => {
      const api = "https://api.acme.example/v1";
      const auth = { authorization: `Bearer ${key}` };
      return {
        models: () => [{
          id: "sprite-1", label: "Sprite", kind: "pixel", edit: "source", transparency: "native",
          palette: "hint", limits: { maxWidth: 128, maxHeight: 128 }, costHint: "≈ $0.01 per image",
        }],
        async verify({ signal, fetch }) {
          // Always the editor's fetch, never the global one: hosts and tests inject it.
          const res = await fetch(`${api}/account`, { headers: auth, signal });
          if (res.status === 401) throw new AiError("auth", "Acme didn't accept the key.", { status: 401 });
          return { summary: `${(await res.json()).credits} credits` };
        },
        async run(req, ctx) {
          ctx.progress({ stage: "sending" });
          const res = await ctx.fetch(`${api}/generate`, {
            method: "POST",
            headers: { ...auth, "content-type": "application/json" },
            body: JSON.stringify({
              prompt: req.prompt, width: req.size.width, height: req.size.height,
              image: req.source && (await ctx.codec.base64(await ctx.codec.png(req.source))),
              transparent: req.background === "transparent", colors: req.palette?.colors,
            }),
            signal: ctx.signal,                // Stop, timeout and destroy abort the request
          });
          if (res.status === 402) throw new AiError("quota", "", { status: 402 });            // standard text
          if (res.status === 429) throw new AiError("rate-limit", "", { status: 429 });
          if (!res.ok) throw new AiError(res.status >= 500 ? "unavailable" : "invalid", "", { status: res.status, detail: await res.text() });
          ctx.progress({ stage: "receiving" });
          const out = await res.json();       // { png: base64, seed }
          return {
            images: [{ image: ctx.codec.blob(out.png, "image/png"), fit: "exact", seed: out.seed }],
            cost: { units: { amount: 1, unit: "generations" } },
          };
        },
      };
    },
  };
}

// ── public-api.md "A key your app already holds": a built-in adapter with the host's own key (PixelDoll) ──

declare const getSavedKey: () => string;
const lab = pixelLab();
export const myLab: AiProviderDefinition = {
  id: lab.id, label: lab.label, origin: lab.origin, ...(lab.links && { links: lab.links }),
  auth: "host",
  connect: () => lab.connect(getSavedKey()),
};
export const myLabProviders = () => (getSavedKey() ? [myLab] : []);

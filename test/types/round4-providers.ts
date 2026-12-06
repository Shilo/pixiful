/**
 * Round-4 adapter sketches for services Pixiful does not ship, type-checked
 * against the public port (never run): a host proxy, BYOK with a non-Bearer
 * header, a local keyless server, multipart, binary downloads with
 * `http(…, { as: "blob" })`, and `models(ctx)` / `verify(ctx)`.
 */
import { fail, http, poll, type HttpOptions } from "../../src/ai/http.js";
import type { AiProviderDefinition } from "../../src/index.js";

// 1. Replicate: no CORS -> only through a host proxy (auth "host").
type Pred = { status: string; output?: string | string[]; error?: string; urls: { get: string; cancel: string } };
export const replicate = (proxy: string): AiProviderDefinition => ({
  id: "replicate", label: "Replicate", origin: new URL(proxy).host, auth: "host",
  connect: async () => ({
    models: () => [{ id: "black-forest-labs/flux-schnell", label: "Flux schnell", kind: "image", edit: "none", maxCount: 4, timeoutMs: 600_000 }],
    async run(r, ctx) {
      const o: HttpOptions = { fetch: ctx.fetch }, via = (u: string) => u.replace("https://api.replicate.com", proxy);
      const p0 = (await http<Pred>(o, `${proxy}/v1/models/${r.model}/predictions`, { headers: { prefer: "wait=30" }, json: { input: { prompt: r.prompt, num_outputs: r.count } }, signal: ctx.signal })).body;
      const p = p0.status === "succeeded" ? p0 : await poll<Pred>({ signal: ctx.signal, read: async () => (await http<Pred>(o, via(p0.urls.get), { signal: ctx.signal })).body,
        settled: (j) => ["succeeded", "failed", "canceled"].includes(j.status), tick: (j) => ctx.progress({ stage: j.status === "starting" ? "queued" : "running" }),
        cancel: () => http(o, via(p0.urls.cancel), { method: "POST" }) });
      if (p.status !== "succeeded") throw fail("bad-response", "", { detail: p.error ?? p.status });
      return { images: await Promise.all([p.output ?? []].flat().map(async (u) => ({ image: (await http(o, u, { as: "blob", signal: ctx.signal })).body, fit: "resample" as const }))) };
    },
  }),
});

// 2. fal.ai queue, BYOK with fal's `Key <token>` header (redacted like Bearer).
type Q = { status_url: string; response_url: string; cancel_url: string };
export const fal = (): AiProviderDefinition => ({
  id: "fal", label: "fal", origin: "queue.fal.run", auth: "key",
  connect: async (key) => ({
    models: () => [{ id: "fal-ai/flux/schnell", label: "Flux schnell", kind: "image", edit: "none", maxCount: 4, timeoutMs: 600_000 }],
    async run(r, ctx) {
      const h = { authorization: `Key ${key}` }, o: HttpOptions = { fetch: ctx.fetch, key };
      const q = (await http<Q>(o, `https://queue.fal.run/${r.model}`, { headers: h, json: { prompt: r.prompt, num_images: r.count, ...r.options }, signal: ctx.signal })).body;
      await poll<{ status: string; queue_position?: number }>({ signal: ctx.signal, first: 500, read: async () => (await http<{ status: string; queue_position?: number }>(o, q.status_url, { headers: h, signal: ctx.signal })).body,
        settled: (s) => s.status === "COMPLETED", cancel: () => http(o, q.cancel_url, { method: "PUT", headers: h }),
        tick: (s) => ctx.progress(s.status === "IN_QUEUE" ? { stage: "queued", ...(s.queue_position !== undefined && { queuePosition: s.queue_position + 1 }) } : { stage: "running" }) });
      const out = (await http<{ images: { url: string }[]; seed?: number }>(o, q.response_url, { headers: h, signal: ctx.signal })).body;
      return { images: await Promise.all(out.images.map(async (i) => ({ image: (await http(o, i.url, { as: "blob", signal: ctx.signal })).body, seed: out.seed }))) };
    },
  }),
});

// 3. Local ComfyUI, auth "none". Needs --enable-cors-header and Chrome's loopback-network permission.
export const comfy = (base = "http://127.0.0.1:8188", graph: (prompt: string, seed: number) => object): AiProviderDefinition => ({
  id: "comfyui", label: "ComfyUI (this computer)", origin: new URL(base).host, auth: "none",
  connect: async () => ({
    models: () => [{ id: "default", label: "My workflow", kind: "image", edit: "none", timeoutMs: 600_000 }],
    async run(r, ctx) {
      const o: HttpOptions = { fetch: ctx.fetch };
      const { prompt_id: id } = (await http<{ prompt_id: string }>(o, `${base}/prompt`, { json: { prompt: graph(r.prompt, Math.floor(Math.random() * 2 ** 31)) }, signal: ctx.signal })).body;
      type H = Record<string, { outputs: Record<string, { images?: { filename: string; subfolder: string; type: string }[] }> }>;
      const hist = await poll<H>({ signal: ctx.signal, first: 500, max: 2000, read: async () => (await http<H>(o, `${base}/history/${id}`, { signal: ctx.signal })).body,
        settled: (j) => !!j[id], tick: () => ctx.progress({ stage: "running" }), cancel: () => http(o, `${base}/queue`, { json: { delete: [id] } }).then(() => http(o, `${base}/interrupt`, { method: "POST" })) });
      const files = Object.values(hist[id]!.outputs).flatMap((n) => n.images ?? []);
      return { images: await Promise.all(files.map(async (f) => ({ image: (await http(o, `${base}/view?${new URLSearchParams(f)}`, { as: "blob", signal: ctx.signal })).body, fit: "resample" as const }))) };
    },
  }),
});

// 4. Retro Diffusion, BYOK; blocked by its CORS allowlist on pixiful.app today.
export const retro = (): AiProviderDefinition => ({
  id: "retro-diffusion", label: "Retro Diffusion", origin: "api.retrodiffusion.ai", auth: "key",
  connect: async (key) => {
    const o = (f: typeof fetch): HttpOptions => ({ fetch: f, key }), h = { "x-rd-token": key };
    return {
      models: () => [{ id: "rd_fast__default", label: "RD Fast", kind: "pixel", edit: "source", transparency: "native", limits: { maxWidth: 384, maxHeight: 384, minSide: 16 }, maxCount: 4 }],
      async verify({ signal, fetch }) { const b = (await http<{ balance: number }>(o(fetch), "https://api.retrodiffusion.ai/v1/inferences/credits", { headers: h, signal })).body; return { summary: `$${b.balance} balance` }; },
      async run(r, ctx) {
        const input_image = r.source && (await ctx.codec.base64(await ctx.codec.png(r.source)));
        const b = (await http<{ base64_images: string[]; balance_cost: number }>(o(ctx.fetch), "https://api.retrodiffusion.ai/v1/inferences", { headers: h, signal: ctx.signal,
          json: { prompt: r.prompt, prompt_style: r.model, width: r.size.width, height: r.size.height, num_images: r.count, remove_bg: r.background === "transparent", ...(input_image && { input_image }) } })).body;
        return { images: b.base64_images.map((s) => ({ image: ctx.codec.blob(s, "image/png") })), cost: { usd: b.balance_cost } };
      },
    };
  },
});

// 5. Stability v2beta, BYOK (preflight passes). Multipart in, JSON out with accept: application/json.
export const stability = (): AiProviderDefinition => ({
  id: "stability", label: "Stability AI", origin: "api.stability.ai", auth: "key",
  connect: async (key) => ({
    models: () => [{ id: "core", label: "Stable Image Core", kind: "image", edit: "none", options: [{ id: "negative_prompt", label: "Avoid", type: "text" }] }],
    async run(r, ctx) {
      const form = new FormData();
      for (const [k, v] of Object.entries({ prompt: r.prompt, aspect_ratio: "1:1", output_format: "png", ...r.options })) form.append(k, String(v));
      const { body } = await http<{ image: string; finish_reason: string; seed: number }>({ fetch: ctx.fetch, key }, `https://api.stability.ai/v2beta/stable-image/generate/${r.model}`,
        { headers: { authorization: `Bearer ${key}`, accept: "application/json" }, form, signal: ctx.signal });
      if (body.finish_reason === "CONTENT_FILTERED") throw fail("refused");
      return { images: [{ image: ctx.codec.blob(body.image, "image/png"), fit: "resample", seed: body.seed }] };
    },
  }),
});

// 6. Black Forest Labs: API and delivery URLs have no CORS (docs.bfl.ai) -> host proxy that also downloads.
export const bfl = (proxy: string): AiProviderDefinition => ({
  id: "bfl", label: "FLUX", origin: new URL(proxy).host, auth: "host",
  connect: async () => ({
    models: () => [{ id: "flux-pro-1.1", label: "FLUX 1.1 [pro]", kind: "image", edit: "none", timeoutMs: 600_000 }],
    async run(r, ctx) {
      const o: HttpOptions = { fetch: ctx.fetch };
      const { polling_url } = (await http<{ polling_url: string }>(o, `${proxy}/v1/${r.model}`, { json: { prompt: r.prompt, width: 1024, height: 1024 }, signal: ctx.signal })).body;
      const j = await poll<{ status: string; result?: { sample: string } }>({ signal: ctx.signal, first: 500, read: async () => (await http<{ status: string; result?: { sample: string } }>(o, `${proxy}/poll?u=${encodeURIComponent(polling_url)}`, { signal: ctx.signal })).body,
        settled: (s) => s.status !== "Pending", tick: () => ctx.progress({ stage: "running" }), cancel: async () => {} /* no cancel endpoint found */ });
      if (j.status !== "Ready" || !j.result) throw fail(/moderated/i.test(j.status) ? "refused" : "bad-response", "", { detail: j.status });
      return { images: [{ image: (await http(o, `${proxy}/fetch?u=${encodeURIComponent(j.result.sample)}`, { as: "blob", signal: ctx.signal })).body, fit: "resample" }] };
    },
  }),
});

// 7. OpenRouter Images API, BYOK (CORS *). openAi({ baseURL }) can't do this: it targets the OpenAI Images API
// paths, and OpenRouter's GET /models lists every chat model.
export const openRouter = (): AiProviderDefinition => ({
  id: "openrouter", label: "OpenRouter", origin: "openrouter.ai", auth: "key",
  connect: async (key) => {
    const o = (f: typeof fetch): HttpOptions => ({ fetch: f, key }), headers = { authorization: `Bearer ${key}` };
    return {
      async models({ signal, fetch }) {
        const { body } = await http<{ data: { id: string; name: string }[] }>(o(fetch), "https://openrouter.ai/api/v1/images/models", { headers, signal });
        return body.data.map((m) => ({ id: m.id, label: m.name, kind: "image" as const, edit: "none" as const }));
      },
      async run(r, ctx) {
        const { body } = await http<{ data: { b64_json: string }[] }>(o(ctx.fetch), "https://openrouter.ai/api/v1/images", { headers, json: { model: r.model, prompt: r.prompt, aspect_ratio: "1:1" }, signal: ctx.signal });
        return { images: body.data.map((d) => ({ image: ctx.codec.blob(d.b64_json, "image/png"), fit: "resample" as const })) };
      },
    };
  },
});

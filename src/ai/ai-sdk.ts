/**
 * Entry `pixiful/ai/ai-sdk`: turns any AI SDK image model (spec v2–v4) into a
 * Pixiful provider. Structural only: it never imports the SDK, so nothing
 * else pays for it. The key stays in the host's SDK instance (auth "host").
 * See docs/architecture/ai-providers.md §4.4.
 */
import { AiError, redact } from "./ai-error.js";
import type { AiModelInfo, AiProviderDefinition, AiWarning } from "./types.js";

export interface AiSdkFile {
  type: "file";
  mediaType: string;
  data: Uint8Array;
}

/** Wide enough that every spec version's call options are assignable to it. */
export interface AiSdkCallOptions {
  prompt: string | undefined;
  n: number;
  size: `${number}x${number}` | undefined;
  aspectRatio: `${number}:${number}` | undefined;
  seed: number | undefined;
  /** v3+: `AiSdkFile`s. */
  files?: readonly unknown[] | undefined;
  mask?: unknown;
  providerOptions: Record<string, Record<string, unknown>>;
  abortSignal?: AbortSignal;
  headers?: Record<string, string | undefined>;
}

/** The parts of `ImageModelV2`–`V4` the bridge uses. */
export interface AiSdkImageModelLike {
  readonly specificationVersion: "v2" | "v3" | "v4";
  readonly provider: string;
  readonly modelId: string;
  readonly maxImagesPerCall?: unknown;
  doGenerate(options: AiSdkCallOptions): PromiseLike<{
    images: string[] | Uint8Array[];
    warnings: readonly unknown[];
    usage?: { totalTokens?: number | undefined } | undefined;
  }>;
}

export interface AiSdkBridgeInfo {
  id: string;
  label: string;
  /** Shown before the first send. Default: the SDK provider name. */
  origin?: string;
  model?: Partial<AiModelInfo>;
  /** Opt in only when the host knows the model's mask convention. */
  mask?: "transparent" | "white";
  providerOptions?: Record<string, Record<string, unknown>>;
}

const STATUS: Record<number, "auth" | "forbidden" | "rate-limit" | "invalid"> = { 401: "auth", 403: "forbidden", 429: "rate-limit", 400: "invalid", 422: "invalid" };

function warning(w: unknown): AiWarning {
  const o = (w ?? {}) as { type?: unknown; message?: unknown; details?: unknown; feature?: unknown; setting?: unknown };
  const what = o.feature ?? o.setting;
  const message = typeof o.message === "string" ? o.message : typeof o.details === "string" ? o.details : what ? `${String(what)} isn't supported by this model.` : "The model returned a warning.";
  return { code: typeof o.type === "string" ? o.type : "warning", message };
}

export function fromAiSdkImageModel(model: AiSdkImageModelLike, info: AiSdkBridgeInfo): AiProviderDefinition {
  const v = model.specificationVersion as string;
  if (v !== "v2" && v !== "v3" && v !== "v4") throw new Error(`This AI SDK image model uses spec ${v}. Update Pixiful.`);
  const edit = v === "v2" || info.model?.edit === "none" ? "none" : info.mask ? "mask" : "source";
  const modelInfo: AiModelInfo = {
    output: "image", transparency: "none", palette: "hint",
    maxCount: typeof model.maxImagesPerCall === "number" ? model.maxImagesPerCall : 1,
    ...info.model, id: info.model?.id ?? model.modelId, label: info.model?.label ?? info.label, edit,
  };
  return {
    id: info.id,
    label: info.label,
    origin: info.origin ?? model.provider,
    auth: "host",
    connect: async () => ({
      models: () => [modelInfo],
      async run(req, ctx) {
        const { width: w, height: h } = req.size;
        const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
        const g = gcd(w, h);
        const scale = Math.max(1, Math.floor(1024 / Math.max(w, h)));
        const file = async (b: Blob): Promise<AiSdkFile> => ({ type: "file", mediaType: "image/png", data: new Uint8Array(await b.arrayBuffer()) });
        const files = v !== "v2" && req.source ? [await file(await ctx.codec.png(req.source, { scale }))] : undefined;
        const mask = files && info.mask && req.mask ? await file(await ctx.codec.maskPng(req.mask, { change: info.mask, scale })) : undefined;
        ctx.progress({ stage: "sending" });
        let res;
        try {
          res = await model.doGenerate({
            prompt: req.prompt,
            n: req.count,
            size: info.model?.limits ? `${w}x${h}` : undefined,
            aspectRatio: info.model?.limits ? undefined : `${w / g}:${h / g}`,
            seed: req.seed,
            ...(files && { files }),
            ...(mask && { mask }),
            providerOptions: info.providerOptions ?? {},
            abortSignal: ctx.signal,
          });
        } catch (e) {
          const status = (e as { statusCode?: unknown })?.statusCode;
          const code = typeof status === "number" ? (STATUS[status] ?? (status >= 500 ? "unavailable" : undefined)) : undefined;
          if (!code) throw e;
          throw new AiError(code, `${info.label} could not make the image.`, { status: status as number, detail: redact(String((e as Error).message ?? e)) });
        }
        if (!res.images.length) throw new AiError("bad-response", `${info.label} didn't return an image.`);
        const total = res.usage?.totalTokens;
        return {
          images: res.images.map((img) => ({ image: typeof img === "string" ? ctx.codec.blob(img) : new Blob([img as Uint8Array<ArrayBuffer>]), fit: "resample" as const })),
          warnings: res.warnings.map(warning),
          ...(total !== undefined && { cost: { units: { amount: total, unit: "tokens" } } }),
        };
      },
    }),
  };
}

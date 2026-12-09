/**
 * Entry `pixiful/ai/ai-sdk`: turns any AI SDK image model (spec v2–v4) into a
 * Pixiful provider. Structural only: it never imports the SDK, so nothing
 * else pays for it. The key stays in the host's SDK instance (auth "host"),
 * or the user pastes their own and a model factory builds the model (auth "key").
 * See docs/architecture/ai-providers.md §4.4.
 */
import { AiError, withKey } from "./ai-error.js";
import { chooseRatio, fitMask, fitSource } from "./ai-image.js";
import type { AiErrorCode, AiModelInfo, AiKeylessProviderDefinition, AiKeyProviderDefinition, AiProvider, AiProviderDefinition, AiWarning } from "./types.js";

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
  /**
   * The `size` to send for a target (document pixels), for models that take exact sizes. Without
   * it the bridge sends the nearest common `aspectRatio` (1:1, 3:2, 16:9 …), never the raw size.
   */
  size?: (target: { readonly width: number; readonly height: number }) => `${number}x${number}`;
  /** Opt in only when the host knows the model's mask convention. */
  mask?: "transparent" | "white";
  providerOptions?: Record<string, Record<string, unknown>>;
}

const STATUS: Record<number, AiErrorCode> = {
  400: "invalid", 401: "auth", 402: "quota", 403: "forbidden", 404: "unsupported", 413: "too-large", 422: "invalid", 429: "rate-limit",
};

function warning(w: unknown): AiWarning {
  const o = (w ?? {}) as { type?: unknown; message?: unknown; details?: unknown; feature?: unknown; setting?: unknown };
  const what = o.feature ?? o.setting;
  // The SDK's own sentence is passed on as it is; only the two sentences written here have a catalog message.
  const own = typeof o.message === "string" ? o.message : typeof o.details === "string" ? o.details : undefined;
  const message = own ?? (what ? `${String(what)} isn't supported by this model.` : "The model returned a warning.");
  const warning = { code: typeof o.type === "string" ? o.type : "warning", message };
  return own !== undefined ? warning : what ? withKey(warning, "aiCore.warning.notSupported", { feature: String(what) }) : withKey(warning, "aiCore.warning.generic");
}

/** The BYOK form: the user's key builds the model, so the definition must say where requests go. */
export interface AiSdkKeyInfo extends AiSdkBridgeInfo {
  /** Shown before the first send, for example "fal.run". */
  origin: string;
  key?: AiKeyProviderDefinition["key"];
  links?: AiProviderDefinition["links"];
}

/**
 * A Pixiful provider definition for an AI SDK image model. Given the model, the key stays in the
 * host's SDK instance (auth "host"). Given `(key) => model`, the user pastes their own key and the
 * model is built from it when the provider connects (auth "key"). A spec version this bridge doesn't
 * know fails at connect as "unsupported", so only this provider is affected.
 */
export function fromAiSdkImageModel(model: (key: string) => AiSdkImageModelLike, info: AiSdkKeyInfo): AiKeyProviderDefinition;
export function fromAiSdkImageModel(model: AiSdkImageModelLike, info: AiSdkBridgeInfo): AiKeylessProviderDefinition;
export function fromAiSdkImageModel(source: AiSdkImageModelLike | ((key: string) => AiSdkImageModelLike), info: AiSdkBridgeInfo & Partial<AiSdkKeyInfo>): AiProviderDefinition {
  const keyed = typeof source === "function";
  const provider = (model: AiSdkImageModelLike): AiProvider => {
    const v = model.specificationVersion as string;
    if (v !== "v2" && v !== "v3" && v !== "v4") throw new AiError("unsupported", `This AI SDK image model uses spec ${v}. Update Pixiful.`, { key: "aiCoreError.sdkSpec", vars: { version: v } });
    const edit = v === "v2" || info.model?.edit === "none" ? "none" : info.mask ? "mask" : "source";
    const modelInfo: AiModelInfo = {
      kind: "image", palette: "hint",
      maxCount: typeof model.maxImagesPerCall === "number" ? model.maxImagesPerCall : 1,
      ...info.model, id: info.model?.id ?? model.modelId, label: info.model?.label ?? info.label, edit,
    };
    return {
      models: () => [modelInfo],
      async run(req, ctx) {
        const { width: w, height: h } = req.size;
        const file = async (b: Blob): Promise<AiSdkFile> => ({ type: "file", mediaType: "image/png", data: new Uint8Array(await b.arrayBuffer()) });
        // Longest side at most 1024: box-downscaled when larger, else an integer nearest-neighbor upscale.
        const src = req.source && fitSource(req.source);
        const files = v !== "v2" && src ? [await file(await ctx.codec.png(src.raster, { scale: src.scale }))] : undefined;
        const mask = src && files && info.mask && req.mask ? await file(await ctx.codec.maskPng(fitMask(req.mask, src.k), { change: info.mask, scale: src.scale })) : undefined;
        ctx.progress({ stage: "sending" });
        let res;
        try {
          res = await model.doGenerate({
            prompt: req.prompt,
            n: req.count,
            size: info.size?.({ width: w, height: h }),
            aspectRatio: info.size ? undefined : (chooseRatio(w, h) as `${number}:${number}`),
            seed: undefined,
            ...(files && { files }),
            ...(mask && { mask }),
            providerOptions: info.providerOptions ?? {},
            abortSignal: ctx.signal,
          });
        } catch (e) {
          const status = (e as { statusCode?: unknown })?.statusCode;
          const code = typeof status === "number" ? (STATUS[status] ?? (status >= 500 ? "unavailable" : undefined)) : undefined;
          if (!code) throw e;
          // The runtime redacts (and clips) every detail before anyone sees it.
          throw new AiError(code, "", { status: status as number, detail: String((e as Error).message ?? e) });
        }
        if (!res.images.length) throw new AiError("bad-response", "");
        const total = res.usage?.totalTokens;
        return {
          images: res.images.map((img) => ({ image: typeof img === "string" ? ctx.codec.blob(img) : new Blob([img as Uint8Array<ArrayBuffer>]) })),
          warnings: res.warnings.map(warning),
          ...(total !== undefined && { cost: { units: { amount: total, unit: "tokens" } } }),
        };
      },
    };
  };
  return {
    id: info.id,
    label: info.label,
    origin: info.origin ?? (keyed ? info.id : source.provider),
    ...(keyed ? { auth: "key", key: info.key, links: info.links } : { auth: "host" }),
    connect: async (key) => provider(keyed ? source(key!) : source),
  } as AiProviderDefinition;
}

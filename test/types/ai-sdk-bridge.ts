/**
 * Compile-time test (`npm run typecheck`): real AI SDK image models must be
 * assignable to the bridge's structural mirror.
 *
 * The declarations below are copied from @ai-sdk/provider 4.0.40
 * (dist/index.d.ts: ImageModelV2, ImageModelV3, ImageModelV4 and the types they
 * use), Copyright Vercel, Inc., Apache-2.0. They are local so Pixiful needs no
 * new dependency. When the SDK adds a spec version, copy its shape here.
 */
import { fromAiSdkImageModel, type AiSdkImageModelLike } from "../../src/ai/ai-sdk.js";

type JSONValue = null | string | number | boolean | Readonly<JSONObject> | readonly JSONValue[];
type JSONObject = { [key: string]: JSONValue | undefined };
type JSONArray = JSONValue[];
type SharedV2ProviderOptions = Record<string, Record<string, JSONValue>>;
type SharedV3ProviderOptions = Record<string, JSONObject>;
type SharedV3ProviderMetadata = Record<string, JSONObject>;
type SharedV3Warning =
  | { type: "unsupported"; feature: string; details?: string }
  | { type: "compatibility"; feature: string; details?: string }
  | { type: "other"; message: string };
type GetMaxImagesPerCallFunction = (options: { modelId: string }) => PromiseLike<number | undefined> | number | undefined;
type ProviderMetadata = Record<string, { images: JSONArray } & JSONValue>;
type Response = { timestamp: Date; modelId: string; headers: Record<string, string> | undefined };
type Usage = { inputTokens: number | undefined; outputTokens: number | undefined; totalTokens: number | undefined };

// ── v2 ──
type ImageModelV2CallOptions = {
  prompt: string;
  n: number;
  size: `${number}x${number}` | undefined;
  aspectRatio: `${number}:${number}` | undefined;
  seed: number | undefined;
  providerOptions: SharedV2ProviderOptions;
  abortSignal?: AbortSignal;
  headers?: Record<string, string | undefined>;
};
type ImageModelV2CallWarning = { type: "unsupported-setting"; setting: keyof ImageModelV2CallOptions; details?: string } | { type: "other"; message: string };
type ImageModelV2 = {
  readonly specificationVersion: "v2";
  readonly provider: string;
  readonly modelId: string;
  readonly maxImagesPerCall: number | undefined | GetMaxImagesPerCallFunction;
  doGenerate(options: ImageModelV2CallOptions): PromiseLike<{
    images: Array<string> | Array<Uint8Array>;
    warnings: Array<ImageModelV2CallWarning>;
    providerMetadata?: ProviderMetadata;
    response: Response;
  }>;
};

// ── v3 (v4 call options and files are identical) ──
type ImageModelV3File =
  | { type: "file"; mediaType: string; data: string | Uint8Array; providerOptions?: SharedV3ProviderMetadata }
  | { type: "url"; url: string; providerOptions?: SharedV3ProviderMetadata };
type ImageModelV3CallOptions = {
  prompt: string | undefined;
  n: number;
  size: `${number}x${number}` | undefined;
  aspectRatio: `${number}:${number}` | undefined;
  seed: number | undefined;
  files: ImageModelV3File[] | undefined;
  mask: ImageModelV3File | undefined;
  providerOptions: SharedV3ProviderOptions;
  abortSignal?: AbortSignal;
  headers?: Record<string, string | undefined>;
};
type ImageModelV3 = {
  readonly specificationVersion: "v3";
  readonly provider: string;
  readonly modelId: string;
  readonly maxImagesPerCall: number | undefined | GetMaxImagesPerCallFunction;
  doGenerate(options: ImageModelV3CallOptions): PromiseLike<{
    images: Array<string> | Array<Uint8Array>;
    warnings: Array<SharedV3Warning>;
    providerMetadata?: ProviderMetadata;
    response: Response;
    usage?: Usage;
  }>;
};

// ── v4 ──
type ImageModelV4Result = {
  images: Array<string> | Array<Uint8Array>;
  isRetryable?: boolean;
  warnings: Array<SharedV3Warning>;
  providerMetadata?: ProviderMetadata;
  response: Response;
  usage?: Usage;
};
type ImageModelV4 = {
  readonly specificationVersion: "v4";
  readonly provider: string;
  readonly modelId: string;
  readonly maxImagesPerCall: number | undefined | GetMaxImagesPerCallFunction;
  readonly supportsFileInputs?: PromiseLike<boolean | undefined> | boolean;
  readonly supportsMaskInputs?: PromiseLike<boolean | undefined> | boolean;
  doGenerate(options: ImageModelV3CallOptions): PromiseLike<ImageModelV4Result>;
};

declare const v2: ImageModelV2;
declare const v3: ImageModelV3;
declare const v4: ImageModelV4;

export const mirrors: AiSdkImageModelLike[] = [v2, v3, v4];
export const bridged = () => [fromAiSdkImageModel(v2, { id: "v2", label: "V2" }), fromAiSdkImageModel(v3, { id: "v3", label: "V3", mask: "transparent" }), fromAiSdkImageModel(v4, { id: "v4", label: "V4" })];

// BYOK: the user's key builds the model (for example `(key) => createFal({ apiKey: key }).image(id)`); origin is required.
declare const createModel: (o: { apiKey: string }) => ImageModelV3;
export const byok = () => fromAiSdkImageModel((key) => createModel({ apiKey: key }), { id: "fal", label: "fal", origin: "fal.run", key: { getUrl: "https://fal.ai/dashboard/keys" } });
// @ts-expect-error the key form must say where requests go
export const byokWithoutOrigin = () => fromAiSdkImageModel((key) => createModel({ apiKey: key }), { id: "fal", label: "fal" });

// A future spec version must not compile silently.
declare const v5: Omit<ImageModelV4, "specificationVersion"> & { readonly specificationVersion: "v5" };
// @ts-expect-error spec v5 is not supported yet
export const unknownVersion: AiSdkImageModelLike = v5;

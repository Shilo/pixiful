import type { AiModelInfo, AiKeylessProviderDefinition, AiKeyProviderDefinition, AiProviderDefinition } from "./types.js";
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
        usage?: {
            totalTokens?: number | undefined;
        } | undefined;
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
    size?: (target: {
        readonly width: number;
        readonly height: number;
    }) => `${number}x${number}`;
    /** Opt in only when the host knows the model's mask convention. */
    mask?: "transparent" | "white";
    providerOptions?: Record<string, Record<string, unknown>>;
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
export declare function fromAiSdkImageModel(model: (key: string) => AiSdkImageModelLike, info: AiSdkKeyInfo): AiKeyProviderDefinition;
export declare function fromAiSdkImageModel(model: AiSdkImageModelLike, info: AiSdkBridgeInfo): AiKeylessProviderDefinition;

/**
 * Entry `pixiful/ai`: definitions of the built-in providers. Tiny on purpose:
 * each `connect` imports its adapter only when the user first uses it, and
 * makes no network request. See docs/architecture/ai-implementation-contracts.md.
 */
import { AiError, baseUrl } from "./ai-error.js";
import type { OpenAiOptions } from "./providers/openai.js";
import type { AiProvider, AiProviderDefinition } from "./types.js";

export { AiError, isAiError } from "./ai-error.js";
export type * from "./types.js";

/** The origin shown before the first send; refuses a base URL that would send the key in clear text. */
const host = (url: string | undefined, fallback: string) => (url ? new URL(baseUrl(url)).host : fallback);

const need = (key: string | null, label: string): string => {
  if (!key) throw new AiError("auth", `${label} needs a key.`);
  return key;
};

export function pixelLab(opts: { baseURL?: string } = {}): AiProviderDefinition {
  return {
    id: "pixellab",
    label: "PixelLab",
    origin: host(opts.baseURL, "api.pixellab.ai"),
    auth: "key",
    key: { label: "API key", getUrl: "https://www.pixellab.ai/account" },
    links: { terms: "https://www.pixellab.ai/termsofservice", privacy: "https://www.pixellab.ai/privacypolicy", console: "https://www.pixellab.ai/account" },
    tagline: "Made for pixel art",
    notice: ["PixelLab may keep a copy in your PixelLab account, and Pixel art Pro Flash and Pro may save results to your PixelLab gallery."],
    connect: async (key): Promise<AiProvider> => (await import("./providers/pixellab.js")).createPixelLabProvider(need(key, "PixelLab"), opts),
  };
}

/**
 * OpenAI, or any OpenAI-compatible service through `baseURL` (https, or http on localhost): then
 * every model GET /models lists is offered (or the `models` given), never OpenAI's own list.
 */
export function openAi(opts: { baseURL?: string; id?: string; label?: string; models?: OpenAiOptions["models"] } = {}): AiProviderDefinition {
  // A compatible service is named by its host unless the app names it.
  const label = opts.label ?? host(opts.baseURL, "OpenAI");
  return {
    id: opts.id ?? "openai",
    label,
    origin: host(opts.baseURL, "api.openai.com"),
    auth: "key",
    key: opts.baseURL ? { label: "API key" } : { label: "API key", getUrl: "https://platform.openai.com/api-keys", format: /^sk-[\w-]{20,}$/ },
    ...(opts.baseURL
      ? {}
      : { links: { terms: "https://openai.com/policies/services-agreement/", privacy: "https://openai.com/policies/privacy-policy/", console: "https://platform.openai.com/usage" } }),
    tagline: "General images, converted to pixels",
    notice: opts.baseURL ? [] : ["OpenAI may keep requests for a limited time to check for abuse."],
    connect: async (key) =>
      (await import("./providers/openai.js")).createOpenAiProvider(need(key, label), {
        label,
        ...(opts.baseURL && { baseURL: opts.baseURL }),
        ...(opts.models && { models: opts.models }),
      }),
  };
}

export function gemini(opts: { baseURL?: string } = {}): AiProviderDefinition {
  return {
    id: "gemini",
    label: "Gemini",
    origin: host(opts.baseURL, "generativelanguage.googleapis.com"),
    auth: "key",
    key: { label: "API key", getUrl: "https://aistudio.google.com/apikey" },
    links: { terms: "https://ai.google.dev/gemini-api/terms", privacy: "https://policies.google.com/privacy", console: "https://aistudio.google.com/" },
    tagline: "General images, converted to pixels",
    notice: [
      "Google adds an invisible SynthID watermark to generated images. On the free tier, Google may use what you send to improve its products.",
    ],
    connect: async (key) => (await import("./providers/gemini.js")).createGeminiProvider(need(key, "Gemini"), opts),
  };
}

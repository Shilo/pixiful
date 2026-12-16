/**
 * Entry `pixiful/ai`: definitions of the built-in providers. Tiny on purpose:
 * each `connect` imports its adapter only when the user first uses it, and
 * makes no network request. See docs/architecture/ai-implementation-contracts.md.
 */
import { baseUrl } from "./ai-error.js";
import type { OpenAiOptions } from "./providers/openai.js";
import type { AiProvider, AiProviderDefinition } from "./types.js";

export { AiError, isAiError } from "./ai-error.js";
export type * from "./types.js";

/** The origin shown before the first send; refuses a base URL that would send the key in clear text. */
const host = (url: string | undefined, fallback: string) => (url ? new URL(baseUrl(url)).host : fallback);

export function pixelLab(opts: { baseURL?: string } = {}): AiProviderDefinition {
  return {
    id: "pixellab",
    label: "PixelLab",
    origin: host(opts.baseURL, "api.pixellab.ai"),
    auth: "key",
    key: { label: "API key", getUrl: "https://www.pixellab.ai/account", keys: { label: "aiProviderPixellab.definition.keyLabel" } },
    links: { terms: "https://www.pixellab.ai/termsofservice", privacy: "https://www.pixellab.ai/privacypolicy", console: "https://www.pixellab.ai/account" },
    tagline: "Made for pixel art",
    // The first model's price (Fast), which the first run after setup uses.
    costHint: "≈ $0.006–0.02 per image",
    notice: ["Results may also appear in your PixelLab gallery."],
    // The same words in the editor's catalogs (src/locales): the editor shows them in its language.
    keys: { tagline: "aiProviderPixellab.definition.tagline", costHint: "aiProviderPixellab.definition.costHint" },
    noticeKeys: ["aiProviderPixellab.definition.notice"],
    connect: async (key): Promise<AiProvider> => (await import("./providers/pixellab.js")).createPixelLabProvider(key, opts),
  };
}

/**
 * OpenAI, or a service that implements the OpenAI Images API through `baseURL` (https, or http on
 * localhost): then every model its GET /models lists is offered (or the `models` given), never
 * OpenAI's own list. `auth: "none"` (with `baseURL`) is for a local server that takes no key.
 */
export function openAi(opts: { baseURL?: string; id?: string; label?: string; models?: OpenAiOptions["models"]; auth?: "key" | "none" } = {}): AiProviderDefinition {
  const keyless = opts.auth === "none";
  if (keyless && !opts.baseURL) throw new TypeError('openAi({ auth: "none" }) needs the baseURL of a service that takes no key.');
  // A compatible service is named by its host unless the app names it.
  const label = opts.label ?? host(opts.baseURL, "OpenAI");
  const connect = async (key: string | null) =>
    (await import("./providers/openai.js")).createOpenAiProvider(key, {
      label,
      ...(opts.baseURL && { baseURL: opts.baseURL }),
      ...(opts.models && { models: opts.models }),
    });
  const common = {
    id: opts.id ?? "openai",
    label,
    origin: host(opts.baseURL, "api.openai.com"),
    ...(opts.baseURL
      ? {}
      : { links: { terms: "https://openai.com/policies/services-agreement/", privacy: "https://openai.com/policies/privacy-policy/", console: "https://platform.openai.com/usage" } }),
    tagline: "General images, converted to pixels",
    notice: opts.baseURL ? [] : ["If you're under 18, OpenAI requires a parent or guardian's permission.", "OpenAI may keep requests for a short time for abuse checks."],
    keys: { tagline: "aiProviderOpenai.definition.tagline" },
    noticeKeys: opts.baseURL ? [] : ["aiProviderOpenai.definition.age", "aiProviderOpenai.definition.notice"],
  };
  const keyLabel = { label: "API key", keys: { label: "aiProviderOpenai.definition.keyLabel" } };
  return keyless
    ? { ...common, auth: "none", connect: () => connect(null) }
    : { ...common, auth: "key", key: opts.baseURL ? keyLabel : { ...keyLabel, getUrl: "https://platform.openai.com/api-keys", format: /^sk-[\w-]{20,}$/ }, connect };
}

export function gemini(opts: { baseURL?: string } = {}): AiProviderDefinition {
  return {
    id: "gemini",
    label: "Gemini",
    origin: host(opts.baseURL, "generativelanguage.googleapis.com"),
    auth: "key",
    key: { label: "API key", getUrl: "https://aistudio.google.com/apikey", keys: { label: "aiProviderGemini.definition.keyLabel" } },
    links: { terms: "https://ai.google.dev/gemini-api/terms", privacy: "https://policies.google.com/privacy", console: "https://aistudio.google.com/" },
    tagline: "General images, converted to pixels",
    keys: { tagline: "aiProviderGemini.definition.tagline" },
    noticeKeys: ["aiProviderGemini.definition.age", "aiProviderGemini.definition.notice"],
    notice: ["Gemini is for ages 18 and over. In the EEA, Switzerland and the UK, use a paid key.", "Gemini images carry Google's invisible SynthID watermark. Image models need billing on your key's Google Cloud project; Google doesn't use paid requests to improve its products."],
    connect: async (key) => (await import("./providers/gemini.js")).createGeminiProvider(key, opts),
  };
}

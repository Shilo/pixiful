/**
 * A host that supplies AI access itself (type-checked, never run): Pixiful's own PixelLab adapter
 * over the key the host holds now, the host's own sign-in, and a budget gate wrapped around `run`.
 * See docs/architecture/ai-providers.md §8.1.
 */
import { AiError, pixelLab, type AiKeylessProviderDefinition, type AiOptions, type AiProviderDefinition } from "../../src/ai/index.js";

declare const session: { key: string; openSignIn(): Promise<void>; budgetLeft(): number };

const lab = pixelLab();
export const hosted: AiKeylessProviderDefinition = {
  id: lab.id, label: lab.label, origin: lab.origin,
  auth: "host",
  // Called again for every run and model list: the key as the host holds it now.
  connect: async () => {
    if (!session.key) throw new AiError("auth", "Connect PixelLab to generate.");
    const provider = await lab.connect(session.key);
    // A host's approval or budget gate: refuse before the paid call, with its own words.
    return {
      models: (ctx) => provider.models(ctx),
      run: (request, ctx) => (session.budgetLeft() > 0 ? provider.run(request, ctx) : Promise.reject(new AiError("quota", "Your budget for today is used up."))),
    };
  },
  signIn: () => session.openSignIn(),
};

export const options: AiOptions = { providers: () => [hosted], onActivity: (e) => void (e.type === "error" && e.code === "auth" && session.openSignIn()) };

// A void sign-in (the host shows its own page) is allowed too.
export const plain: AiProviderDefinition = { id: "x", label: "X", origin: "x.example", auth: "host", connect: hosted.connect, signIn: () => {} };

// @ts-expect-error A key provider's sign-in is the key dialog: it has no signIn.
export const keyed: AiProviderDefinition = { id: "k", label: "K", origin: "k.example", auth: "key", connect: async (key: string) => lab.connect(key), signIn: () => {} };

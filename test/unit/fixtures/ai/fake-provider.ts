/**
 * A test-only AI provider: records every call, answers with a scripted
 * result or error, and can hang until its signal aborts.
 */
import type { AiEnhanceContext, AiEnhanceResult, AiKeyProviderDefinition, AiModelInfo, AiProvider, AiProviderDefinition, AiRaster, AiRequest, AiResult, AiRunContext } from "../../../../src/ai/types.js";

export const pixelModel: AiModelInfo = {
  id: "pixel", label: "Pixel", kind: "pixel", edit: "mask", transparency: "native", palette: "enforce",
  limits: { maxWidth: 64, maxHeight: 64 }, editLimits: { maxWidth: 32, maxHeight: 32 }, maxCount: 4,
};

export function solid(width: number, height: number, rgba: readonly [number, number, number, number]): AiRaster {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) data.set(rgba, i);
  return { width, height, data };
}

/** Opaque red with a transparent top-left pixel, so core does not key out a background. */
export function subject(width: number, height: number): AiRaster {
  const r = solid(width, height, [255, 0, 0, 255]);
  r.data.fill(0, 0, 4);
  return r;
}

export interface FakeScript {
  /** Result to return; default one solid red image at the request size. */
  result?: (req: AiRequest) => AiResult;
  /** Throw this from run. */
  error?: unknown;
  /** Never settle until the signal aborts. */
  hang?: boolean;
  /** Throw this from verify (default: resolves). */
  verifyError?: unknown;
  models?: AiModelInfo[];
  /** Gives the provider `enhance`, answering with this ("hang": until its signal aborts; "deaf": never, ignoring the signal). */
  enhance?: ((req: AiRequest) => AiEnhanceResult) | "hang" | "deaf";
}

export interface FakeProvider {
  /** Typed as a key definition so tests can swap connect; `def` may still make it host or none. */
  definition: AiKeyProviderDefinition;
  runs: AiRequest[];
  contexts: AiRunContext[];
  verifies: number;
  connects: (string | null)[];
  /** Every connect call's full argument list, to tell connect() from connect(null). */
  connectArgs: unknown[][];
  script: FakeScript;
  /** Every enhance request, with its context. */
  enhances: { req: AiRequest; ctx: AiEnhanceContext }[];
}

export function fakeProvider(script: FakeScript = {}, def: Partial<AiProviderDefinition> = {}): FakeProvider {
  const fake: FakeProvider = { runs: [], contexts: [], verifies: 0, connects: [], connectArgs: [], script, enhances: [], definition: undefined! };
  const provider: AiProvider = {
    models: () => fake.script.models ?? [pixelModel],
    async verify() {
      fake.verifies++;
      if (fake.script.verifyError) throw fake.script.verifyError;
      return { summary: "$1.00 credits" };
    },
    run(req, ctx) {
      fake.runs.push(req);
      fake.contexts.push(ctx);
      if (fake.script.hang) {
        return new Promise((_, reject) => ctx.signal.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError"))));
      }
      if (fake.script.error) return Promise.reject(fake.script.error);
      return Promise.resolve(fake.script.result?.(req) ?? { images: [{ image: subject(req.size.width, req.size.height), fit: "exact" }] });
    },
  };
  const answer = script.enhance;
  if (answer) {
    provider.enhance = (req, ctx) => {
      fake.enhances.push({ req, ctx });
      if (answer === "deaf") return new Promise(() => {});
      if (answer === "hang") return new Promise((_, reject) => ctx.signal.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError"))));
      return Promise.resolve(answer(req));
    };
  }
  fake.definition = {
    id: "fake", label: "Fake", origin: "fake.test", auth: "key",
    async connect(...args: unknown[]) {
      const key = args[0] as string | null;
      fake.connectArgs.push(args);
      fake.connects.push(key ?? null);
      return provider;
    },
    ...def,
  } as AiKeyProviderDefinition;
  return fake;
}

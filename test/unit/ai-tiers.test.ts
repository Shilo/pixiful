import { describe, expect, it } from "vitest";
import { groupOf, pressTier, tierGroups, tierModel } from "../../src/ai/ai-tiers.js";
import { createPixelLabProvider } from "../../src/ai/providers/pixellab.js";
import { createOpenAiProvider } from "../../src/ai/providers/openai.js";
import { createGeminiProvider } from "../../src/ai/providers/gemini.js";
import type { AiModelInfo } from "../../src/ai/types.js";
import { KEY, context, fakeFetch, json, pngHeader, queue } from "./fixtures/ai/harness.js";

const signal = new AbortController().signal;
const family = createPixelLabProvider(KEY).models({ signal, fetch }) as readonly AiModelInfo[];
const tiers = family[0]!.tiers!;
const [FAST, BETTER, BEST] = tiers.map((t) => t.label);
/** What each PixelLab tier runs for a request: the model for a prompt, the action as declared for an action (as the Generate bar keys them). */
const keys = (action?: string) => tiers.map((t) => {
  const m = tierModel(family, family[0]!, t)!;
  const a = action && m.actions?.find((x) => x.id === action);
  return action ? (a ? JSON.stringify(a) : null) : `${m.id} {}`;
});

describe("tier choices", () => {
  it("PixelLab's tiers are its three models, cheapest first, by their saved ids", () => {
    expect(tiers.map((t) => t.model)).toEqual(["pixel-art", "pixel-art-pro-flash", "pixel-art-pro"]);
    for (const m of family) expect(m.tiers).toBe(tiers);
    expect(tiers.map((t) => t.label)).toEqual(family.map((m) => m.label));
  });

  it("a prompt: three choices, each named by its tier", () => {
    const g = tierGroups(tiers, keys());
    expect(g.map((x) => [x.from, x.to, x.label])).toEqual([[0, 0, FAST], [1, 1, BETTER], [2, 2, BEST]]);
  });

  it("Make it move: two choices, the cheapest and the dearest name (Better and Best run the same)", () => {
    const g = tierGroups(tiers, keys("animate"));
    expect(g.map((x) => [x.from, x.to, x.label])).toEqual([[0, 0, FAST], [1, 2, BEST]]);
  });

  it("an action every tier runs the same: one choice (the control hides)", () => {
    expect(tierGroups(tiers, keys("remove-background"))).toHaveLength(1);
    expect(tierGroups(tiers, keys("edit-frames"))).toHaveLength(1);
  });

  it("a tier that can't run stays a choice of its own, disabled with why, never merged", () => {
    const k = keys("animate");
    const g = tierGroups(tiers, [k[0]!, null, k[2]!], [null, "Too big for Better.", null]);
    expect(g.map((x) => [x.from, x.to, x.label, x.why])).toEqual([[0, 0, FAST, undefined], [1, 1, BETTER, "Too big for Better."], [2, 2, BEST, undefined]]);
  });

  it("a press keeps the stored tier inside the choice, else stores its cheapest; a 3-choice request shows it again", () => {
    const animate = tierGroups(tiers, keys("animate"));
    const create = tierGroups(tiers, keys());
    // Stored Fast, press Best (Better + Best): Better is stored, never the dearer one.
    let stored = pressTier(animate[1]!, 0);
    expect(stored).toBe(1);
    expect(animate[groupOf(animate, stored)]!.label).toBe(BEST);
    expect(create[groupOf(create, stored)]!.label).toBe(BETTER);
    // Stored Best stays Best when its choice is pressed again.
    stored = pressTier(animate[1]!, 2);
    expect(stored).toBe(2);
    expect(pressTier(animate[0]!, 2)).toBe(0);
  });

  it("OpenAI's tiers set the API quality, with no separate Quality option; Gemini has none", async () => {
    const m = (await createOpenAiProvider(KEY, { models: ["gpt-image-2.5-flare"] }).models({ signal, fetch }))[0]!;
    expect(m.tiers!.map((t) => t.options)).toEqual([{ quality: "low" }, { quality: "medium" }, { quality: "high" }]);
    expect(m.tiers!.map((t) => t.label)).toEqual([FAST, BETTER, BEST]);
    expect((m.options ?? []).some((o) => o.id === "quality")).toBe(false);
    expect(tierGroups(m.tiers!, m.tiers!.map((t) => `${m.id} ${JSON.stringify(t.options)}`))).toHaveLength(3);
    const f = fakeFetch(queue(json(200, { models: [{ name: "models/gemini-2.5-flash-image", supportedGenerationMethods: ["generateContent"] }] })));
    expect((await createGeminiProvider(KEY).models({ signal, fetch: f }))[0]!.tiers).toBeUndefined();
  });

  it("OpenAI sends the tier's quality; a host's own options.quality still goes when no tier sets one", async () => {
    const send = async (options?: Record<string, string>) => {
      const f = fakeFetch(queue(json(200, { created: 1, data: [{ b64_json: pngHeader(1024, 1024) }] })));
      await createOpenAiProvider(KEY).run({ model: "gpt-image-2.5-flare", prompt: "hat", size: { width: 32, height: 32 }, background: "transparent", count: 1, ...(options && { options }) }, context(f).ctx);
      return (f.calls[0]!.body as { quality?: string }).quality;
    };
    expect(await send({ quality: "low" })).toBe("low");
    expect(await send({ quality: "high" })).toBe("high");
    expect(await send()).toBe("medium");
  });
});

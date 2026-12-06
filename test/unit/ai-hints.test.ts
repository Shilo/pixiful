/**
 * The Generate tool's pure hints (src/ui/ai/ai-hints.ts): the prompt history
 * kept through AiStorage (R2) and the cost shown beside Generate (R6).
 */
import { describe, expect, it } from "vitest";
import { HISTORY_MAX, readHistory, remember, visibleCost, type SentPrompt } from "../../src/ui/ai/ai-hints.js";
import { createPixelLabProvider } from "../../src/ai/providers/pixellab.js";

describe("prompt history", () => {
  it("keeps sent prompts newest first, without repeats, up to the cap", () => {
    let h: SentPrompt[] = [];
    for (const p of ["a cat", "a dog", "  a cat  ", "", "   "]) h = remember(h, p, "create");
    expect(h).toEqual([{ text: "a cat", scope: "create" }, { text: "a dog", scope: "create" }]);
    // The same words for another scope are another entry (M11).
    h = remember(h, "a dog", "box");
    expect(h.map((p) => `${p.scope}:${p.text}`)).toEqual(["box:a dog", "create:a cat", "create:a dog"]);
    for (let i = 0; i < HISTORY_MAX + 5; i++) h = remember(h, `p${i}`, "create");
    expect(h).toHaveLength(HISTORY_MAX);
    expect(h[0]!.text).toBe(`p${HISTORY_MAX + 4}`);
  });

  it("reads back what it stored, and anything unreadable as an empty history", () => {
    const saved = JSON.stringify(remember(remember([], "a", "layer"), "b", "a:rotate"));
    expect(readHistory(saved)).toEqual([{ text: "b", scope: "a:rotate" }, { text: "a", scope: "layer" }]);
    for (const bad of [null, undefined, "", "{", "{}", "42", "null"]) expect(readHistory(bad)).toEqual([]);
    // Plain strings, saved before prompts kept their scope, read as creates.
    expect(readHistory(JSON.stringify(["ok", 3, null, " ", { text: "x" }, { text: "y", scope: "box" }, "fine"]))).toEqual([
      { text: "ok", scope: "create" }, { text: "y", scope: "box" }, { text: "fine", scope: "create" },
    ]);
    expect(readHistory(JSON.stringify(Array.from({ length: 50 }, (_, i) => `x${i}`)))).toHaveLength(HISTORY_MAX);
  });
});

describe("cost beside Generate", () => {
  it("shows a host's label always, and a provider estimate only from $0.05 up", () => {
    expect(visibleCost("Uses 1 PixelDoll credit", "≈ $0.001")).toBe("Uses 1 PixelDoll credit");
    expect(visibleCost(undefined, "≈ $0.08–0.15 per run")).toBe("≈ $0.08–0.15");
    expect(visibleCost(undefined, "≈ $0.02–0.04 per image")).toBeNull();
    expect(visibleCost(undefined, "≈ $0.006–0.01 per image")).toBeNull();
    expect(visibleCost(undefined, "≈ $0.02 and up")).toBeNull();
    expect(visibleCost(undefined, "$0.05")).toBe("$0.05");
    expect(visibleCost(undefined, "Billed by Google")).toBeNull();
    expect(visibleCost(undefined, undefined)).toBeNull();
  });

  it("only PixelLab's expensive runs (Pro, the Pro actions, Convert to pixel art on Pro and the animations) show their cost", async () => {
    const shown = (await createPixelLabProvider("k").models({ signal: new AbortController().signal, fetch: fetch })).flatMap((m) => [[m.label, m.costHint] as const, ...(m.actions ?? []).map((a) => [a.label, a.costHint] as const)])
      .filter(([, hint]) => visibleCost(undefined, hint)).map(([label]) => label);
    expect([...new Set(shown)].sort()).toEqual([
      "Convert to pixel art", "Copy this frame's look to all frames", "Draw in this style", "Edit all frames", "Fill in between", "Make a long animation", "Make it move", "Pixel art Pro",
    ]);
  });
});

describe("PixelLab style words (R10)", () => {
  it("names the choices as an artist would and still sends the API values", async () => {
    const pixelArt = (await createPixelLabProvider("k").models({ signal: new AbortController().signal, fetch: fetch })).find((m) => m.id === "pixel-art")!;
    const words = Object.fromEntries((pixelArt.options ?? []).map((o) => [o.id, o.choices?.map((c) => `${c.value}=${c.label}`)]));
    expect(words.outline).toEqual(["=Automatic", "single color black outline=Black outline", "single color outline=Colored outline", "selective outline=Soft outline", "lineless=No outline"]);
    expect(words.detail).toEqual(["=Automatic", "low detail=Simple", "medium detail=Medium", "highly detailed=Detailed"]);
    expect(words.view).toEqual(["=Automatic", "side=Side", "low top-down=Top-down", "high top-down=High top-down"]);
  });
});

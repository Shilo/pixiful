/**
 * The Generate tool's pure hints (src/ui/ai/ai-hints.ts): the prompt history
 * kept through AiStorage (R2) and the one price format (ruling 11).
 */
import { describe, expect, it } from "vitest";
import { facts, HISTORY_MAX, readHistory, remember, price, runTime, spent, TIME_HINTS, type SentPrompt } from "../../src/ui/ai/ai-hints.js";
import { createPixelLabProvider } from "../../src/ai/providers/pixellab.js";
import { createI18n, loadAiWords } from "../../src/ui/i18n.js";

/** The catalog in English, as the editor starts. */
const i18n = createI18n();
await loadAiWords(i18n, "en");
const t = i18n.t;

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

describe("one price format (ruling 11)", () => {
  it("multiplies a price for a run in parts", () => {
    expect(price(undefined, "≈ $0.08–0.15", 2)).toBe("16–30¢");
    expect(price(undefined, "≈ $0.005", 3)).toBe("2¢");
  });

  it("scales only the upper end for a run that makes fewer frames than it can (M11)", () => {
    expect(price(undefined, "≈ $0.02–0.18", 1, 8 / 16)).toBe("2–9¢");
    expect(price(undefined, "≈ $0.02–0.18", 2, 8 / 16)).toBe("4–18¢");
    // Never below the lower end.
    expect(price(undefined, "≈ $0.02–0.18", 1, 1 / 16)).toBe("2¢");
  });

  it("rounds every estimate to cents, keeps a host's label and leaves unpriced runs blank", () => {
    expect(price("Uses 1 PixelDoll credit", "≈ $0.001")).toBe("Uses 1 PixelDoll credit");
    expect(price(undefined, "≈ $0.08–0.15 per run")).toBe("8–15¢");
    expect(price(undefined, "≈ $0.02–0.04 per image")).toBe("2–4¢");
    expect(price(undefined, "≈ $0.006–0.01 per image")).toBe("1¢");
    expect(price(undefined, "≈ $0.005")).toBe("1¢");
    expect(price(undefined, "$0.05")).toBe("5¢");
    expect(price(undefined, "≈ $0.80–1.50")).toBe("80¢–$1.50");
    expect(price(undefined, "≈ $2")).toBe("$2.00");
    expect(price(undefined, "Billed by Google")).toBeNull();
    expect(price(undefined, undefined)).toBeNull();
  });

  it("converts PixelLab generations at $0.005–0.01 each", () => {
    expect(price(undefined, "≈ 0.1–0.5 generations")).toBe("1¢");
    expect(price(undefined, "≈ 10–20 generations")).toBe("5–20¢");
  });

  it("prices every PixelLab model and action in the same format", async () => {
    const all = (await createPixelLabProvider("k").models({ signal: new AbortController().signal, fetch: fetch })).flatMap((m) => [m.costHint, ...(m.actions ?? []).map((a) => a.costHint)]);
    for (const hint of all) expect(price(undefined, hint)).toMatch(/^(\d+(–\d+)?¢|\d+¢–\$\d+\.\d\d|\$\d+\.\d\d(–\$\d+\.\d\d)?)$/);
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

describe("what a run cost (round 6 QA, D10)", () => {
  it("says the reported cost to a tenth of a cent under 10¢", () => {
    expect(spent({ usd: 0.0059 })).toBe("0.6¢");
    expect(spent({ usd: 0.0001 })).toBe("0.1¢");
    expect(spent({ usd: 0.123 })).toBe("12¢");
    expect(spent({ usd: 1.2 })).toBe("$1.20");
    expect(spent({ usd: 0.006, estimated: true })).toBe("0.6¢");
    expect(spent({ units: { amount: 3, unit: "generations" } })).toBe("3 generations");
    expect(spent(undefined)).toBeNull();
    expect(spent({})).toBeNull();
  });

  it("joins facts so a dot never ends a line", () => {
    expect(facts("This one: 0.6¢", null, "Again: 1–2¢")).toBe("This one: 0.6¢ · Again: 1–2¢");
    expect(facts(undefined, null)).toBe("");
    // Joined again, the break after a dot stays.
    expect(facts("4 frames", facts("a b", "c d"))).toBe("4\u00a0frames\u00a0· a\u00a0b\u00a0· c\u00a0d");
  });
});

describe("expected run time (C9)", () => {
  it("counts against the usual time, then says when it runs long", () => {
    // Never "of": a normal 35 s run must not read "35 s of ~20 s" (round 6 QA, D6).
    expect(runTime(t, 12, [20, 60])).toBe("12 s · usually ~20 s");
    expect(runTime(t, 35, [20, 60])).toBe("35 s · usually ~20 s");
    expect(runTime(t, 60, [20, 60])).toBe("1:00 · usually ~20 s");
    expect(runTime(t, 61, [20, 60])).toBe("1:01 · taking longer than usual");
    expect(runTime(t, 30, [65, 150])).toBe("30 s · usually ~1:05");
    // No measured time for the model: it only counts.
    expect(runTime(t, 75)).toBe("1:15");
  });

  it("has a range for each PixelLab model, keyed provider/model", async () => {
    const models = await createPixelLabProvider("k").models({ signal: new AbortController().signal, fetch: fetch });
    expect(models.length).toBeGreaterThan(0);
    for (const { id } of models) {
      const [typical, long] = TIME_HINTS[`pixellab/${id}`]!;
      expect(typical).toBeLessThan(long);
    }
  });
});

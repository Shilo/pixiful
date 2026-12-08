/**
 * The AI modules have no language (hosts use them without the editor): they write English and name, beside
 * it, the catalog message that says the same (`key` and `vars` on failures and warnings, `keys` on display
 * data). This suite holds the two together: every key the built-in providers and the runtime name is a
 * message of the English catalog, and that message is exactly the English text the code writes.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import en from "../../src/locales/ai/en.json";
import { AiError, withKey } from "../../src/ai/ai-error.js";
import { actionPictures, planPictures } from "../../src/ai/ai-attach.js";
import { failureText } from "../../src/ai/ai-runtime.js";
import { tierGroups } from "../../src/ai/ai-tiers.js";
import { gemini, openAi, pixelLab } from "../../src/ai/index.js";
import { createGeminiProvider } from "../../src/ai/providers/gemini.js";
import { createOpenAiProvider } from "../../src/ai/providers/openai.js";
import { createPixelLabProvider } from "../../src/ai/providers/pixellab.js";
import type { AiAttachment, AiModelInfo, AiScope, AiText } from "../../src/ai/types.js";
import { createI18n, hasMessage, loadAiWords, type MessageKey } from "../../src/ui/i18n.js";

const AI = join(import.meta.dirname, "..", "..", "src", "ai");
const source = (file: string) => readFileSync(join(AI, file), "utf8");
const GROUPS = ["aiCore", "aiCoreError", "aiProviderPixellab", "aiProviderOpenai", "aiProviderGemini"] as const;
// The AI tool's words are a catalog of their own, fetched with the tool.
const i18n = createI18n();
await loadAiWords(i18n, "en");
const t = i18n.t;

/** The catalog's words for a keyed text: what the editor shows for it in English. */
const shown = (text: AiText) => t(text.key as MessageKey, text.vars as Record<string, unknown>);

/** With no network, each provider offers the models it knows. */
const offline = (async () => { throw new TypeError("offline"); }) as unknown as typeof fetch;
const ctx = { signal: new AbortController().signal, fetch: offline };
const pixellabModels = createPixelLabProvider("k").models(ctx) as readonly AiModelInfo[];

/** Every `keys` entry of the built-in providers' display data: [catalog key, the English text of that field]. */
async function displayData(): Promise<[string, unknown][]> {
  const data = [pixelLab(), openAi(), gemini(), pixellabModels, await createOpenAiProvider("sk-x").models(ctx), await createGeminiProvider("k").models(ctx)];
  const found: [string, unknown][] = [];
  const seen = new Set<unknown>();
  const walk = (o: unknown): void => {
    if (!o || typeof o !== "object" || seen.has(o)) return;
    seen.add(o);
    if (Array.isArray(o)) return o.forEach(walk);
    const r = o as Record<string, unknown>;
    if (r.keys && typeof r.keys === "object") {
      // A field of `keys` is a path into the object: "label", or "kinds.layer" in an attachment's `as`.
      for (const [path, key] of Object.entries(r.keys as Record<string, string>)) found.push([key, path.split(".").reduce<unknown>((n, p) => (n as Record<string, unknown> | undefined)?.[p], r)]);
    }
    if (Array.isArray(r.noticeKeys)) r.noticeKeys.forEach((k, i) => typeof k === "string" && found.push([k, (r.notice as string[])[i]]));
    for (const [k, v] of Object.entries(r)) if (k !== "keys") walk(v);
  };
  walk(data);
  return found;
}

describe("AI catalog keys", () => {
  it("every text field of the built-in providers that holds words names the catalog message with the same words", async () => {
    const found = await displayData();
    expect(found.length).toBeGreaterThan(250);
    for (const [key, text] of found) {
      expect(hasMessage(key), key).toBe(true);
      expect(t(key as MessageKey), key).toBe(text);
    }
    // Spot checks: the fields are named, and a product's name or a bare price is not.
    const fast = pixellabModels[0]!;
    expect(fast.keys).toMatchObject({ label: "aiProviderPixellab.model.fast.label", description: "aiProviderPixellab.model.fast.description" });
    expect(fast.options!.find((o) => o.id === "outline")!.choices![1]).toEqual({ value: "single color black outline", label: "Black outline", keys: { label: "aiProviderPixellab.option.outline.choice.blackOutline" } });
    const actions = fast.actions!;
    expect(actions.find((a) => a.id === "remove-background")!.keys).toEqual({ label: "aiProviderPixellab.action.removeBackground.label", description: "aiProviderPixellab.action.removeBackground.description" });
    expect(actions.find((a) => a.id === "normal-map")!.options!.find((o) => o.id === "convention")!.choices!.every((c) => !c.keys)).toBe(true);
    expect(pixelLab()).toMatchObject({ keys: { tagline: "aiProviderPixellab.definition.tagline" }, noticeKeys: ["aiProviderPixellab.definition.notice"] });
  });

  it("the standard failure texts are the catalog's messages", () => {
    const codes = ["auth", "forbidden", "quota", "rate-limit", "refused", "too-large", "unsupported", "invalid", "network", "timeout", "cancelled", "bad-response", "stale", "policy", "memory", "busy", "empty", "unavailable", "something-new"];
    const texts: AiText[] = [];
    for (const code of codes) {
      for (const p of ["PixelLab", "OpenAI"]) {
        texts.push(failureText({ code }, p), failureText({ code, retryAfterMs: 12_000 }, p), failureText({ code, retryAfterMs: 1000 }, p),
          failureText({ code }, p, { keyless: true }), failureText({ code }, p, { model: "PixelLab Fast" }), failureText({ code }, p, { model: "PixelLab Fast", limit: { width: 256, height: 128 } }),
          failureText({ code }, p, { limit: { width: 64, height: 64 } }));
      }
    }
    expect(new Set(texts.map((x) => x.key)).size).toBe(23);
    for (const text of texts) {
      expect(hasMessage(text.key!), text.key).toBe(true);
      expect(shown(text)).toBe(text.message);
    }
    // A message the failure brought itself keeps its own key, or has none.
    expect(failureText({ code: "policy", message: "Protected." }, "X")).toEqual({ message: "Protected." });
    expect(failureText({ code: "stale", message: "Gone.", key: "aiCoreError.resultGone" }, "X")).toEqual({ message: "Gone.", key: "aiCoreError.resultGone" });
  });

  it("the words about attached pictures are the catalog's messages", () => {
    const pic = (role?: "look" | "content"): AiAttachment => ({ image: { width: 1, height: 1, data: new Uint8ClampedArray(4) }, ...(role && { role }) });
    const texts: AiText[] = [];
    const lists = [[pic()], [pic(), pic()], [pic("look"), pic("look"), pic("content")], Array.from({ length: 7 }, () => pic("content")), Array.from({ length: 7 }, () => pic())];
    for (const m of [...pixellabModels, undefined]) {
      for (const kind of ["create", "layer", "selection", undefined] as (AiScope | undefined)[]) {
        for (const words of [true, false]) for (const list of lists) {
          const plan = planPictures(m, kind, words, list);
          expect(plan.whyText.map((x) => x.message)).toEqual(plan.why);
          expect(plan.asText.map((x) => x.message)).toEqual(plan.as);
          texts.push(...plan.whyText, ...plan.asText);
        }
      }
      for (const a of m?.actions ?? []) texts.push(...actionPictures(a, lists[1]!).whyText, ...actionPictures(a, lists[1]!).asText);
    }
    // A third-party action: its words are passed on as variables; a label with a catalog key brings that key.
    const own = actionPictures({ id: "x", label: "Blend", input: "image", prompt: "none", output: "image", pictures: { max: 2, use: "the two ends" } }, lists[3]!);
    expect(own.whyText[2]).toEqual({ message: "Blend uses the first 2 as the two ends.", key: "aiCore.pictures.actionUsesAs", vars: { action: "Blend", count: 2, use: "the two ends" } });
    const move = pixellabModels[0]!.actions!.find((a) => a.id === "animate")!;
    expect(actionPictures(move, lists[1]!).whyText[1]!.vars).toEqual({ action: "Make it move", actionKey: "aiProviderPixellab.action.animate.label", count: 1, use: "the last frame", useKey: "aiProviderPixellab.pictures.lastFrame.use" });
    texts.push(...own.whyText, ...actionPictures({ id: "y", label: "Blend", input: "image", prompt: "none", output: "image", pictures: { max: 1, use: "" } }, lists[1]!).whyText);
    const keyed = texts.filter((x) => x.message);
    // Every sentence written here has a key; a provider's own word has one when the provider names it (PixelLab's all do).
    expect(keyed.every((x) => x.key)).toBe(true);
    expect(new Set(keyed.map((x) => x.key!.split(".").slice(0, 2).join("."))).size).toBe(2);
    for (const text of keyed) {
      expect(hasMessage(text.key!), text.key).toBe(true);
      expect(shown(text)).toBe(text.message);
    }
    expect(texts.some((x) => x.key === "aiCore.pictures.notUsed") && texts.some((x) => x.key === "aiProviderPixellab.pictures.note")).toBe(true);
  });

  it("a tier group names its tier's label, and this module's reason when it gives one", () => {
    const tiers = pixellabModels[0]!.tiers!;
    const groups = tierGroups(tiers, ["a", null, null], [null, "Too large for Better."]);
    expect(groups[0]!.keys).toEqual({ label: "aiProviderPixellab.tier.fast.label" });
    expect(groups[1]).toMatchObject({ why: "Too large for Better.", keys: { label: "aiProviderPixellab.tier.better.label" } });
    expect(groups[2]).toMatchObject({ why: "Can't run here.", keys: { why: "aiCore.tier.cantRun" } });
    expect(t("aiCore.tier.cantRun" as MessageKey)).toBe("Can't run here.");
    // Tiers without keys (a third-party provider's): none are made up.
    expect(tierGroups([{ label: "One" }, { label: "Two" }], ["a", "b"]).every((g) => !("keys" in g))).toBe(true);
  });

  it("AiError carries key and vars; a plain result carries them without listing them", () => {
    const e = new AiError("invalid", "Use at most 5 characters.", { key: "aiCoreError.promptTooLong", vars: { count: 5 } });
    expect(shown(e)).toBe(e.message);
    expect(new AiError("invalid", "x").key).toBeUndefined();
    const w = withKey({ code: "background", message: "No plain background to remove." }, "aiCore.warning.noBackground");
    expect(w).toEqual({ code: "background", message: "No plain background to remove." });
    expect(shown(w)).toBe(w.message);
    expect(withKey({ a: 1 }, undefined)).not.toHaveProperty("key");
  });

  it("every key written in the source is a message, and every message of the AI groups is named in the source", async () => {
    const named = new Set<string>((await displayData()).map(([key]) => key));
    const files = ["ai-runtime.ts", "ai-commit.ts", "ai-attach.ts", "ai-normalize.ts", "ai-sdk.ts", "ai-tiers.ts", "ai-shared.ts", "index.ts", "providers/pixellab.ts", "providers/openai.ts", "providers/gemini.ts"];
    const text = Object.fromEntries(files.map((f) => [f, source(f)]));
    // Whole keys, written out.
    for (const f of files) for (const m of text[f]!.matchAll(/"((?:aiCore|aiCoreError|aiProvider[A-Za-z]+)\.[A-Za-z0-9.]+)"/g)) named.add(m[1]!);
    // Keys named by their last part, in a call that adds the group: the text argument, then the name.
    const short = (f: string, group: string, calls: RegExp) => {
      for (const line of text[f]!.split("\n")) {
        if (!calls.test(line)) continue;
        for (const m of line.matchAll(/(?:["`]|\b[A-Z_]+),\s"([a-z][A-Za-z]*)"(?=[,)])/g)) named.add(`${group}.${m[1]}`);
      }
    };
    short("ai-runtime.ts", "aiCoreError", /\b(words|no)\(/);
    short("ai-commit.ts", "aiCoreError", /\bno\(/);
    short("ai-attach.ts", "aiCore.pictures", /\btext\(/);
    for (const [f, group] of [["providers/pixellab.ts", "aiProviderPixellab"], ["providers/openai.ts", "aiProviderOpenai"], ["providers/gemini.ts", "aiProviderGemini"]] as const) {
      for (const m of text[f]!.matchAll(/\bnamed\(([^)]*)/g)) for (const q of m[1]!.split(/[,{]/)[0]!.matchAll(/"(\w+)"/g)) named.add(`${group}.error.${q[1]}`);
      for (const m of text[f]!.matchAll(/this\.warn\("(\w+)"/g)) named.add(`${group}.warning.${m[1]}`);
    }
    // Keys put together from parts: the four shapes of the locked or hidden layer's sentence, the sides of a too-small
    // area, core's three endings of a provider's background warning, and the three shapes of PixelLab's account line.
    for (const k of ["layerLocked", "layerLockedOrNew", "layerHidden", "layerHiddenOrNew", "tooSmallArea", "tooSmallAreaSide", "tooSmallSide"]) named.add(`aiCoreError.${k}`);
    for (const k of ["Removed", "RemovedPartly", "Kept"]) named.add(`aiProviderPixellab.warning.background${k}`);
    for (const k of ["credits", "generations", "both"]) named.add(`aiProviderPixellab.account.${k}`);
    for (const k of ["tooSmallAreaSide", "tooSmallArea", "tooSmallSide", "Removed", "RemovedPartly", "Kept", "credits", "generations", "both", "OrNew"]) {
      expect(files.some((f) => text[f]!.includes(`"${k}"`)), k).toBe(true);
    }

    const missing = [...named].filter((key) => !hasMessage(key));
    expect(missing).toEqual([]);

    const messages: string[] = [];
    const list = (node: unknown, path: string): void => {
      if (typeof node === "string" || (node && typeof node === "object" && Object.hasOwn(node, "other"))) return void messages.push(path);
      for (const [k, v] of Object.entries(node as object)) list(v, `${path}.${k}`);
    };
    for (const g of GROUPS) list((en as Record<string, unknown>)[g], g);
    expect(messages.length).toBeGreaterThan(250);
    expect(messages.filter((key) => !named.has(key))).toEqual([]);
  });
});

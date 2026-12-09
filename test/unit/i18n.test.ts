// @vitest-environment happy-dom
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { follow, h, refreshLive, tip } from "../../src/ui/dom.js";
import { createI18n, historyKey, labelKey, loadAiWords, LOCALES, usesAiWords } from "../../src/ui/i18n.js";
import { browserLocale, resolveLocale, supportedLocale } from "../../src/ui/locales.js";

const root = join(import.meta.dirname, "..", "..");
const read = (dir: string, id: string) => JSON.parse(readFileSync(join(root, dir, `${id}.json`), "utf8")) as Record<string, unknown>;
const catalogIds = (dir: string) => readdirSync(join(root, dir)).filter((f) => /^[A-Za-z-]+\.json$/.test(f)).map((f) => f.slice(0, -5)).sort();

describe("the languages", () => {
  it("are PixelDoll's ten, each with a catalog for the editor and one for the app", () => {
    const ten = ["de", "en", "es", "fr", "id", "ja", "ko", "pt-BR", "tr", "zh-Hans"];
    expect([...LOCALES].sort()).toEqual(ten);
    expect(catalogIds("src/locales")).toEqual(ten);
    expect(catalogIds("src/locales/ai")).toEqual(ten);
    expect(catalogIds("app/locales")).toEqual(ten);
  });

  it("every language has a file the editor can load", async () => {
    for (const id of LOCALES) {
      const i18n = createI18n();
      expect(await i18n.setLocale(id), id).toBe(true);
      expect(i18n.getLocale()).toBe(id);
    }
  });

  it("any variant of a language finds its catalog", () => {
    expect(supportedLocale("de-AT")).toBe("de");
    expect(supportedLocale("zh")).toBe("zh-Hans");
    expect(supportedLocale("zh-CN")).toBe("zh-Hans");
    expect(supportedLocale("zh-SG")).toBe("zh-Hans");
    // Traditional Chinese has no catalog: its readers get Simplified, not English.
    expect(supportedLocale("zh-TW")).toBe("zh-Hans");
    expect(supportedLocale("zh-HK")).toBe("zh-Hans");
    expect(supportedLocale("pt-PT")).toBe("pt-BR");
    expect(supportedLocale("pt")).toBe("pt-BR");
    expect(supportedLocale("it")).toBe("");
    expect(supportedLocale("not a tag")).toBe("");
    expect(supportedLocale(null)).toBe("");
  });

  it("a host's language wins, English stands in for one Pixiful does not speak, and no language means the browser's", () => {
    const languages = vi.spyOn(navigator, "languages", "get").mockReturnValue(["it-IT", "fr-CA", "de"]);
    try {
      expect(browserLocale()).toBe("fr");
      expect(resolveLocale("ja")).toBe("ja");
      expect(resolveLocale("it")).toBe("en");
      expect(resolveLocale(undefined)).toBe("fr");
      expect(resolveLocale(null)).toBe("fr");
      // A language is tried whole before the next one in the list.
      languages.mockReturnValue(["zh-TW", "de"]);
      expect(browserLocale()).toBe("zh-Hans");
    } finally {
      languages.mockRestore();
    }
  });
});

describe("an editor's language", () => {
  it("is English at once, and is its own: two instances do not follow each other", async () => {
    const one = createI18n();
    const two = createI18n();
    expect(one.getLocale()).toBe("en");
    expect(one.t("language.menu")).toBe("Language");
    await one.setLocale("de");
    expect(one.getLocale()).toBe("de");
    expect(two.getLocale()).toBe("en");
    expect(two.t("language.menu")).toBe("Language");
    expect(one.t("language.menu")).not.toBe("Language");
  });

  it("knows which messages exist, for text named by data", () => {
    const i18n = createI18n();
    expect(i18n.has("language.menu")).toBe(true);
    expect(i18n.has("language")).toBe(false);
    expect(i18n.has("language.nope")).toBe(false);
    expect(i18n.has("constructor")).toBe(false);
    expect(i18n.has("language.menu.length")).toBe(false);
  });

  it("the AI tool's words are a catalog of their own, added to the one editor that asks for them", async () => {
    const editorGroups = Object.keys(read("src/locales", "en"));
    const aiGroups = Object.keys(read("src/locales/ai", "en"));
    expect(aiGroups.filter((group) => editorGroups.includes(group))).toEqual([]);
    expect(aiGroups.every((group) => /^ai/.test(group)), "an AI group is named ai…").toBe(true);
    expect(editorGroups.some((group) => /^ai/.test(group)), "an editor group is not").toBe(false);

    const one = createI18n();
    const two = createI18n();
    await one.setLocale("de");
    expect(usesAiWords(one)).toBe(false);
    expect(one.t("aiSetup.intro" as never)).toBe("aiSetup.intro");
    await loadAiWords(one, "de");
    const german = (read("src/locales/ai", "de").aiSetup as Record<string, string>).intro;
    expect(one.t("aiSetup.intro" as never)).toBe(german);
    expect(usesAiWords(one)).toBe(true);
    expect(usesAiWords(two)).toBe(false);
    expect(two.t("aiSetup.intro" as never)).toBe("aiSetup.intro");
    expect(one.has("aiSetup.intro")).toBe(true);
    expect(two.has("aiSetup.intro"), "an editor without the AI tool's words does not claim them").toBe(false);
    // The editor's own German words are still there, and the AI words follow a later change of language.
    expect(one.t("language.menu")).toBe((read("src/locales", "de").language as Record<string, string>).menu);
    await loadAiWords(one, "ja");
    await one.setLocale("ja");
    expect(one.t("aiSetup.intro" as never)).toBe((read("src/locales/ai", "ja").aiSetup as Record<string, string>).intro);
    const label = (read("src/locales/ai", "en").aiProviderPixellab as { action: Record<string, { label: string }> }).action;
    const [id, action] = Object.entries(label)[0]!;
    expect(labelKey(action.label)).toBe(`aiProviderPixellab.action.${id}.label`);
  });

  it("names an undo step's message by its English label", () => {
    expect(historyKey("Move")).toBe("history.move");
    expect(historyKey("Layer properties")).toBe("history.layerProperties");
    expect(historyKey("Flip horizontal")).toBe("history.flipHorizontal");
    expect(historyKey("AI: Generate")).toBe("history.aIGenerate");
  });
});

describe("text that follows the language", () => {
  it("is read again in attributes, children and tooltips, and fixed text is left alone", async () => {
    const i18n = createI18n();
    const l = (key: Parameters<typeof i18n.t>[0]) => () => i18n.t(key);
    const button = h("button", { "aria-label": l("language.menu"), title: "Pixiful", "data-tip": tip(l("language.menu"), "L") }, l("language.menu"), " · PNG");
    expect(button.getAttribute("aria-label")).toBe("Language");
    expect(button.textContent).toBe("Language · PNG");
    expect(button.dataset.tip).toBe("Language|L");
    expect(button.getAttribute("aria-description")).toBe("L");

    await i18n.setLocale("fr");
    expect(button.getAttribute("aria-label")).toBe("Language"); // nothing changes by itself
    refreshLive();
    const french = i18n.t("language.menu");
    expect(french).not.toBe("Language");
    expect(button.getAttribute("aria-label")).toBe(french);
    expect(button.textContent).toBe(`${french} · PNG`);
    expect(button.dataset.tip).toBe(`${french}|L`);
    expect(button.getAttribute("title")).toBe("Pixiful");
  });

  it("a tooltip of fixed parts is plain text", () => {
    expect(tip("Undo", "Ctrl+Z")).toBe("Undo|Ctrl+Z");
    expect(typeof tip(() => "Undo", "Ctrl+Z")).toBe("function");
  });

  it("follow() runs at once and on every change, for what h() cannot express", () => {
    const node = document.createElement("canvas");
    let runs = 0;
    follow(node, () => void runs++);
    expect(runs).toBe(1);
    refreshLive();
    expect(runs).toBe(2);
  });
});

describe("the catalogs", () => {
  const flat = (node: Record<string, unknown>, prefix = "", out = new Map<string, string>()) => {
    for (const [key, value] of Object.entries(node)) {
      if (value && typeof value === "object") flat(value as Record<string, unknown>, `${prefix}${key}.`, out);
      else out.set(prefix + key, String(value));
    }
    return out;
  };
  // The names, once each: a language may say a value twice where English says it once.
  const placeholders = (text: string) => [...new Set([...text.matchAll(/\{\s*([\w.]+)\s*\}/g)].map((m) => m[1]))].sort().join(",");
  // Plural forms a language may add to or drop from the source's.
  const form = /\.(zero|one|two|few|many|other|\d+)$/;

  for (const dir of ["src/locales", "src/locales/ai", "app/locales"]) {
    it(`${dir}: every language has every message, with the same placeholders, and no message of its own`, () => {
      const source = flat(read(dir, "en"));
      for (const id of LOCALES.filter((l) => l !== "en")) {
        const target = flat(read(dir, id));
        const missing = [...source.keys()].filter((key) => !target.has(key) && !(form.test(key) && target.has(key.replace(form, ".other"))));
        const extra = [...target.keys()].filter((key) => !source.has(key) && !(form.test(key) && source.has(key.replace(form, ".other"))));
        expect(missing, `${id} is missing`).toEqual([]);
        expect(extra, `${id} has extra`).toEqual([]);
        for (const [key, text] of target) {
          const english = source.get(key) ?? source.get(key.replace(form, ".other"))!;
          expect(placeholders(text), `${id} ${key}`).toBe(placeholders(english));
          expect(text.trim(), `${id} ${key} is empty`).not.toBe("");
        }
      }
    });
  }
});

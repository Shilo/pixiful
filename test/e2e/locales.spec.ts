/**
 * Languages in a real browser: detection, the picker, what the app keeps, what an embedded editor
 * leaves alone, and an audit of every supported language for text left in English.
 */
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { openApp } from "./helpers.js";

const repo = resolve(import.meta.dirname, "../..");
const LOCALES = ["en", "de", "es", "fr", "id", "ja", "ko", "pt-BR", "tr", "zh-Hans"];
type Tree = { [key: string]: string | Tree };
/** A string on screen and where it was found. */
type Shown = [text: string, where: string];

function flat(tree: Tree, prefix = "", out: Record<string, string> = {}): Record<string, string> {
  for (const [key, value] of Object.entries(tree)) {
    if (typeof value === "string") out[prefix + key] = value;
    else flat(value, `${prefix}${key}.`, out);
  }
  return out;
}

/** A language's words in one folder. The editor's come in two files: its own, and the AI tool's (locales/ai). */
function catalog(dir: string, id: string): Record<string, string> {
  const file = (folder: string) => flat(JSON.parse(readFileSync(resolve(repo, folder, `${id}.json`), "utf8")) as Tree);
  return dir === "src/locales" ? { ...file(dir), ...file("src/locales/ai") } : file(dir);
}

const english = { ...catalog("app/locales", "en"), ...catalog("src/locales", "en") };

/** Every string the editor shows or names: text, labels, tooltips (their parts), placeholders. */
async function shownText(page: Page): Promise<Shown[]> {
  return page.evaluate(() => {
    const out = new Map<string, string>();
    let where = "";
    const add = (value: string | null | undefined) => {
      const text = value?.trim();
      if (text && !out.has(text)) out.set(text, where);
    };
    const walk = (root: ParentNode) => {
      for (const el of root.querySelectorAll("*")) {
        if (el instanceof HTMLStyleElement || el instanceof HTMLScriptElement) continue;
        where = `${el.localName}.${el.getAttribute("class") ?? ""} in ${el.parentElement?.localName ?? ""}.${el.parentElement?.getAttribute("class") ?? ""}`;
        for (const node of el.childNodes) if (node.nodeType === Node.TEXT_NODE) add(node.textContent);
        for (const name of ["aria-label", "title", "placeholder", "alt", "aria-description"]) add(el.getAttribute(name));
        for (const part of (el.getAttribute("data-tip") ?? "").split("|")) add(part);
        if (el.shadowRoot) walk(el.shadowRoot);
      }
    };
    walk(document);
    return [...out];
  });
}

/** Key caps are written as on an English keyboard in every language (docs/project/known-issues.md). */
const KEY_CAPS = new Set(["Delete", "Enter", "Esc", "Space", "Tab", "Shift"]);

/** Shown strings that are an English message whose translation differs, or a raw message key. */
function leftovers(shown: Shown[], id: string): string[] {
  const target = { ...catalog("app/locales", id), ...catalog("src/locales", id) };
  const translated = new Set(Object.values(target));
  const untranslated = new Set<string>();
  for (const [key, value] of Object.entries(english)) {
    if (value.includes("{")) continue;
    if (target[key] !== value && !translated.has(value)) untranslated.add(value);
  }
  return shown.filter(([text]) => !KEY_CAPS.has(text) && (untranslated.has(text) || text in english)).map(([text, where]) => `${text}  <${where}>`);
}

const editor = (page: Page) => page.locator("pixiful-editor");
const setLocale = (page: Page, id: string | null) =>
  page.evaluate((locale) => (document.querySelector("pixiful-editor") as unknown as { setLocale(l: string | null): Promise<boolean> }).setLocale(locale), id);

test.describe("the standalone app", () => {
  test("starts in English for an English browser", async ({ page }) => {
    const { errors } = await openApp(page);
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(editor(page).locator(".app")).toHaveAttribute("lang", "en");
    expect(errors).toEqual([]);
  });

  test.describe("in a German browser", () => {
    test.use({ locale: "de-DE" });
    test("starts in German with nothing stored", async ({ page }) => {
      const { errors } = await openApp(page);
      await expect(page.locator("html")).toHaveAttribute("lang", "de");
      await expect(editor(page).locator(".app")).toHaveAttribute("lang", "de");
      const german = catalog("src/locales", "de");
      await expect(editor(page).locator(".doc-btn")).toHaveAttribute("aria-label", german["chrome.mainMenu.label"]!.replace("{title}", german["recovery.untitled"]!));
      expect(await page.evaluate(() => localStorage.getItem("pixiful.locale"))).toBeNull();
      expect(leftovers(await shownText(page), "de")).toEqual([]);
      expect(errors).toEqual([]);
    });
  });

  test.describe("in a browser with a language Pixiful lacks", () => {
    test.use({ locale: "sv-SE" });
    test("starts in English", async ({ page }) => {
      await openApp(page);
      await expect(page.locator("html")).toHaveAttribute("lang", "en");
    });
  });

  test("the language menu switches at once, and the choice survives a reload", async ({ page }) => {
    const { errors } = await openApp(page);
    const ed = editor(page);
    const en = catalog("src/locales", "en");
    const ja = catalog("src/locales", "ja");
    await ed.locator(".doc-btn").click();
    // Language is on the root menu, named with the language it is in.
    const language = ed.getByRole("menuitem", { name: en["language.menu"]!, exact: true });
    await expect(language.locator(".menu-value")).toHaveText("English");
    await language.click();
    const japanese = ed.getByRole("menuitemradio", { name: /日本語/ });
    await expect(japanese.locator(".menu-label")).toHaveAttribute("lang", "ja");
    await japanese.click();
    await expect(ed.locator(".app")).toHaveAttribute("lang", "ja");
    await expect(page.locator("html")).toHaveAttribute("lang", "ja");
    await expect(ed.locator(".doc-btn")).toHaveAttribute("aria-label", ja["chrome.mainMenu.label"]!.replace("{title}", ja["recovery.untitled"]!));
    expect(await page.evaluate(() => localStorage.getItem("pixiful.locale"))).toBe("ja");
    expect(leftovers(await shownText(page), "ja")).toEqual([]);
    // In another language the row keeps the English word, so someone who cannot read it still finds it.
    await ed.locator(".doc-btn").click();
    const japaneseRow = ed.getByRole("menuitem", { name: `${ja["language.menu"]} · Language`, exact: true });
    await expect(japaneseRow.locator(".menu-value")).toHaveText("日本語");
    await page.keyboard.press("Escape");

    await page.reload();
    await page.waitForFunction(() => document.body.classList.contains("ready"));
    await expect(ed.locator(".app")).toHaveAttribute("lang", "ja");
    await expect(page.locator("html")).toHaveAttribute("lang", "ja");

    // Automatic forgets the choice and follows the browser again.
    await setLocale(page, null);
    await expect(ed.locator(".app")).toHaveAttribute("lang", "en");
    expect(await page.evaluate(() => localStorage.getItem("pixiful.locale"))).toBeNull();
    expect(errors).toEqual([]);
  });

  test("the AI tool's words come with the tool, in the language of the moment, and follow a change of it", async ({ page }) => {
    // A catalog is a file named after its language: the editor's, the AI tool's and the app's own.
    const requested: string[] = [];
    page.on("request", (request) => {
      const file = /\/assets\/((?:en|de|ja)-[\w-]+\.js)$/.exec(request.url());
      if (file) requested.push(file[1]!);
    });
    const { errors } = await openApp(page);
    const ed = editor(page);
    const aiText = (id: string) => new Set(Object.entries(catalog("src/locales/ai", id)).filter(([, text]) => !text.includes("{") && text.length > 12).map(([, text]) => text));
    const shownOf = async (words: Set<string>) => (await shownText(page)).filter(([text]) => words.has(text)).length;
    expect(requested, "English ships inside the editor, and the AI tool's words wait for the tool").toEqual([]);

    await setLocale(page, "de");
    await expect(ed.locator(".app")).toHaveAttribute("lang", "de");
    const before = requested.length;
    expect(requested.every((file) => file.startsWith("de-"))).toBe(true);

    await ed.locator('[data-tool="generate"]').click();
    await expect(ed.locator(".ai-bar")).toBeVisible();
    // The tool's English words (what any language falls back to) and its German ones, and nothing else.
    expect(requested.slice(before).map((file) => file.slice(0, 3)).sort()).toEqual(["de-", "en-"]);
    await expect.poll(() => shownOf(aiText("de"))).toBeGreaterThan(0);
    expect(leftovers(await shownText(page), "de")).toEqual([]);

    await setLocale(page, "ja");
    await expect(ed.locator(".app")).toHaveAttribute("lang", "ja");
    await expect.poll(() => shownOf(aiText("ja"))).toBeGreaterThan(0);
    expect(leftovers(await shownText(page), "ja")).toEqual([]);
    expect(errors).toEqual([]);
  });

  test.describe("when a catalog cannot be fetched", () => {
    // The app's service worker answers from its cache once it has one, past the route below.
    test.use({ serviceWorkers: "block" });
    test("a language that fails to load leaves the editor as it was", async ({ page }) => {
      await openApp(page);
      await page.route(/\/assets\/.*\.js$/, (route) => route.abort());
      expect(await setLocale(page, "fr")).toBe(false);
      await expect(editor(page).locator(".app")).toHaveAttribute("lang", "en");
      await expect(page.locator("html")).toHaveAttribute("lang", "en");
      expect(await page.evaluate(() => localStorage.getItem("pixiful.locale"))).toBeNull();
    });
  });

  for (const id of LOCALES.filter((locale) => locale !== "en")) {
    test(`no English is left in ${id}`, async ({ page }) => {
      const { errors } = await openApp(page);
      const ed = editor(page);
      expect(await setLocale(page, id)).toBe(true);
      await expect(ed.locator(".app")).toHaveAttribute("lang", id);
      // The app around the editor loads its own words, which can arrive a little later.
      await expect(page.locator("html")).toHaveAttribute("lang", id);
      const found = new Set<string>();
      const target = new Set(Object.values({ ...catalog("app/locales", id), ...catalog("src/locales", id) }));
      const seen = new Set<string>();
      const look = async () => {
        const shown = await shownText(page);
        for (const [text] of shown) if (target.has(text)) seen.add(text);
        for (const text of leftovers(shown, id)) found.add(text);
      };
      const closeAll = async () => {
        for (let i = 0; i < 4; i++) await page.keyboard.press("Escape");
      };
      await look();
      // The main menu, each of its submenus, and theirs.
      const openMain = async () => {
        await ed.locator(".doc-btn").click();
        await expect(ed.getByRole("menu").first()).toBeVisible();
      };
      await openMain();
      await look();
      const submenus = await ed.locator('[role="menu"] [aria-haspopup="menu"]').count();
      await closeAll();
      for (let i = 0; i < submenus; i++) {
        await openMain();
        await ed.locator('[role="menu"] [aria-haspopup="menu"]').nth(i).click();
        await look();
        const inner = ed.locator('[role="menu"]').last().locator('[aria-haspopup="menu"]');
        const nested = await inner.count();
        for (let j = 0; j < nested; j++) {
          await closeAll();
          await openMain();
          await ed.locator('[role="menu"] [aria-haspopup="menu"]').nth(i).click();
          await ed.locator('[role="menu"]').last().locator('[aria-haspopup="menu"]').nth(j).click();
          await look();
        }
        await closeAll();
      }
      // Every panel, shown.
      await ed.locator('.bar [aria-haspopup="menu"]:not(.doc-btn):not(.zen-btn)').first().click();
      await look();
      for (const row of await ed.getByRole("menuitemcheckbox").all()) {
        if ((await row.getAttribute("aria-checked")) === "false") await row.click();
      }
      await closeAll();
      await look();
      // Each tool and its options; a stroke, so Undo names a step; a layer, a frame and a selection.
      const canvas = ed.locator(".stage canvas");
      await canvas.click({ position: { x: 300, y: 300 } });
      await look();
      for (const key of ["e", "g", "i", "l", "u", "m", "w", "v", "h", "b"]) {
        await page.keyboard.press(key);
        await look();
      }
      await page.keyboard.press("Shift+N");
      await page.keyboard.press("Alt+N");
      await look();
      await page.keyboard.press("ControlOrMeta+a");
      await look();
      await page.keyboard.press("ControlOrMeta+d");
      // The dialogs.
      await page.keyboard.press("ControlOrMeta+Shift+E");
      await expect(ed.getByRole("dialog")).toBeVisible();
      await look();
      await closeAll();
      await page.keyboard.press("ControlOrMeta+Alt+n");
      await expect(ed.getByRole("dialog")).toBeVisible();
      await look();
      await closeAll();
      await canvas.click({ position: { x: 5, y: 5 }, button: "right" });
      await look();
      await closeAll();
      // The shortcuts dialog names every action.
      await page.keyboard.press("?");
      await expect(ed.getByRole("dialog")).toBeVisible();
      await look();
      expect([...found]).toEqual([]);
      // The tour is worth something only while it reaches a good part of the interface.
      expect(seen.size).toBeGreaterThan(180);
      expect(errors).toEqual([]);
    });
  }
});

test.describe("an embedded editor", () => {
  test("follows the host, keeps to its own element and stores nothing", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(String(error)));
    await page.goto("healthz");
    await page.evaluate(() => {
      document.documentElement.lang = "sv";
      localStorage.clear();
    });
    const result = await page.evaluate(async () => {
      const { createPixelEditor }: typeof import("../../src/index.js") = await import("/lib/index.js" as string);
      document.body.replaceChildren();
      const hosts = ["fr", "ko"].map(() => {
        const host = document.createElement("div");
        host.style.height = "45vh";
        document.body.append(host);
        return host;
      });
      const changes: string[] = [];
      const [first, second] = await Promise.all([
        createPixelEditor(hosts[0]!, { locale: "fr", onLocaleChange: (locale) => changes.push(`first:${locale}`) }),
        createPixelEditor(hosts[1]!, { locale: "ko" }),
      ]);
      const lang = (el: Element) => el.shadowRoot!.querySelector(".app")!.getAttribute("lang");
      const before = [lang(first), lang(second)];
      await first.setLocale("pt-PT");
      const after = [lang(first), lang(second)];
      await first.setLocale("xx");
      return {
        before, after, unknown: lang(first), changes,
        page: document.documentElement.lang,
        stored: Object.keys(localStorage),
        menu: !!first.shadowRoot!.querySelector(".doc-btn"),
      };
    });
    expect(result.before).toEqual(["fr", "ko"]);
    expect(result.after).toEqual(["pt-BR", "ko"]);
    expect(result.unknown).toBe("en");
    expect(result.changes).toEqual(["first:pt-BR", "first:en"]);
    expect(result.page).toBe("sv");
    expect(result.stored).toEqual([]);
    expect(errors).toEqual([]);
    // The second editor is in Korean, with no language menu unless the host asks for one.
    const second = page.locator("pixiful-editor").nth(1);
    expect(leftovers(await second.evaluate((el) => {
      const out: [string, string][] = [];
      for (const node of el.shadowRoot!.querySelectorAll("[aria-label]")) out.push([node.getAttribute("aria-label")!.trim(), node.localName]);
      return out;
    }), "ko")).toEqual([]);
    await second.locator(".doc-btn").click();
    await second.getByRole("menuitem").nth(0).waitFor();
    const ko = catalog("src/locales", "ko");
    await expect(second.getByRole("menuitem", { name: `${ko["language.menu"]} · Language`, exact: true })).toHaveCount(0);
  });
});

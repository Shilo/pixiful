/**
 * Enhance prompt beside the Generate words: usable only with words, the rewrite replaces them in sight as one
 * step Ctrl+Z takes back, Esc stops it, a failure says so, and Generate then sends the new words. Also in the
 * folded ▾ sheet of a tiny touch embed and on phones (44 px targets, no overflow). Every request is mocked.
 */
import { expect, test, type Page } from "@playwright/test";
import { defaultReply, mockProviders, prompt, setUpKey, type Seen } from "./ai-helpers.js";
import { drawLine, openApp, shadow } from "./helpers.js";

test.use({ serviceWorkers: "block" });
test.skip(({ browserName }) => browserName !== "chromium", "mocked network flows run once");

const KEY = "pl-test-KEYMARKER-1234";
const ENHANCED = "A small knight in silver plate armor with a red plume";
const isEnhance = (s: Seen) => /\/(enhance-pixen-prompt|enhance-animation-v3-prompt|image-to-text)$/.test(s.path);

/** PixelLab, with the enhancer answering `enhance` (or waiting for `gate.open()` while `gate.hold` is set). */
function provider(enhance: () => { status?: number; json: unknown } = () => ({ json: { enhanced_prompt: ENHANCED, usage: { type: "usd", usd: 0.0003 } } })) {
  const gate = { hold: false, open: () => {} };
  const handle = async (req: Seen) => {
    if (isEnhance(req)) {
      if (gate.hold) await new Promise<void>((r) => { gate.open = r; });
      return enhance();
    }
    return defaultReply(req);
  };
  return { gate, handle };
}

async function start(page: Page, handle = provider().handle): Promise<Seen[]> {
  const seen = await mockProviders(page, handle);
  await page.addInitScript(() => localStorage.setItem("pixiful:ai:notice:pixellab", "1"));
  await openApp(page);
  await setUpKey(page, "PixelLab", KEY);
  return seen;
}

const button = (page: Page) => shadow(page).locator(".ai-enhance");

test.describe("Enhance prompt", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("usable only with words; the rewrite replaces them, Ctrl+Z brings them back, and Generate sends what is there", async ({ page }) => {
    const seen = await start(page);
    const b = button(page);
    await expect(b).toBeVisible();
    await expect(b).toHaveAttribute("aria-label", "Enhance prompt");
    await expect(b).toHaveAttribute("aria-disabled", "true");
    await expect(b).toHaveAttribute("data-tip", /Type some words first/);
    // Pressed while unusable it only says why (aria-disabled: Playwright won't click it without force).
    await b.click({ force: true });
    expect(seen.filter(isEnhance)).toHaveLength(0);
    await prompt(page).fill("   ");
    await expect(b).toHaveAttribute("aria-disabled", "true");
    await prompt(page).fill("a knight");
    await expect(b).not.toHaveAttribute("aria-disabled");
    // Nothing but the words goes to PixelLab for something new.
    await expect(b).toHaveAttribute("data-tip", /Sends\syour\swords\sto\sPixelLab\s·\sunder\s0\.1¢/);
    await b.click();
    await expect(prompt(page)).toHaveValue(ENHANCED);
    await expect(shadow(page).locator(".ai-offer")).toContainText(/Prompt\senhanced\s·\s0\.1¢/);
    // Enhancing the rewrite again waits until the words change.
    await expect(b).toHaveAttribute("aria-disabled", "true");
    await expect(b).toHaveAttribute("data-tip", /Already enhanced/);
    const sent = seen.filter(isEnhance);
    expect(sent).toHaveLength(1);
    expect(JSON.parse(sent[0]!.body)).toMatchObject({ description: "a knight", image_size: { width: 32, height: 32 }, no_background: true });
    // One step back in the field itself.
    await prompt(page).focus();
    await page.keyboard.press("Control+z");
    await expect(prompt(page)).toHaveValue("a knight");
    await expect(b).not.toHaveAttribute("aria-disabled");
    await page.keyboard.press("Control+y");
    await expect(prompt(page)).toHaveValue(ENHANCED);
    // Generate sends the words as they are now: the rewrite, never by itself.
    await prompt(page).press("Enter");
    await expect(shadow(page).getByRole("button", { name: "Keep" })).toBeVisible();
    const run = seen.filter((s) => s.method === "POST" && !isEnhance(s));
    expect(run).toHaveLength(1);
    expect(JSON.parse(run[0]!.body).description).toBe(ENHANCED);
  });

  test("the notice's Undo brings the words back", async ({ page }) => {
    await start(page);
    await prompt(page).fill("a knight");
    await button(page).click();
    await expect(prompt(page)).toHaveValue(ENHANCED);
    await shadow(page).locator(".ai-offer").getByRole("button", { name: "Undo" }).click();
    await expect(prompt(page)).toHaveValue("a knight");
  });

  test("a rewrite too long for the field is cut at a sentence, flashed, and the whole one is a step back", async ({ page }) => {
    const first = "A small knight in silver plate armor with a red plume on the helmet.";
    const full = `${first} ${"He holds a long sword and a round wooden shield. ".repeat(14).trim()}`;
    await start(page, provider(() => ({ json: { enhanced_prompt: full, usage: { type: "usd", usd: 0.0003 } } })).handle);
    await prompt(page).fill("a knight");
    const cut = prompt(page).evaluate((el) => new Promise<boolean>((done) => {
      new MutationObserver(() => el.classList.contains("ai-cut") && done(true)).observe(el, { attributes: true });
    }));
    await button(page).click();
    // Fast takes 500 characters: the last whole sentence that fits.
    await expect(prompt(page)).not.toHaveValue("a knight");
    const value = await prompt(page).inputValue();
    expect(value.length).toBeLessThanOrEqual(500);
    expect(value).toMatch(/^A small knight.*\.$/);
    expect(full.startsWith(value)).toBe(true);
    expect(await cut).toBe(true);
    await expect(shadow(page).locator(".ai-offer")).toContainText(/Shortened\sto\sfit\s500\scharacters\s·\s0\.1¢/);
    // Ctrl+Z: the whole rewrite, then the words typed.
    await prompt(page).focus();
    await page.keyboard.press("Control+z");
    await expect(prompt(page)).toHaveValue(full);
    await page.keyboard.press("Control+z");
    await expect(prompt(page)).toHaveValue("a knight");
    await page.keyboard.press("Control+y");
    await page.keyboard.press("Control+y");
    await expect(prompt(page)).toHaveValue(value);
    // The notice's Undo, with the field still focused: the grown words stop short of the notice.
    await expect(prompt(page)).toBeFocused();
    const notice = (await shadow(page).locator(".ai-offer").boundingBox())!;
    const field = (await prompt(page).boundingBox())!;
    expect(field.y + field.height <= notice.y || notice.y + notice.height <= field.y).toBe(true);
    await shadow(page).locator(".ai-offer").getByRole("button", { name: "Undo" }).click();
    await expect(prompt(page)).toHaveValue(full);
  });

  test("a double-click starts it once and never stops it", async ({ page }) => {
    const { gate, handle } = provider();
    const seen = await start(page, handle);
    gate.hold = true;
    await prompt(page).fill("a knight");
    await button(page).dblclick();
    await expect(button(page)).toHaveAttribute("aria-label", "Stop enhancing");
    await page.waitForTimeout(100);
    await expect(button(page)).toHaveAttribute("aria-label", "Stop enhancing");
    gate.open();
    await expect(prompt(page)).toHaveValue(ENHANCED);
    expect(seen.filter(isEnhance)).toHaveLength(1);
  });

  test("the first rewrite with a provider shows its notice, as a run does", async ({ page }) => {
    const { gate, handle } = provider();
    await start(page, handle);
    // Saving the key accepted the notice; forget that so the first-use notice shows (as in a11y.spec.ts).
    await page.evaluate(() => localStorage.removeItem("pixiful:ai:notice:pixellab"));
    gate.hold = true;
    await prompt(page).fill("a knight");
    await button(page).click();
    // Shown while it works, as a run's is.
    await expect(shadow(page).locator(".ai-offer")).toContainText(/Enhancing the words with PixelLab\./);
    gate.open();
    await expect(prompt(page)).toHaveValue(ENHANCED);
  });

  test("a rewrite that arrives after focus left the words never takes focus back", async ({ page }) => {
    const { gate, handle } = provider();
    await start(page, handle);
    gate.hold = true;
    await prompt(page).fill("a knight");
    await button(page).click();
    await expect(button(page)).toHaveAttribute("aria-label", "Stop enhancing");
    const canvas = shadow(page).locator(".stage canvas");
    await canvas.focus();
    gate.open();
    await expect(prompt(page)).toHaveValue(ENHANCED);
    await expect(canvas).toBeFocused();
    // The notice's Undo still brings the words back.
    await shadow(page).locator(".ai-offer").getByRole("button", { name: "Undo" }).click();
    await expect(prompt(page)).toHaveValue("a knight");
  });

  test("another tool stops it; a box drawn meanwhile drops a late rewrite", async ({ page }) => {
    const { gate, handle } = provider();
    await start(page, handle);
    const ed = shadow(page);
    gate.hold = true;
    await prompt(page).fill("a knight");
    await button(page).click();
    await expect(button(page)).toHaveAttribute("aria-label", "Stop enhancing");
    await ed.locator(".stage canvas").focus();
    await page.keyboard.press("b");
    await expect(ed.locator(".toast", { hasText: "Enhancing stopped. The words are as they were." })).toBeVisible();
    gate.open();
    await page.keyboard.press("p");
    await expect(prompt(page)).toHaveValue("a knight");
    // The box changes while it works: the rewrite was for another request.
    gate.hold = true;
    await button(page).click();
    await expect(button(page)).toHaveAttribute("aria-label", "Stop enhancing");
    await ed.locator(".stage canvas").focus();
    await page.keyboard.press("Control+a");
    gate.open();
    await expect(ed.locator(".toast", { hasText: /rewrite\swas\sdropped/ })).toBeVisible();
    await expect(prompt(page)).toHaveValue("a knight");
  });

  test("a rewrite that comes back after the model changed is dropped", async ({ page }) => {
    const { gate, handle } = provider();
    await start(page, handle);
    gate.hold = true;
    await prompt(page).fill("a knight");
    await button(page).click();
    await expect(button(page)).toHaveAttribute("aria-label", "Stop enhancing");
    const ed = shadow(page);
    await ed.getByRole("button", { name: "Tool options" }).first().click();
    await ed.getByRole("radio", { name: "Best", exact: true }).click();
    await page.keyboard.press("Escape");
    gate.open();
    await expect(ed.locator(".toast", { hasText: /rewrite\swas\sdropped/ })).toBeVisible();
    await expect(prompt(page)).toHaveValue("a knight");
  });

  test("while it works the words can't change and Generate waits; Esc stops it and keeps the words", async ({ page }) => {
    const { gate, handle } = provider();
    const seen = await start(page, handle);
    gate.hold = true;
    await prompt(page).fill("a knight");
    await button(page).click();
    await expect(button(page)).toHaveAttribute("aria-label", "Stop enhancing");
    await expect(button(page)).toHaveAttribute("aria-busy", "");
    await expect(prompt(page)).toHaveJSProperty("readOnly", true);
    await expect(shadow(page).locator(".ai-go")).toHaveAttribute("aria-disabled", "true");
    await prompt(page).focus();
    await prompt(page).press("Enter");
    await prompt(page).press("Escape");
    await expect(shadow(page).locator(".toast", { hasText: "Enhancing stopped. The words are as they were." })).toBeVisible();
    await expect(prompt(page)).toHaveValue("a knight");
    await expect(prompt(page)).toHaveJSProperty("readOnly", false);
    await expect(button(page)).toHaveAttribute("aria-label", "Enhance prompt");
    // Enter while it worked sent no picture run.
    expect(seen.filter((s) => s.method === "POST" && !isEnhance(s))).toHaveLength(0);
    gate.open();
    // A late answer never lands.
    await page.waitForTimeout(300);
    await expect(prompt(page)).toHaveValue("a knight");
    // Pressing it again while it works stops it too.
    gate.hold = true;
    await button(page).click();
    await expect(button(page)).toHaveAttribute("aria-label", "Stop enhancing");
    await button(page).click();
    await expect(prompt(page)).toHaveValue("a knight");
    gate.open();
  });

  test("a failure says what went wrong and keeps the words", async ({ page }) => {
    await start(page, provider(() => ({ status: 402, json: { detail: "Not enough credits for this." } })).handle);
    await prompt(page).fill("a knight");
    await button(page).click();
    await expect(shadow(page).locator(".ai-float-text")).toHaveText("Not enough credits for this.");
    await expect(prompt(page)).toHaveValue("a knight");
    // The card offers no Try again (it would repeat a picture, not the rewrite).
    await expect(shadow(page).locator(".ai-float").getByRole("button", { name: /Try again/ })).toHaveCount(0);
  });

  test("an edit sends the art to image-to-text; an action that can't enhance says why; Make it move can", async ({ page }) => {
    const seen = await start(page, provider(() => ({ json: { text: "Add a red hat on top of the head.", enhanced_prompt: ENHANCED } })).handle);
    const ed = shadow(page);
    // Art to change, then back to Generate.
    await ed.locator(".stage canvas").focus();
    await page.keyboard.press("b");
    await drawLine(page, [8, 8], [20, 20]);
    await page.keyboard.press("p");
    // A change to the art: the art goes along, to image-to-text.
    await prompt(page).fill("add a hat");
    await expect(button(page)).toHaveAttribute("data-tip", /Sends\syour\swords\sand\sthe\sart\sto\sPixelLab/);
    await button(page).click();
    await expect(prompt(page)).toHaveValue("Add a red hat on top of the head.");
    const asked = seen.filter(isEnhance).at(-1)!;
    expect(asked.path).toMatch(/\/image-to-text$/);
    expect(JSON.parse(asked.body)).toMatchObject({ image: { type: "base64", format: "png" }, prompt: expect.stringContaining('"add a hat"') });
    const pick = async (name: string) => {
      await ed.getByRole("button", { name: "Tool options" }).first().click();
      const more = ed.getByRole("button", { name: "More" });
      if ((await more.getAttribute("aria-expanded")) !== "true") await more.click();
      await ed.getByRole("radio", { name: new RegExp(`^${name}…?$`) }).click();
      if (await ed.locator(".options-pop").count()) await page.keyboard.press("Escape");
      await expect(ed.locator(".options-pop")).toHaveCount(0);
    };
    await pick("Redraw at a new size");
    await prompt(page).fill("a knight");
    await expect(button(page)).toHaveAttribute("aria-disabled", "true");
    await expect(button(page)).toHaveAttribute("data-tip", /PixelLab can't enhance the words for Redraw at a new size/);
    await pick("Make it move");
    await prompt(page).fill("jump");
    await expect(button(page)).not.toHaveAttribute("aria-disabled");
  });
});

/** Every visible control of the options bar lies inside it; returns their boxes. */
async function insideBar(page: Page) {
  const ed = shadow(page);
  await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
  const bar = (await ed.locator(".bar.ctx").boundingBox())!;
  const out = [];
  for (const el of await ed.locator(".ai-bar button, .ai-bar .ai-fee, .ai-bar .ai-prompt").all()) {
    const r = await el.boundingBox();
    if (!r || !r.width || !(await el.isVisible())) continue;
    const name = (await el.getAttribute("aria-label")) ?? "";
    const button = (await el.evaluate((e) => e.tagName)) === "BUTTON";
    expect(r.x, name).toBeGreaterThanOrEqual(bar.x - 0.5);
    expect(r.x + r.width, name).toBeLessThanOrEqual(bar.x + bar.width + 0.5);
    out.push({ name, button, ...r });
  }
  return out;
}

test.describe("Enhance prompt on phones (touch)", () => {
  test.use({ hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  for (const [width, height] of [[320, 560], [375, 812]] as const) {
    test(`at ${width}×${height} it is a 44 px target inside the field's end, with nothing overflowing`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await start(page);
      const ed = shadow(page);
      // The bar stays in the options bar where it fits; with wider fonts (Linux's DejaVu Sans) it may fold into
      // ▾, and then the button is checked in the sheet the same way.
      const folded = await ed.locator(".bar.ctx[data-launcher]").count() > 0;
      if (folded) {
        await ed.getByRole("button", { name: "Tool options" }).first().tap();
        await expect(ed.locator(".options-pop .ai-bar .ai-prompt")).toBeVisible();
        // Measured once the sheet has stopped scaling in.
        await ed.locator(".options-pop").evaluate((el) => Promise.all((el.getRootNode() as ShadowRoot).getAnimations()
          .filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => {}))));
      }
      const row = ed.locator(folded ? ".options-pop .ai-bar" : ".bar.ctx .ai-bar");
      const field = row.locator(".ai-prompt");
      await expect(field).toBeVisible();
      await field.fill("a knight");
      const b = row.locator(".ai-enhance");
      await expect(b).toBeVisible();
      await expect(b).not.toHaveAttribute("aria-disabled");
      if (!folded) {
        const boxes = await insideBar(page);
        for (const c of boxes) if (c.button) expect(Math.min(c.width, c.height), c.name).toBeGreaterThanOrEqual(43.5);
      }
      const r = (await b.boundingBox())!;
      expect(Math.min(r.width, r.height)).toBeGreaterThanOrEqual(44);
      // Inside the field, at its end.
      const f = (await field.boundingBox())!;
      expect(r.x).toBeGreaterThanOrEqual(f.x);
      expect(r.x + r.width).toBeLessThanOrEqual(f.x + f.width + 0.5);
      expect(r.y + r.height / 2).toBeGreaterThan(f.y);
      expect(r.y + r.height / 2).toBeLessThan(f.y + f.height);
      // Inside the page, and the row holds its content: nothing scrolls inside it.
      expect(r.x + r.width).toBeLessThanOrEqual(width + 0.5);
      expect(await row.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
      await b.tap();
      await expect(field).toHaveValue(ENHANCED);
    });
  }
});

test.describe("Enhance prompt in the folded sheet (touch)", () => {
  // 260 px: since Generate is an icon, a 280 px editor keeps the whole bar on one row (ai.spec.ts, M2).
  test.use({ viewport: { width: 260, height: 280 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  test("a tiny embed folds the bar into ▾, and the rewrite works there", async ({ page }) => {
    await start(page);
    const ed = shadow(page);
    // Best's longer price leaves a 260 px options bar no room: the bar folds into the ▾ sheet (as in ai.spec.ts, M2).
    await ed.getByRole("button", { name: "Tool options" }).first().tap();
    await ed.getByRole("radio", { name: "Best", exact: true }).tap();
    await page.keyboard.press("Escape");
    await expect(ed.locator(".bar.ctx")).toHaveAttribute("data-launcher");
    await ed.getByRole("button", { name: "Tool options" }).first().tap();
    const row = ed.locator(".options-pop .ai-bar");
    await expect(row.locator(".ai-prompt")).toBeVisible();
    await row.locator(".ai-prompt").fill("a knight");
    const b = row.locator(".ai-enhance");
    await expect(b).toBeVisible();
    await expect(b).not.toHaveAttribute("aria-disabled");
    // Measured once the sheet has stopped scaling in.
    await row.evaluate((el) => Promise.all((el.getRootNode() as ShadowRoot).getAnimations()
      .filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => {}))));
    const r = (await b.boundingBox())!;
    const f = (await row.locator(".ai-prompt").boundingBox())!;
    expect(Math.min(r.width, r.height)).toBeGreaterThanOrEqual(44);
    expect(r.x).toBeGreaterThanOrEqual(f.x);
    expect(r.x + r.width).toBeLessThanOrEqual(f.x + f.width + 0.5);
    // On the field's row of the wrapping sheet, not wrapped below it.
    expect(r.y + r.height / 2).toBeGreaterThan(f.y);
    expect(r.y + r.height / 2).toBeLessThan(f.y + f.height);
    await b.tap();
    await expect(row.locator(".ai-prompt")).toHaveValue(ENHANCED);
  });
});

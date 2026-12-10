import { devices, expect, test, type Locator, type Page } from "@playwright/test";
import { expectNoErrors, openApp, shadow } from "./helpers.js";

const isFullscreen = (page: Page) => page.evaluate(() => document.fullscreenElement?.localName ?? null);

/** Opens View, then its Screen submenu where full screen is offered (else View holds a lone Zen mode row). */
async function view(editor: Locator): Promise<Locator> {
  await editor.locator(".doc-btn").click();
  await editor.getByRole("menuitem", { name: "View", exact: true }).click();
  const viewMenu = editor.getByRole("menu", { name: "View", exact: true });
  await expect(viewMenu.getByRole("menuitem", { name: "Zoom", exact: true })).toBeVisible();
  const screen = viewMenu.getByRole("menuitem", { name: "Screen", exact: true });
  if (!(await screen.count())) return viewMenu;
  await screen.click();
  return editor.getByRole("menu", { name: "Screen", exact: true });
}

/** Main › View › Screen is three menus deep; each Escape closes one. */
async function closeMenus(page: Page) {
  const editor = shadow(page);
  for (let i = 0; i < 4 && (await editor.getByRole("menu").count()); i++) await page.keyboard.press("Escape");
  await expect(editor.getByRole("menu")).toHaveCount(0);
}

async function embed(page: Page, options: Record<string, unknown> = {}) {
  await page.goto("healthz");
  await page.evaluate(async (options) => {
    const modulePath = "/lib/index.js";
    const { createPixelEditor }: typeof import("../../src/index.js") = await import(modulePath);
    const box = document.createElement("div");
    box.style.cssText = "width:640px;height:480px";
    document.body.replaceChildren(box);
    await createPixelEditor(box, options);
  }, options);
  return page.locator("pixiful-editor");
}

test.describe("standalone app", () => {
  test("View enters and exits page full screen and follows outside changes", async ({ page }) => {
    const { errors } = await openApp(page);
    const editor = shadow(page);
    test.skip(!(await page.evaluate(() => document.fullscreenEnabled)), "Fullscreen is unavailable");

    let menu = await view(editor);
    const enter = menu.getByRole("menuitem", { name: "Enter full screen" });
    await expect(enter).toBeVisible();
    await expect(menu.getByRole("menuitem", { name: "Exit full screen" })).toHaveCount(0);
    // View → Screen (after Panels) holds Zen mode, then full screen.
    const names = await menu.locator("[role^=menuitem]").evaluateAll((rows) => rows.map((row) => (row.textContent ?? "").trim()));
    expect(names[0]).toMatch(/^Zen mode/);
    expect(names[1]).toMatch(/^Enter full screen/);
    const viewNames = await editor.getByRole("menu", { name: "View", exact: true }).locator(":scope > [role^=menuitem]")
      .evaluateAll((rows) => rows.map((row) => (row.textContent ?? "").trim()));
    expect(viewNames[viewNames.findIndex((name) => name.startsWith("Screen")) - 1]).toMatch(/^Canvas background/);
    await expect(enter.locator(".kbd")).toHaveText(process.platform === "darwin" ? "⌃⌘F" : "F11");
    await enter.click();
    // The whole page is full screen, so app-level notices stay visible.
    await expect.poll(() => isFullscreen(page)).toBe("html");
    await expect(editor.getByRole("menu", { name: "Main" })).toHaveCount(0);

    menu = await view(editor);
    await menu.getByRole("menuitem", { name: "Exit full screen" }).click();
    await expect.poll(() => isFullscreen(page)).toBeNull();

    // Leaving full screen another way (Esc, F11 or the browser) updates the row.
    menu = await view(editor);
    await menu.getByRole("menuitem", { name: "Enter full screen" }).click();
    await expect.poll(() => isFullscreen(page)).toBe("html");
    await page.evaluate(() => document.exitFullscreen());
    await expect.poll(() => isFullscreen(page)).toBeNull();
    menu = await view(editor);
    await expect(menu.getByRole("menuitem", { name: "Enter full screen" })).toBeVisible();
    await closeMenus(page);

    // Entering full screen another way shows Exit.
    await page.evaluate(() => document.documentElement.requestFullscreen());
    await expect.poll(() => isFullscreen(page)).toBe("html");
    menu = await view(editor);
    await menu.getByRole("menuitem", { name: "Exit full screen" }).click();
    await expect.poll(() => isFullscreen(page)).toBeNull();
    await expectNoErrors(errors);
  });

  test("Esc keeps page full screen in Chromium while it closes menus", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "Keyboard Lock is Chromium-only");
    await openApp(page);
    const editor = shadow(page);
    await page.evaluate(() => {
      const keyboard = (navigator as unknown as { keyboard: { lock(keys: string[]): Promise<void>; unlock(): void } }).keyboard;
      const w = window as unknown as { locks: string[] };
      w.locks = [];
      const lock = keyboard.lock.bind(keyboard);
      const unlock = keyboard.unlock.bind(keyboard);
      keyboard.lock = (keys) => (w.locks.push(keys.join()), lock(keys));
      keyboard.unlock = () => (w.locks.push("unlock"), unlock());
    });
    const locks = () => page.evaluate(() => (window as unknown as { locks: string[] }).locks);
    await (await view(editor)).getByRole("menuitem", { name: "Enter full screen" }).click();
    await expect.poll(() => isFullscreen(page)).toBe("html");
    await expect.poll(locks).toEqual(["Escape"]);
    await editor.locator(".doc-btn").click();
    await expect(editor.getByRole("menu", { name: "Main" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(editor.getByRole("menu", { name: "Main" })).toHaveCount(0);
    expect(await isFullscreen(page)).toBe("html");
    await (await view(editor)).getByRole("menuitem", { name: "Exit full screen" }).click();
    await expect.poll(() => isFullscreen(page)).toBeNull();
    await expect.poll(locks).toEqual(["Escape", "unlock"]);
  });

  test("F11 browser full screen shows Exit and names the key", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "Browser full screen is driven through the Chromium DevTools protocol");
    const { errors } = await openApp(page);
    const editor = shadow(page);
    const cdp = await page.context().newCDPSession(page);
    const { windowId } = await cdp.send("Browser.getWindowForTarget");
    await cdp.send("Browser.setWindowBounds", { windowId, bounds: { windowState: "fullscreen" } });
    try {
      await expect.poll(() => page.evaluate(() => matchMedia("(display-mode: fullscreen)").matches)).toBe(true);
      expect(await isFullscreen(page)).toBeNull();
      const menu = await view(editor);
      const exit = menu.getByRole("menuitem", { name: "Exit full screen" });
      await expect(menu.getByRole("menuitem", { name: "Enter full screen" })).toHaveCount(0);
      await exit.click();
      const key = process.platform === "darwin" ? "⌃⌘F" : "F11";
      await expect(editor.locator(".toast").filter({ hasText: `Press ${key} to exit full screen.` })).toBeVisible();
      expect(await page.evaluate(() => matchMedia("(display-mode: fullscreen)").matches)).toBe(true);
    } finally {
      await cdp.send("Browser.setWindowBounds", { windowId, bounds: { windowState: "normal" } });
    }
    await expect.poll(() => page.evaluate(() => matchMedia("(display-mode: fullscreen)").matches)).toBe(false);
    await expect((await view(editor)).getByRole("menuitem", { name: "Enter full screen" })).toBeVisible();
    await expectNoErrors(errors);
  });

  test("hides the row where the browser cannot go full screen, like iPhone Safari", async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(Document.prototype, "fullscreenEnabled", { get: () => false }));
    await openApp(page);
    const menu = await view(shadow(page));
    await expect(menu.getByRole("menuitemcheckbox", { name: "Zen mode" })).toBeVisible();
    await expect(menu.getByRole("menuitem", { name: /full screen/ })).toHaveCount(0);
  });
});

test.describe("phone", () => {
  const { defaultBrowserType: _, ...pixel } = devices["Pixel 7"];
  test.use(pixel);

  test("a touch phone without F11 enters and exits full screen from View", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "Android Chrome is the phone browser with page full screen");
    await openApp(page);
    const editor = shadow(page);
    let menu = await view(editor);
    const enter = menu.getByRole("menuitem", { name: "Enter full screen" });
    await expect(enter.locator(".kbd")).toBeHidden();
    await enter.tap();
    await expect.poll(() => isFullscreen(page)).toBe("html");
    menu = await view(editor);
    await menu.getByRole("menuitem", { name: "Exit full screen" }).tap();
    await expect.poll(() => isFullscreen(page)).toBeNull();
  });
});

test.describe("embedded editor", () => {
  test("fills the screen with the editor element by default", async ({ page }) => {
    const editor = await embed(page);
    test.skip(!(await page.evaluate(() => document.fullscreenEnabled)), "Fullscreen is unavailable");
    await (await view(editor)).getByRole("menuitem", { name: "Enter full screen" }).click();
    await expect.poll(() => isFullscreen(page)).toBe("pixiful-editor");
    await expect(editor.locator(".doc-btn")).toBeInViewport();
    await (await view(editor)).getByRole("menuitem", { name: "Exit full screen" }).click();
    await expect.poll(() => isFullscreen(page)).toBeNull();
  });

  test("leaves the row out when the host turns it off", async ({ page }) => {
    const editor = await embed(page, { fullscreen: false });
    const menu = await view(editor);
    await expect(menu.getByRole("menuitemcheckbox", { name: "Zen mode" })).toBeVisible();
    await expect(menu.getByRole("menuitem", { name: /full screen/ })).toHaveCount(0);
  });

  test("is hidden in an iframe that does not allow full screen", async ({ page }) => {
    await page.goto("healthz");
    await page.setContent(`<iframe src="/pixiful/" allow="fullscreen 'none'" style="width:900px;height:700px" title="Pixiful"></iframe>`);
    const frame = page.frameLocator("iframe");
    const editor = frame.locator("pixiful-editor");
    await expect(editor.locator(".doc-btn")).toBeVisible({ timeout: 15_000 });
    const menu = await view(editor);
    await expect(menu.getByRole("menuitemcheckbox", { name: "Zen mode" })).toBeVisible();
    await expect(menu.getByRole("menuitem", { name: /full screen/ })).toHaveCount(0);
  });
});

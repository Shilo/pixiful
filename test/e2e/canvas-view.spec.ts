/**
 * Canvas view state: the transparency backdrop, the opt-in pixel grid and the
 * View menu that exposes them. These are presentation only and must never touch
 * the artwork, its export, history, or a host's save.
 */
import { expect, test, type Page } from "@playwright/test";
import { openApp, click, pixelAt, shadow } from "./helpers.js";

const DARK_A = [0x53, 0x53, 0x5a, 255];
const DARK_B = [0x49, 0x49, 0x4f, 255];
const LIGHT_A = [255, 255, 255, 255];
const LIGHT_B = [0xf0, 0xf0, 0xf4, 255];

/** Two frames so a view change never lands before the canvas has painted. */
async function settle(page: Page) {
  await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
}

/** A device-pixel sample from an editor canvas, addressed by document pixel. */
async function sampleDoc(page: Page, x: number, y: number, host = "pixiful-editor"): Promise<number[]> {
  return page.evaluate(([hostSel, dx, dy]) => {
    const canvas = document.querySelector(hostSel)!.shadowRoot!.querySelector(".stage canvas") as HTMLCanvasElement;
    const [panX, panY, zoom] = canvas.dataset.view!.split(",").map(Number) as [number, number, number, number, number, number];
    const ctx = canvas.getContext("2d")!;
    const px = Math.floor(panX! + (dx! + 0.5) * zoom!);
    const py = Math.floor(panY! + (dy! + 0.5) * zoom!);
    return [...ctx.getImageData(px, py, 1, 1).data] as number[];
  }, [host, x, y] as const);
}

/** A device-pixel sample at an exact document edge (the grid line). */
async function sampleEdge(page: Page, x: number, y: number, host = "pixiful-editor"): Promise<number[]> {
  return page.evaluate(([hostSel, dx, dy]) => {
    const canvas = document.querySelector(hostSel)!.shadowRoot!.querySelector(".stage canvas") as HTMLCanvasElement;
    const [panX, panY, zoom] = canvas.dataset.view!.split(",").map(Number) as [number, number, number, number, number, number];
    const ctx = canvas.getContext("2d")!;
    return [...ctx.getImageData(Math.floor(panX! + dx! * zoom!), Math.floor(panY! + dy! * zoom!), 1, 1).data] as number[];
  }, [host, x, y] as const);
}

async function openView(page: Page) {
  const editor = shadow(page);
  const menu = editor.getByRole("menu");
  await editor.locator(".doc-btn").click();
  await menu.getByRole("menuitem", { name: "View", exact: true }).click();
  return menu;
}

async function background(page: Page, name: "Match theme" | "Light" | "Dark") {
  const menu = await openView(page);
  await menu.getByRole("menuitem", { name: "Background", exact: true }).click();
  await menu.getByRole("menuitemradio", { name, exact: true }).click();
}

test.describe("transparency backdrop and pixel grid", () => {
  test("the default is a coarse checker anchored to artwork, with no pixel grid", async ({ page }) => {
    await openApp(page);
    await page.evaluate(() => document.querySelector("pixiful-editor")!.setAttribute("theme", "dark"));
    await settle(page);

    // Eight artwork pixels per cell: the first 8×8 block is one tone, its neighbour the other,
    // in both axes, wherever the artwork sits in the viewport.
    expect(await sampleDoc(page, 4, 4)).toEqual(DARK_A);
    expect(await sampleDoc(page, 12, 4)).toEqual(DARK_B);
    expect(await sampleDoc(page, 4, 12)).toEqual(DARK_B);
    expect(await sampleDoc(page, 12, 12)).toEqual(DARK_A);

    // A doc-pixel boundary inside a checker cell still carries that cell's color.
    expect(await sampleEdge(page, 1, 4)).toEqual(DARK_A);

    // The readout opens the same Zoom commands found under View.
    const zoom = shadow(page).locator(".zoom-btn");
    await expect(zoom).toHaveAttribute("aria-label", /^Zoom: /);
    await expect(zoom.locator(".dropdown-chevron svg")).toBeVisible();
    await expect(zoom).toHaveText(/^\d+(\.\d)?×$/);
  });

  test("the View menu turns the grid on, and it reads over both checkers", async ({ page }) => {
    await openApp(page);
    await page.evaluate(() => document.querySelector("pixiful-editor")!.setAttribute("theme", "dark"));
    await settle(page);
    let menu = await openView(page);
    await expect(menu.getByRole("menuitem", { name: "Show pixel grid" })).toBeVisible();
    await expect(menu.getByRole("menuitemradio")).toHaveCount(0);
    await menu.getByRole("menuitem", { name: "Show pixel grid" }).click();
    await settle(page);

    const line = await sampleEdge(page, 1, 4);
    expect(line[0]!).toBeGreaterThan(DARK_A[0]!);

    menu = await openView(page);
    const backgroundRow = menu.getByRole("menuitem", { name: "Background", exact: true });
    await backgroundRow.press("ArrowRight");
    const matched = menu.getByRole("menuitemradio", { name: "Match theme", checked: true });
    await expect(matched).toBeFocused();
    await matched.press("Escape");
    await expect(backgroundRow).toBeFocused();
    await backgroundRow.press("Enter");
    await menu.getByRole("menuitemradio", { name: "Light", checked: false }).press("Enter");
    await expect(shadow(page).locator(".doc-btn")).toBeFocused();
    await settle(page);
    expect((await sampleEdge(page, 1, 4))[0]).toBeLessThan(LIGHT_A[0]!);

    menu = await openView(page);
    await expect(menu.getByRole("menuitem", { name: "Hide pixel grid" })).toBeVisible();
    await menu.getByRole("menuitem", { name: "Hide pixel grid" }).click();
    await settle(page);
    expect(await sampleEdge(page, 1, 4)).toEqual(LIGHT_A);

    menu = await openView(page);
    await menu.getByRole("menuitem", { name: "Zoom", exact: true }).click();
    await menu.getByRole("menuitem", { name: /Actual size/ }).click();
    menu = await openView(page);
    await menu.getByRole("menuitem", { name: "Show pixel grid" }).click();
    await expect(shadow(page).locator(".notice")).toHaveText("Zoom in to see the pixel grid");
  });

  test("light, dark and theme backgrounds stay local view state and never change the artwork", async ({ page }) => {
    await openApp(page);
    await click(page, 3, 3);
    await settle(page);

    await background(page, "Light");
    await settle(page);
    expect(await sampleDoc(page, 4, 4)).toEqual(LIGHT_A);
    expect(await sampleDoc(page, 12, 4)).toEqual(LIGHT_B);

    // The explicit choice ignores the editor theme until reset to it.
    await page.evaluate(() => document.querySelector("pixiful-editor")!.setAttribute("theme", "light"));
    await settle(page);
    expect(await sampleDoc(page, 4, 4)).toEqual(LIGHT_A);

    await background(page, "Dark");
    await settle(page);
    expect(await sampleDoc(page, 4, 4)).toEqual(DARK_A);
    expect(await sampleDoc(page, 12, 4)).toEqual(DARK_B);

    await background(page, "Match theme");
    await settle(page);
    expect(await sampleDoc(page, 4, 4)).toEqual(LIGHT_A);

    // Match theme follows the OS when the host asks for auto.
    await page.emulateMedia({ colorScheme: "dark" });
    await page.evaluate(() => document.querySelector("pixiful-editor")!.setAttribute("theme", "auto"));
    await settle(page);
    expect(await sampleDoc(page, 4, 4)).toEqual(DARK_A);
    await page.emulateMedia({ colorScheme: "light" });
    await settle(page);
    expect(await sampleDoc(page, 4, 4)).toEqual(LIGHT_A);

    // Export is untouched by any of it.
    expect(await pixelAt(page, 3, 3)).toEqual([20, 18, 28, 255]);
    expect(await pixelAt(page, 8, 8)).toEqual([0, 0, 0, 0]);
    // History is still ordinary document history.
    await expect(shadow(page).getByRole("button", { name: /^Undo/ })).toBeEnabled();
  });

  test("Layers and Animate follow the canvas checker colors and artwork dimensions", async ({ page }) => {
    await openApp(page);
    const editor = shadow(page);
    await editor.evaluate((node) => (node as unknown as { newDocument(w: number, h: number): Promise<void> }).newDocument(32, 16));
    await editor.getByRole("button", { name: "Layers", exact: true }).click();
    await editor.getByRole("button", { name: "Animate", exact: true }).click();
    const thumbs = [editor.locator(".thumb").first(), editor.locator(".frame canvas").first()];
    for (const [mode, a, b] of [
      ["Light", "rgb(255, 255, 255)", "rgb(240, 240, 244)"],
      ["Dark", "rgb(83, 83, 90)", "rgb(73, 73, 79)"],
    ] as const) {
      await background(page, mode);
      for (const thumb of thumbs) {
        await expect(thumb).toHaveCSS("background-color", a);
        await expect(thumb).toHaveCSS("background-image", new RegExp(b.replace(/[()]/g, "\\$&")));
        await expect(thumb).toHaveCSS("background-size", "50% 100%");
        const { width, height } = (await thumb.boundingBox())!;
        expect(width).toBeCloseTo(height * 2);
      }
    }
  });

  test("PNG, animated GIF and sprite sheet previews share the artwork checker", async ({ page }) => {
    await openApp(page);
    const editor = shadow(page);
    await editor.evaluate((node) => (node as unknown as { newDocument(w: number, h: number): Promise<void> }).newDocument(6, 4));
    await click(page, 2, 2);
    await editor.getByRole("button", { name: "Animate", exact: true }).click();
    await editor.getByRole("button", { name: "New frame", exact: true }).click();
    await click(page, 2, 2);

    for (const [mode, base, alternate] of [
      ["Dark", "rgb(83, 83, 90)", "rgb(73, 73, 79)"],
      ["Light", "rgb(255, 255, 255)", "rgb(240, 240, 244)"],
    ] as const) {
      await background(page, mode);
      await editor.getByRole("button", { name: "Export", exact: true }).click();
      const dialog = editor.getByRole("dialog", { name: "Export" });
      const preview = dialog.locator(".export-preview");
      const format = dialog.getByRole("combobox", { name: "Format" });
      for (const [value, width] of [["png", 6], ["gif", 6], ["spritesheet", 12]] as const) {
        await format.selectOption(value);
        await expect(preview).toHaveAttribute("width", String(width));
        await expect(preview).toHaveAttribute("height", "4");
        await expect(preview).toHaveCSS("background-color", base);
        await expect(preview).toHaveCSS("background-image", new RegExp(alternate.replace(/[()]/g, "\\$&")));
        // A 6×4 frame uses 2-pixel cells, including when laid out on the wider sheet.
        await expect.poll(async () => Number.parseFloat(await preview.evaluate((c) => getComputedStyle(c).backgroundSize))).toBeCloseTo(400 / width, 3);
        expect(await preview.evaluate((c) => (c as HTMLCanvasElement).getContext("2d")!.getImageData(0, 0, 1, 1).data[3])).toBe(0);
      }
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
    }
  });

  test("color and opacity previews use the same checker as the artwork", async ({ page }) => {
    await openApp(page);
    const editor = shadow(page);
    await editor.evaluate((node) => {
      node.style.setProperty("--pixiful-check-a", "#123456");
      node.style.setProperty("--pixiful-check-b", "#654321");
      node.setAttribute("theme", "dark");
    });
    await settle(page);
    expect(await sampleDoc(page, 4, 4)).toEqual([18, 52, 86, 255]);
    const swatch = editor.locator(".quick .swatch").first();
    expect(await swatch.evaluate((node) => getComputedStyle(node, "::before").backgroundImage)).toContain("rgb(101, 67, 33)");
    await editor.locator(".well").click();
    for (const surface of [".well .a", ".colors .target", ".colors .swatch.checks", ".preview-chip", ".alpha"]) {
      const checker = editor.locator(surface).first();
      await expect(checker).toHaveCSS("background-color", "rgb(18, 52, 86)");
      const image = await checker.evaluate((node) => getComputedStyle(node).backgroundImage);
      expect(image).toContain("linear-gradient(");
      expect(image).toContain("conic-gradient(rgb(101, 67, 33)");
    }
  });
});

test.describe("View on compact and embedded editors", () => {
  test("dropdown chevrons align and compact File uses the same hamburger as Hide controls", async ({ page }) => {
    await openApp(page);
    const editor = shadow(page);
    const doc = editor.locator(".doc-btn");
    const geometry = (trigger: typeof doc) => trigger.evaluate((button) => {
      const bounds = button.getBoundingClientRect();
      const content = button.querySelector(".dropdown-content")!.getBoundingClientRect();
      const arrow = button.querySelector(".dropdown-chevron svg")!.getBoundingClientRect();
      return { width: Math.round(arrow.width), height: Math.round(arrow.height), inset: Math.round(bounds.right - arrow.right),
        offset: Math.round(arrow.top + arrow.height / 2 - (bounds.top + bounds.height / 2)), gap: Math.round(arrow.left - content.right) };
    });
    const expected = { width: 14, height: 14, inset: 6, offset: 0, gap: 4 };
    for (const trigger of [doc, editor.locator(".tool-options-trigger:visible"), editor.locator(".zoom-btn")]) {
      expect(await geometry(trigger)).toEqual(expected);
    }

    await click(page, 3, 3);
    await expect(doc.locator(".dot")).toBeVisible();
    expect(await geometry(doc)).toEqual(expected);
    await page.setViewportSize({ width: 420, height: 680 });
    const hamburger = doc.locator(".file-menu-glyph");
    await expect(hamburger).toBeVisible();
    await expect(doc.locator(".dropdown-chevron")).toBeHidden();
    await expect(doc.locator(".dot")).toBeVisible();
    await doc.click();
    await expect(editor.getByRole("menu", { name: "Main", exact: true })).toBeVisible();
    await doc.click();
    await expect(editor.getByRole("menu", { name: "Main", exact: true })).toBeHidden();
    const size = (await doc.boundingBox())!.width;
    await doc.press("f");
    await expect(hamburger).toBeVisible();
    await expect(editor.getByRole("button", { name: "Show controls" })).toBeVisible();
    expect((await doc.boundingBox())!.width).toBe(size);
  });

  test("wide menus cascade on hover and keep their parents open", async ({ page }) => {
    await openApp(page);
    const editor = shadow(page);
    const main = editor.getByRole("menu", { name: "Main", exact: true });
    const view = editor.getByRole("menu", { name: "View", exact: true });
    const backdrop = editor.getByRole("menu", { name: "Background", exact: true });
    const viewRow = main.getByRole("menuitem", { name: "View", exact: true });
    const backgroundRow = view.getByRole("menuitem", { name: "Background", exact: true });
    await editor.locator(".doc-btn").click();
    const original = await main.boundingBox();
    await viewRow.hover();
    await expect(viewRow).toHaveAttribute("aria-expanded", "true");
    await expect(view).toBeVisible();
    await backgroundRow.hover();
    await expect(backdrop).toBeVisible();
    await expect(view).toBeVisible();
    expect(await main.boundingBox()).toEqual(original);
    const viewBox = (await view.boundingBox())!;
    expect(viewBox.x).toBeGreaterThanOrEqual(original!.x + original!.width - 1);
    expect((await backdrop.boundingBox())!.x).toBeGreaterThanOrEqual(viewBox.x + viewBox.width - 1);
    await expect(backdrop.getByRole("menuitem", { name: /Back to/ })).toHaveCount(0);

    await backgroundRow.press("ArrowRight");
    await expect(backdrop.getByRole("menuitemradio", { name: "Match theme" })).toBeFocused();
    await page.keyboard.press("ArrowLeft");
    await expect(backgroundRow).toBeFocused();
    await expect(backdrop).toHaveCount(0);
    await main.getByRole("menuitem", { name: "Edit", exact: true }).hover();
    await expect(editor.getByRole("menu", { name: "Edit", exact: true })).toBeVisible();
    await expect(view).toHaveCount(0);
    await page.setViewportSize({ width: 440, height: 680 });
    await expect(editor.getByRole("menu")).toHaveCount(1);
    await expect(main.getByRole("menuitem", { name: "Edit", exact: true })).toBeFocused();
  });

  test("the official site skips its own link in the Pixiful menu", async ({ page, baseURL }) => {
    await page.route("https://pixiful.app/**", async (route) => {
      const { pathname } = new URL(route.request().url());
      await route.fulfill({ response: await route.fetch({ url: new URL(pathname, baseURL).href }) });
    });
    await page.goto("https://pixiful.app/pixiful/");
    await page.waitForFunction(() => document.body.classList.contains("ready"));
    const editor = shadow(page);
    await editor.locator(".doc-btn").click();
    await editor.getByRole("menuitem", { name: /^Pixiful/ }).click();
    await expect(editor.getByRole("menuitem", { name: "GitHub source" })).toBeVisible();
    await expect(editor.getByRole("menuitem", { name: "Pixiful.app" })).toHaveCount(0);
  });

  test("the main and panel menus share Zoom and the version opens app actions", async ({ page }) => {
    await page.setViewportSize({ width: 440, height: 680 });
    await openApp(page);
    const editor = shadow(page);
    const menu = editor.getByRole("menu");
    const zoom = editor.getByRole("button", { name: /^Zoom: / });
    await editor.locator(".doc-btn").click();
    await expect(menu.getByRole("menuitem").nth(0)).toHaveText(/Open/);
    await expect(menu.getByRole("menuitem").nth(1)).toHaveText(/New/);
    await expect(menu.getByRole("menuitem").nth(2)).toHaveText(/Save/);
    await expect(menu.getByRole("menuitem").nth(3)).toHaveText(/Export/);
    await expect(menu.locator(".menu-icon svg")).toHaveCount(await menu.getByRole("menuitem").count());
    const offset = await menu.evaluate((list) => {
      const center = (element: Element) => {
        const { x, width } = element.getBoundingClientRect();
        return x + width / 2;
      };
      const shortcut = [...list.querySelectorAll(".kbd")].find((key) => key.textContent === "?")!;
      return center(shortcut) - center(list.querySelector(".submenu-chevron")!);
    });
    expect(Math.abs(offset)).toBeLessThan(0.5);
    const original = (await menu.boundingBox())!;
    await menu.getByRole("menuitem", { name: "View", exact: true }).press("ArrowRight");
    await expect(menu.getByRole("menuitem", { name: "Back to Main", exact: true })).toBeVisible();
    const view = (await menu.boundingBox())!;
    expect([view.x, view.y, view.width]).toEqual([original.x, original.y, original.width]);
    await menu.getByRole("menuitem", { name: "Zoom", exact: true }).press("ArrowRight");
    const submenu = (await menu.boundingBox())!;
    expect([submenu.x, submenu.y, submenu.width]).toEqual([original.x, original.y, original.width]);
    const zoomLabels = await menu.getByRole("menuitem").allTextContents();
    await page.keyboard.press("ArrowLeft");
    await expect(menu.getByRole("menuitem", { name: "Zoom", exact: true })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(menu.getByRole("menuitem", { name: "View", exact: true })).toBeFocused();
    await page.evaluate(() => {
      Object.assign(window, { pixifulInstall: { prompt: () => Object.assign(window, { installOffered: true }) } });
    });
    // The standalone provider is read when the main menu opens.
    await page.keyboard.press("Escape");
    await editor.locator(".doc-btn").click();
    await menu.getByRole("menuitem", { name: /^Pixiful (?:\d+\.\d+\.\d+|dev)/ }).click();
    await expect(menu.getByRole("menuitem", { name: "Pixiful.app", exact: true })).toHaveAttribute("href", "https://pixiful.app/");
    const github = menu.getByRole("menuitem", { name: "GitHub source", exact: true });
    await expect(github).toHaveAttribute("href", "https://github.com/Shilo/pixiful");
    await expect(github.locator("svg path")).toHaveAttribute("fill", "currentColor");
    await expect(menu.getByRole("menuitem", { name: "Report a problem" })).toHaveAttribute("href", "https://github.com/Shilo/pixiful/issues/new?template=problem-report.yml");
    await menu.getByRole("menuitem", { name: "Install Pixiful as an app" }).click();
    expect(await page.evaluate(() => Reflect.get(window, "installOffered"))).toBe(true);
    await expect(editor.locator(".doc-btn")).toBeFocused();

    await zoom.click();
    expect(await menu.getByRole("menuitem").allTextContents()).toEqual(zoomLabels.slice(1));
  });

  test("a short host reaches the same controls through Menu > View", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 240 });
    await openApp(page);
    await expect(shadow(page).getByRole("button", { name: /^Zoom: / })).toBeVisible();

    await shadow(page).locator(".doc-btn").click();
    const docMenu = shadow(page).getByRole("menu");
    await docMenu.getByRole("menuitem", { name: "View", exact: true }).click();
    await docMenu.getByRole("menuitem", { name: "Background", exact: true }).click();
    await docMenu.getByRole("menuitemradio", { name: "Dark", exact: true }).click();
    await settle(page);

    expect(await sampleDoc(page, 4, 4)).toEqual(DARK_A);
  });

  test("zoom keeps its readout beside the compact timeline", async ({ page }) => {
    await page.setViewportSize({ width: 410, height: 660 });
    await openApp(page);
    const editor = shadow(page);
    await editor.getByRole("button", { name: "Animate", exact: true }).click();
    const timeline = editor.getByRole("region", { name: "Animate" });
    const zoom = editor.getByRole("toolbar", { name: "View" });
    await expect(timeline).toBeVisible();
    await expect(zoom).toHaveAttribute("data-density", "compact");
    const [bar, frames] = await Promise.all([zoom.boundingBox(), timeline.boundingBox()]);
    expect(bar!.x).toBeGreaterThanOrEqual(frames!.x + frames!.width);
    await zoom.getByRole("button", { name: /^Zoom: / }).click();
    await expect(editor.getByRole("menuitem", { name: /^Zoom in/ })).toBeVisible();
  });

  test("zoom uses the second bottom row before folding into Colors", async ({ page }) => {
    await page.setViewportSize({ width: 500, height: 660 });
    await openApp(page);
    const editor = shadow(page);
    const colors = editor.getByRole("toolbar", { name: "Colors" });
    const tools = editor.getByRole("toolbar", { name: "Tools" });
    const bar = editor.getByRole("toolbar", { name: "View" });
    const standalone = bar.getByRole("button", { name: /^Zoom: / });
    const embedded = colors.getByRole("button", { name: /^Zoom: / });
    const animate = editor.getByRole("button", { name: "Animate", exact: true });

    await expect(bar).toBeVisible();
    await expect(embedded).toBeHidden();
    expect((await bar.boundingBox())!.y).toBe((await tools.boundingBox())!.y);
    expect((await bar.boundingBox())!.y).toBeLessThan((await colors.boundingBox())!.y);

    await animate.click();
    await expect(editor.getByRole("region", { name: "Animate" })).toBeVisible();
    await expect(bar).toBeHidden();
    await expect(embedded).toBeVisible();
    const paletteBox = (await colors.boundingBox())!;
    const buttonBox = (await embedded.boundingBox())!;
    expect(buttonBox.x + buttonBox.width).toBeLessThanOrEqual(paletteBox.x + paletteBox.width);
    await editor.getByRole("button", { name: "Panels", exact: true }).click();
    const zoomToggle = editor.getByRole("menuitemcheckbox", { name: "Zoom", exact: true });
    await zoomToggle.click();
    await expect(embedded).toBeHidden();
    await expect(colors).toBeVisible();
    await zoomToggle.click();
    await page.keyboard.press("Escape");
    await expect(embedded).toBeVisible();

    const fitted = await embedded.textContent();
    await embedded.press("Enter");
    await editor.getByRole("menuitem", { name: /^Actual size/ }).click();
    await expect(embedded).toHaveText("1×");
    await embedded.press("Enter");
    await editor.getByRole("menuitem", { name: /^Fit to window/ }).click();
    await expect(embedded).toHaveText(fitted!);
    await expect(embedded).toBeFocused();

    // The second bottom row only fits the zoom beside the timeline while its
    // label is short: the fitted label grows with the host font and would make
    // the row full, folding the zoom into Colors (the documented fallback).
    await embedded.press("Enter");
    await editor.getByRole("menuitem", { name: /^Actual size/ }).click();
    await expect(embedded).toHaveText("1×");

    await page.setViewportSize({ width: 640, height: 660 });
    await expect(embedded).toBeHidden();
    await expect(standalone).toBeVisible();
    await expect(standalone).toHaveText("1×");
    await expect(standalone).toBeFocused();
    expect((await bar.boundingBox())!.y).toBe((await editor.getByRole("region", { name: "Animate" }).boundingBox())!.y);
  });

  test("panel switches are independent and Hide controls keeps the Main menu reachable", async ({ page }) => {
    await page.setViewportSize({ width: 480, height: 420 });
    await openApp(page);
    const editor = shadow(page);
    const doc = editor.locator(".doc-btn");
    await click(page, 3, 3);
    const badge = doc.locator(".dot");
    const badgeStyle = () => badge.evaluate((node) => {
      const { width, height, backgroundColor } = getComputedStyle(node);
      return { width, height, backgroundColor };
    });
    const regularBadge = await badgeStyle();
    const panels = editor.getByRole("menu", { name: "Panels", exact: true });
    const colors = panels.getByRole("menuitemcheckbox", { name: "Colors" });
    await doc.click();
    await editor.getByRole("menuitem", { name: "View", exact: true }).click();
    await editor.getByRole("menuitem", { name: "Panels", exact: true }).click();
    await expect(colors).toHaveAttribute("aria-checked", "true");
    await colors.click();
    await expect(colors).toHaveAttribute("aria-checked", "false");
    await expect(editor.locator(".well")).toBeHidden();
    await expect(editor.getByRole("toolbar", { name: "Colors" })).toBeHidden();
    await expect(editor.getByRole("button", { name: "Tool options", exact: true })).toBeVisible();
    await panels.getByRole("menuitemcheckbox", { name: "Tools", exact: true }).click();
    await expect(editor.locator(".rail")).toBeHidden();
    await panels.getByRole("menuitemcheckbox", { name: "Zoom", exact: true }).click();
    await expect(editor.locator(".zoombar")).toBeHidden();
    await page.keyboard.press("Escape");
    await editor.getByRole("menuitem", { name: "Hide controls" }).click();
    const restore = editor.getByRole("button", { name: "Show controls", exact: true });
    await expect(restore).toBeVisible();
    await expect(doc).toBeFocused();
    expect(await badgeStyle()).toEqual(regularBadge);
    await expect(doc).toBeVisible();
    await expect(doc.locator(".name")).toBeHidden();
    await doc.click();
    await expect(editor.getByRole("menu", { name: "Main" })).toBeVisible();
    await page.keyboard.press("Escape");
    await restore.click();
    await expect(doc).toBeFocused();
    await expect(editor.locator(".rail")).toBeHidden();
    await expect(editor.locator(".zoombar")).toBeHidden();
  });

  test("both Panels menus list the default-visible panels first and the toolbar puts Layers before Animate", async ({ page }) => {
    await openApp(page);
    const editor = shadow(page);
    const output = editor.getByRole("toolbar", { name: "Panels and output" });
    const shortcuts = output.locator("[data-panel-shortcut]");
    const order = ["Tools", "Tool options", "Colors", "Zoom", "Layers", "Animate"];
    expect(await shortcuts.evaluateAll((buttons) => buttons.map((button) => button.getAttribute("aria-label"))))
      .toEqual(["Layers", "Animate"]);
    await expect(output.getByRole("button", { name: "Export" })).toHaveText("");
    const panelsButton = output.getByRole("button", { name: "Panels", exact: true });
    const menu = editor.getByRole("menu", { name: "Panels", exact: true });
    const rows = menu.getByRole("menuitemcheckbox");
    await panelsButton.click();
    await expect(rows.locator(".menu-label")).toHaveText(order);
    expect(await rows.evaluateAll((items) => items.map((item) => item.getAttribute("aria-checked"))))
      .toEqual(["true", "true", "true", "true", "false", "false"]);
    await menu.getByRole("menuitemcheckbox", { name: "Colors", exact: true }).click();
    await panelsButton.click();
    await expect(menu).toBeHidden();
    await editor.locator(".doc-btn").click();
    await editor.getByRole("menuitem", { name: "View", exact: true }).click();
    await editor.getByRole("menuitem", { name: "Panels", exact: true }).click();
    await expect(menu.getByRole("menuitemcheckbox", { name: "Colors", exact: true })).toHaveAttribute("aria-checked", "false");
    await expect(rows.locator(".menu-label")).toHaveText(order);
    await expect(shortcuts).toHaveCount(2);
  });

  test("two embeds keep their own backdrop, and a host's export stays transparent", async ({ page }) => {
    await page.route("**/canvas-host/index.html", (route) => route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><meta charset=utf-8>
<style>body{margin:0;display:flex;gap:8px} .box{width:320px;height:240px}</style>
<div id=one class=box></div><div id=two class=box></div>
<script type=module>
import { createPixelEditor } from "/lib/index.js";
    const options = { width: 16, height: 16, saveLabel: "Save", onSave: () => {}, onClose: () => {} };
window.one = await createPixelEditor(document.querySelector("#one"), options);
window.two = await createPixelEditor(document.querySelector("#two"), options);
window.ready = true;
</script>`,
    }));
    await page.goto("canvas-host/index.html");
    await page.waitForFunction(() => (window as unknown as { ready: boolean }).ready);

    const one = "#one pixiful-editor";
    const two = "#two pixiful-editor";
    await page.locator(one).evaluate((editor) => {
      editor.style.setProperty("--pixiful-check-a", "#678");
      editor.style.setProperty("--pixiful-check-b", "#789");
      editor.setAttribute("theme", "light");
    });
    await settle(page);
    expect(await sampleDoc(page, 4, 4, one)).toEqual([102, 119, 136, 255]);
    expect(await sampleDoc(page, 12, 4, one)).toEqual([119, 136, 153, 255]);
    expect(await sampleDoc(page, 4, 4, two)).toEqual(DARK_A);

    await page.locator(one).locator(".doc-btn").click();
    const menu = page.locator(one).getByRole("menu");
    await menu.getByRole("menuitem", { name: "View", exact: true }).click();
    await menu.getByRole("menuitem", { name: "Background", exact: true }).click();
    await menu.getByRole("menuitemradio", { name: "Light", exact: true }).click();
    await settle(page);

    expect(await sampleDoc(page, 4, 4, one)).toEqual(LIGHT_A);
    // The sibling instance is untouched by another editor's view state.
    expect(await sampleDoc(page, 4, 4, two)).toEqual(DARK_A);

    await page.locator(two).locator(".doc-btn").click();
    const otherMenu = page.locator(two).getByRole("menu");
    await otherMenu.getByRole("menuitem", { name: /^Pixiful/ }).click();
    await expect(otherMenu.getByRole("menuitem", { name: "Pixiful.app", exact: true })).toHaveAttribute("href", "https://pixiful.app/");
    await expect(otherMenu.getByRole("menuitem", { name: /Install/ })).toHaveCount(0);

    // A blank transparent document still exports fully transparent, whatever the backdrop.
    const alpha = await page.evaluate(async (hostSel) => {
      const el = document.querySelector(hostSel) as unknown as { exportImage(): Promise<Blob> };
      const bmp = await createImageBitmap(await el.exportImage());
      const c = document.createElement("canvas");
      c.width = bmp.width;
      c.height = bmp.height;
      const ctx = c.getContext("2d")!;
      ctx.drawImage(bmp, 0, 0);
      return ctx.getImageData(0, 0, 1, 1).data[3];
    }, one);
    expect(alpha).toBe(0);
  });
});

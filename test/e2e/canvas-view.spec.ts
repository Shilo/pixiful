/**
 * Canvas view state: the transparency backdrop, the opt-in pixel grid and the
 * View menu that exposes them. These are presentation only and must never touch
 * the artwork, its export, history, or a host's save.
 */
import { expect, test, type Page } from "@playwright/test";
import { openApp, click, docToClient, pixelAt, screenAt, shadow } from "./helpers.js";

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
  return screenAt(page, x, y, { host });
}

/** A device-pixel sample at an exact document edge (the grid line). */
async function sampleEdge(page: Page, x: number, y: number, host = "pixiful-editor"): Promise<number[]> {
  return screenAt(page, x, y, { host, at: "edge" });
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
  await menu.getByRole("menuitem", { name: "Canvas background", exact: true }).click();
  await menu.getByRole("menuitemradio", { name, exact: true }).click();
}

async function theme(page: Page, name: "Match system" | "Light" | "Dark") {
  const menu = await openView(page);
  await menu.getByRole("menuitem", { name: "Theme", exact: true }).click();
  await menu.getByRole("menuitemradio", { name, exact: true }).click();
}

test.describe("transparency backdrop and pixel grid", () => {
  test("View → Theme switches the editor, the canvas follows it, and the app remembers it", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await openApp(page);
    const host = page.locator("pixiful-editor");
    // The standalone app starts on Match system, so the canvas follows the OS until a theme is picked.
    await expect(host).toHaveAttribute("theme", "auto");
    await settle(page);
    expect(await sampleDoc(page, 4, 4)).toEqual(DARK_A);
    await page.emulateMedia({ colorScheme: "light" });
    await settle(page);
    expect(await sampleDoc(page, 4, 4)).toEqual(LIGHT_A);

    await theme(page, "Dark");
    await expect(host).toHaveAttribute("theme", "dark");
    await settle(page);
    expect(await sampleDoc(page, 4, 4)).toEqual(DARK_A);
    const menu = await openView(page);
    await menu.getByRole("menuitem", { name: "Theme", exact: true }).click();
    await expect(menu.getByRole("menuitemradio", { name: "Dark", checked: true })).toBeVisible();
    await page.keyboard.press("Escape");

    await page.reload();
    await page.waitForFunction(() => document.body.classList.contains("ready"));
    await expect(host).toHaveAttribute("theme", "dark");
    await expect(page.locator('meta[name="theme-color"]').first()).toHaveAttribute("content", "#161618");
    await theme(page, "Match system");
    await expect(host).toHaveAttribute("theme", "auto");
    await settle(page);
    expect(await sampleDoc(page, 4, 4)).toEqual(LIGHT_A);
  });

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
    await expect(menu.getByRole("menuitemcheckbox", { name: "Pixel grid", checked: false })).toBeVisible();
    await expect(menu.getByRole("menuitemradio")).toHaveCount(0);
    await menu.getByRole("menuitemcheckbox", { name: "Pixel grid", checked: false }).click();
    await settle(page);

    const line = await sampleEdge(page, 1, 4);
    expect(line[0]!).toBeGreaterThan(DARK_A[0]!);

    const backgroundRow = menu.getByRole("menuitem", { name: "Canvas background", exact: true });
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
    await expect(menu.getByRole("menuitemcheckbox", { name: "Pixel grid", checked: true })).toBeVisible();
    await menu.getByRole("menuitemcheckbox", { name: "Pixel grid", checked: true }).click();
    await settle(page);
    expect(await sampleEdge(page, 1, 4)).toEqual(LIGHT_A);

    await menu.getByRole("menuitem", { name: "Zoom", exact: true }).click();
    await menu.getByRole("menuitem", { name: /Actual size/ }).click();
    menu = await openView(page);
    await menu.getByRole("menuitemcheckbox", { name: "Pixel grid", checked: false }).click();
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
  test("inline and menu frame duration share validation and update the same frame", async ({ page }) => {
    await openApp(page);
    const editor = shadow(page);
    await editor.getByRole("button", { name: "Animate", exact: true }).click();
    await expect(editor.getByRole("button", { name: "Delete frame", exact: true })).toBeDisabled();
    const inline = editor.getByRole("spinbutton", { name: "Frame duration in milliseconds" });
    const original = await inline.inputValue();
    await inline.fill("5");
    await inline.press("Tab");
    await expect(inline).toHaveValue(original);
    await expect(editor.locator(".notice")).toHaveText("Enter a duration from 10 to 10000 ms.");

    await editor.locator(".doc-btn").click();
    await editor.getByRole("menuitem", { name: "Panels", exact: true }).press("ArrowRight");
    await editor.getByRole("menuitem", { name: "Animate", exact: true }).press("ArrowRight");
    await editor.getByRole("menuitem", { name: "Frame duration…" }).click();
    const dialog = editor.getByRole("dialog", { name: "Frame duration" });
    await dialog.getByRole("spinbutton").fill("250");
    await dialog.getByRole("button", { name: "Set", exact: true }).click();
    await expect(inline).toHaveValue("250");
  });

  test("Layers keeps selection available while layer property edits are refused by policy", async ({ page }) => {
    await openApp(page);
    const editor = shadow(page);
    await editor.getByRole("button", { name: "Layers", exact: true }).click();
    const panel = editor.getByRole("complementary", { name: "Layers" });
    await expect(panel.getByRole("slider", { name: "Layer opacity" })).toBeVisible();
    const setPolicy = (capabilities: { layerProperties: boolean; layers?: boolean }) => editor.evaluate(async (el, caps) => {
      const controller = await (el as unknown as { getController(): Promise<{ setPolicy(p: unknown): void }> }).getController();
      controller.setPolicy({ capabilities: caps });
    }, capabilities);
    await setPolicy({ layerProperties: false });
    await expect(panel.getByRole("slider", { name: "Layer opacity" })).toBeHidden();
    await expect(panel.getByRole("button", { name: "Layer 1", exact: true })).toBeVisible();
    await expect(panel.getByRole("button", { name: "Hide Layer 1" })).toHaveCount(0);
    await expect(panel.getByRole("button", { name: "Lock Layer 1" })).toHaveCount(0);
    await panel.getByRole("button", { name: "Layers menu" }).click();
    await expect(editor.getByRole("menuitem", { name: "Duplicate layer", exact: true })).toBeVisible();
    await expect(editor.getByRole("menuitem", { name: /^(Rename|Opacity…|Draw only on existing pixels)$/ })).toHaveCount(0);
    await setPolicy({ layerProperties: false, layers: false });
    await expect(editor.getByRole("menu")).toBeHidden();
    // The handle stays: it names the panel and still offers where it sits.
    await expect(panel.getByRole("button", { name: "Layers menu" })).toBeVisible();
    await expect(panel.getByRole("button", { name: "Layer 1", exact: true })).toBeVisible();
  });

  test("host updates keep a launcher open until its panel needs to dock inline", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await openApp(page);
    const editor = shadow(page);
    const canvas = editor.getByRole("application");
    await canvas.press("Alt+n");
    await canvas.press("Shift+n");
    const update = (slot: "controls" | "timelineControls" | null, value = "a") => editor.evaluate(async (el, { slot, value }) => {
      const controller = await (el as unknown as { getController(): Promise<{ setHostChrome(c: unknown): void }> }).getController();
      controller.setHostChrome(slot && { [slot]: [{ id: "state", kind: "select", label: "State", value,
        options: [{ value: "a", label: "A" }, { value: "b", label: "B" }], onChange: () => {} }] });
    }, { slot, value });

    await page.setViewportSize({ width: 425, height: 200 });
    await update("controls");
    await editor.getByRole("button", { name: "Open Layers panel" }).click();
    const layers = editor.getByRole("dialog", { name: "Layers" });
    const activeLayer = layers.locator(".layer.selected .layer-select");
    await expect(activeLayer).toBeFocused();
    await update("controls", "b");
    await expect(editor.getByRole("combobox", { name: "State" })).toHaveValue("b");
    await settle(page);
    await expect(layers).toBeVisible();
    await expect(activeLayer).toBeFocused();
    await page.keyboard.press("Escape");

    // Test Animate with its own layout so Layers cannot consume the launcher lane.
    await page.setViewportSize({ width: 1280, height: 800 });
    await editor.locator('[data-panel-shortcut="layers"]').click();
    await update(null);
    await page.setViewportSize({ width: 390, height: 142 });
    await editor.getByRole("button", { name: "Open Animate panel" }).click();
    const animate = editor.getByRole("dialog", { name: "Animate" });
    await expect(animate.locator(".frame-current")).toBeFocused();
    await update("timelineControls");
    await expect(animate).toBeHidden();
    const timeline = editor.getByRole("region", { name: "Animate" });
    await expect(timeline.getByRole("combobox", { name: "State" })).toBeVisible();
    await expect(timeline.locator(".frame-current")).toBeFocused();
  });

  test("keyboard zoom keeps the brush preview under a stationary pointer", async ({ page }) => {
    await openApp(page);
    const canvas = shadow(page).locator(".stage canvas");
    await canvas.focus();
    const pointer = await docToClient(page, 9, 11);
    await page.mouse.move(pointer.x, pointer.y);
    const cellUnderPointer = () => canvas.evaluate((el: HTMLCanvasElement, p) => {
      const [panX, panY, zoom, dpr] = el.dataset.view!.split(",").map(Number) as [number, number, number, number];
      const bounds = el.getBoundingClientRect();
      return [Math.floor(((p.x - bounds.left) * dpr - panX) / zoom),
        Math.floor(((p.y - bounds.top) * dpr - panY) / zoom)] as const;
    }, pointer);
    await settle(page);
    let cell = await cellUnderPointer();
    const preview = await sampleDoc(page, ...cell);
    for (const key of ["+", "-"]) {
      await page.keyboard.press(key);
      await settle(page);
      const next = await cellUnderPointer();
      expect(next).not.toEqual(cell);
      expect(await sampleDoc(page, ...next)).toEqual(preview);
      cell = next;
    }
  });

  test("zoom buttons return to the same origin after stepping below 1×", async ({ page }) => {
    await page.setViewportSize({ width: 961, height: 781 });
    await openApp(page);
    const editor = shadow(page);
    const canvas = editor.locator(".stage canvas");
    const view = () => canvas.evaluate((el: HTMLCanvasElement) => {
      const [x, y, zoom] = el.dataset.view!.split(",").map(Number) as [number, number, number];
      return { x, y, zoom };
    });
    await settle(page);
    const fitted = await view();
    const fit = editor.getByRole("button", { name: "Fit to window", exact: true });
    const zoomIn = editor.getByRole("button", { name: "Zoom in", exact: true });
    const zoomOut = editor.getByRole("button", { name: "Zoom out", exact: true });
    const stepTo = async (target: number) => {
      let { zoom } = await view();
      while (zoom !== target) {
        const previous = zoom;
        await (zoom < target ? zoomIn : zoomOut).click();
        await settle(page);
        ({ zoom } = await view());
        expect(Math.abs(zoom - target)).toBeLessThan(Math.abs(previous - target));
      }
    };

    await stepTo(1);
    await stepTo(20);
    const fromActualSize = await view();
    await fit.click();
    await settle(page);
    expect(await view()).toEqual(fitted);
    await stepTo(0.125);
    await stepTo(20);
    const fromMinimum = await view();
    expect(Math.abs(fromMinimum.x - fromActualSize.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(fromMinimum.y - fromActualSize.y)).toBeLessThanOrEqual(1);
  });

  test("the Zoom menu can fit to whole device pixels and return to exact Fit", async ({ page }) => {
    await page.setViewportSize({ width: 960, height: 781 });
    await openApp(page);
    const editor = shadow(page);
    const canvas = editor.locator(".stage canvas");
    await settle(page);
    const scale = () => canvas.evaluate((el: HTMLCanvasElement) => Number(el.dataset.view!.split(",")[2]));
    const exact = await scale();
    expect(Number.isInteger(exact)).toBe(false);
    const choose = async (name: string) => {
      await editor.getByRole("button", { name: /^Zoom: / }).click();
      await editor.getByRole("menuitem", { name, exact: true }).click();
    };
    await choose("Fit to whole pixels");
    await expect.poll(scale).toBe(Math.floor(exact));

    await page.setViewportSize({ width: 960, height: 829 });
    const whole = Math.floor(exact + 48 * await page.evaluate(() => devicePixelRatio) / 32);
    await expect.poll(scale).toBe(whole);
    await choose("Fit");
    await expect.poll(scale).toBeGreaterThan(whole);
    expect(Number.isInteger(await scale())).toBe(false);
  });

  test("Fit to whole pixels keeps the full artwork visible when it needs a fractional scale", async ({ page }) => {
    await page.setViewportSize({ width: 431, height: 580 });
    await openApp(page);
    const editor = shadow(page);
    await editor.evaluate(async (host) => {
      const image = new ImageData(1024, 1024);
      await (host as unknown as { open(image: ImageData): Promise<void> }).open(image);
    });
    await settle(page);
    const canvas = editor.locator(".stage canvas");
    const scale = () => canvas.evaluate((el: HTMLCanvasElement) => Number(el.dataset.view!.split(",")[2]));
    const exact = await scale();
    expect(exact).toBeLessThan(1);
    await editor.getByRole("button", { name: /^Zoom: / }).click();
    await editor.getByRole("menuitem", { name: "Fit to whole pixels" }).click();
    await expect(editor.locator(".notice")).toHaveText("Whole pixels need more room. Showing the full artwork.");
    await expect.poll(scale).toBe(exact);
  });

  test("Fit fills the limiting axis and keeps the shared host and panel padding", async ({ page }) => {
    await page.setViewportSize({ width: 960, height: 781 });
    await openApp(page);
    const editor = shadow(page);
    const canvas = editor.locator(".stage canvas");
    await canvas.press("0");
    await settle(page);
    const fitted = () => canvas.evaluate((el: HTMLCanvasElement) => {
      const [x, y, zoom, dpr] = el.dataset.view!.split(",").map(Number) as [number, number, number, number];
      const root = el.getRootNode() as ShadowRoot;
      const stage = el.getBoundingClientRect();
      return { x: x / dpr, y: y / dpr, size: 32 * zoom / dpr, dpr,
        top: root.querySelector(".bar.ctx")!.getBoundingClientRect().bottom - stage.top,
        bottom: root.querySelector(".palette")!.getBoundingClientRect().top - stage.top };
    });
    const view = await fitted();
    expect(view.y - view.top).toBeGreaterThanOrEqual(8 - 1 / view.dpr);
    expect(view.bottom - view.y - view.size).toBeGreaterThanOrEqual(8 - 1 / view.dpr);
    expect(Math.abs(view.bottom - view.top - 16 - view.size)).toBeLessThanOrEqual(2 / view.dpr);
    expect(view.size / 32 % 1).not.toBe(0);

    await editor.evaluate((host: HTMLElement) => {
      host.setAttribute("chrome", "none");
      host.style.setProperty("--pixiful-safe-l", "19px");
      host.style.setProperty("--pixiful-safe-r", "11px");
    });
    await page.setViewportSize({ width: 431, height: 680 });
    await canvas.press("0");
    await settle(page);
    const safe = await fitted();
    expect(Math.abs(safe.x - 31)).toBeLessThanOrEqual(1 / safe.dpr);
    expect(Math.abs(safe.size - 377)).toBeLessThanOrEqual(2 / safe.dpr);
  });

  test("widening Layers leaves fitted artwork alone until it would overlap", async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await openApp(page);
    const editor = shadow(page);
    const canvas = editor.locator(".stage canvas");
    const panel = editor.getByRole("complementary", { name: "Layers" });
    if (!(await panel.isVisible())) await editor.getByRole("button", { name: "Layers", exact: true }).click();
    const handle = panel.getByRole("separator", { name: "Layers width" });
    const view = () => canvas.evaluate((el: HTMLCanvasElement) => {
      const [x, y, zoom, dpr] = el.dataset.view!.split(",").map(Number) as [number, number, number, number];
      const stage = el.getBoundingClientRect();
      return { x: stage.left + x / dpr, y: stage.top + y / dpr, zoom };
    });
    const widen = async (by: number) => {
      const grip = (await handle.boundingBox())!;
      await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
      await page.mouse.down();
      await page.mouse.move(grip.x + grip.width / 2 - by, grip.y + grip.height / 2, { steps: 4 });
      await page.mouse.up();
      await settle(page);
    };
    await settle(page);
    const before = await view();
    const size = 32 * before.zoom / (await canvas.evaluate((el: HTMLCanvasElement) => Number(el.dataset.view!.split(",")[3])));
    // Panels keep this gap from the artwork.
    const gap = await editor.locator(".app").evaluate((el) => Number.parseFloat(getComputedStyle(el).getPropertyValue("--pixiful-panel-gap")));
    const clearance = async () => (await panel.boundingBox())!.x - (before.x + size);
    // Grow Layers to just short of the artwork's gap: neither size nor position may change.
    const room = await clearance() - gap;
    expect(room).toBeGreaterThan(20);
    await widen(Math.floor(room) - 4);
    expect(await clearance() - gap).toBeGreaterThanOrEqual(0);
    expect(await clearance() - gap).toBeLessThan(10);
    await expect.poll(view).toEqual(before);
    // Into the artwork's old column it slides aside at full size rather than shrinking below Layers.
    await widen(40);
    expect(await clearance()).toBeLessThan(0);
    await expect.poll(async () => (await view()).x).toBeLessThan(before.x);
    const moved = await view();
    expect(moved.zoom).toBe(before.zoom);
    expect(moved.y).toBe(before.y);
    expect(moved.x + size + gap).toBeLessThanOrEqual((await panel.boundingBox())!.x + 1);
  });

  test("undoing and redoing a canvas resize refits fitted artwork", async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 951 });
    await openApp(page);
    const editor = shadow(page);
    const canvas = editor.locator(".stage canvas");
    const view = () => canvas.evaluate((el: HTMLCanvasElement) => el.dataset.view!);
    await settle(page);
    const original = await view();
    await editor.locator(".doc-btn").click();
    await editor.getByRole("menuitem", { name: "Drawing", exact: true }).click();
    await editor.getByRole("menuitem", { name: "Canvas size…", exact: true }).click();
    const resize = editor.getByRole("dialog", { name: "Canvas size" });
    await resize.getByRole("spinbutton", { name: "Width in pixels" }).fill("16");
    await resize.getByRole("spinbutton", { name: "Height in pixels" }).fill("16");
    await resize.getByRole("button", { name: "Apply" }).click();
    await settle(page);
    const resized = await view();
    expect(resized).not.toBe(original);
    await canvas.focus();
    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(view).toBe(original);
    await page.keyboard.press("ControlOrMeta+Shift+z");
    await expect.poll(view).toBe(resized);
  });

  test("dropdown chevrons align and compact File uses the same hamburger as zen mode", async ({ page }) => {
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
    await expect(editor.locator(".app.zen-mode")).toHaveCount(1);
    await expect(editor.locator(".bar.lead .zen-btn")).toBeVisible();
    expect((await doc.boundingBox())!.width).toBe(size);
  });

  test("wide menus cascade on hover and keep their parents open", async ({ page }) => {
    await openApp(page);
    const editor = shadow(page);
    const main = editor.getByRole("menu", { name: "Main", exact: true });
    const view = editor.getByRole("menu", { name: "View", exact: true });
    const backdrop = editor.getByRole("menu", { name: "Canvas background", exact: true });
    const viewRow = main.getByRole("menuitem", { name: "View", exact: true });
    const backgroundRow = view.getByRole("menuitem", { name: "Canvas background", exact: true });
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
    await editor.getByRole("menuitem", { name: "Help", exact: true }).click();
    await expect(editor.getByRole("menuitem", { name: "Source code on GitHub" })).toBeVisible();
    await expect(editor.getByRole("menuitem", { name: "Pixiful.app website" })).toHaveCount(0);
  });

  test("the main and panel menus share Zoom and Help groups app actions", async ({ page }) => {
    await page.setViewportSize({ width: 440, height: 680 });
    await openApp(page);
    const editor = shadow(page);
    const menu = editor.getByRole("menu");
    const zoom = editor.getByRole("button", { name: /^Zoom: / });
    await editor.locator(".doc-btn").click();
    await expect(menu.getByRole("menuitem").nth(0)).toHaveText(/New/);
    await expect(menu.getByRole("menuitem").nth(1)).toHaveText(/Open/);
    await expect(menu.getByRole("menuitem").nth(2)).toHaveText(/Save/);
    await expect(menu.getByRole("menuitem").nth(3)).toHaveText(/Export/);
    await expect(menu.locator(".menu-icon svg")).toHaveCount(await menu.getByRole("menuitem").count());
    const original = (await menu.boundingBox())!;
    // Plain rows end their shortcut where the submenu chevrons end.
    const offset = await menu.evaluate((list) => {
      const shortcut = list.querySelector("[role=menuitem]:not([aria-haspopup]) .kbd")!;
      return shortcut.getBoundingClientRect().right - list.querySelector(".submenu-chevron")!.getBoundingClientRect().right;
    });
    expect(Math.abs(offset)).toBeLessThan(0.5);
    await menu.getByRole("menuitem", { name: "View", exact: true }).press("ArrowRight");
    await expect(menu.getByRole("menuitem", { name: "Back to Main", exact: true })).toBeVisible();
    const view = (await menu.boundingBox())!;
    expect([view.x, view.y, view.width]).toEqual([original.x, original.y, original.width]);
    await menu.getByRole("menuitem", { name: "Zoom", exact: true }).press("ArrowRight");
    const submenu = (await menu.boundingBox())!;
    expect([submenu.x, submenu.y, submenu.width]).toEqual([original.x, original.y, original.width]);
    const zoomLabels = await menu.getByRole("menuitem").allTextContents();
    const fitIcons = () => Promise.all(["Fit", "Fit to whole pixels", "Actual size (1×)"].map((name) =>
      menu.getByRole("menuitem", { name, exact: true }).locator(".menu-icon svg").innerHTML()));
    const zoomIcons = await fitIcons();
    expect(new Set(zoomIcons).size).toBe(3);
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
    await menu.getByRole("menuitem", { name: "Help", exact: true }).click();
    await expect(menu.getByRole("menuitem", { name: "Pixiful.app website", exact: true })).toHaveAttribute("href", "https://pixiful.app/");
    const github = menu.getByRole("menuitem", { name: "Source code on GitHub", exact: true });
    await expect(github).toHaveAttribute("href", "https://github.com/Shilo/pixiful");
    await expect(github.locator(".menu-icon svg path")).toHaveAttribute("fill", "currentColor");
    await expect(menu.getByRole("menuitem", { name: "Report a problem" })).toHaveAttribute("href", "https://github.com/Shilo/pixiful/issues/new?template=problem-report.yml");
    const install = menu.getByRole("menuitem", { name: "Install Pixiful…" });
    // What the app adds is its own group in Help; the language picker is on the root menu.
    expect(await install.evaluate((row) => [row.previousElementSibling?.tagName, row.nextElementSibling?.tagName]))
      .toEqual(["HR", "HR"]);    await install.click();
    expect(await page.evaluate(() => Reflect.get(window, "installOffered"))).toBe(true);
    await expect(editor.locator(".doc-btn")).toBeFocused();

    await zoom.click();
    expect(await menu.getByRole("menuitem").allTextContents()).toEqual(zoomLabels.slice(1));
    expect(await fitIcons()).toEqual(zoomIcons);
  });

  test("a short host reaches the same controls through Menu > View", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 240 });
    await openApp(page);
    await expect(shadow(page).getByRole("button", { name: /^Zoom: / })).toBeVisible();

    await shadow(page).locator(".doc-btn").click();
    const docMenu = shadow(page).getByRole("menu");
    await docMenu.getByRole("menuitem", { name: "View", exact: true }).click();
    await docMenu.getByRole("menuitem", { name: "Canvas background", exact: true }).click();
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

  test("Zoom grows to contain Fit when the view is adjusted", async ({ page }) => {
    await page.setViewportSize({ width: 960, height: 781 });
    await openApp(page);
    const editor = shadow(page);
    const zoom = editor.getByRole("toolbar", { name: "View" });
    const fit = zoom.getByRole("button", { name: "Fit to window" });
    const width = async () => (await zoom.boundingBox())!.width;
    await expect(fit).toBeHidden();
    const fittedWidth = await width();
    await editor.locator(".stage canvas").press("=");
    await expect(fit).toBeVisible();
    await expect.poll(width).toBeGreaterThan(fittedWidth);
    await expect.poll(async () => {
      const [capsule, button] = await Promise.all([zoom.boundingBox(), fit.boundingBox()]);
      return capsule!.x + capsule!.width - button!.x - button!.width;
    }).toBeGreaterThanOrEqual(6);
    await fit.click();
    await expect(fit).toBeHidden();
    await expect.poll(width).toBeCloseTo(fittedWidth, 0);
  });

  test("the bottom row uses space below a rail that ends above it", async ({ page }) => {
    await page.setViewportSize({ width: 960, height: 800 });
    await openApp(page);
    const editor = shadow(page);
    await editor.getByRole("button", { name: "Animate", exact: true }).click();
    const palette = editor.getByRole("toolbar", { name: "Colors", exact: true });
    const timeline = editor.getByRole("region", { name: "Animate" });
    const rail = editor.getByRole("toolbar", { name: "Tools", exact: true });
    const geometry = async () => {
      const [colors, frames, tools] = await Promise.all([palette.boundingBox(), timeline.boundingBox(), rail.boundingBox()]);
      return { colors: colors!, frames: frames!, tools: tools! };
    };
    await expect.poll(async () => {
      const { colors, frames } = await geometry();
      return Math.abs(colors.y - frames.y);
    }).toBeLessThan(1);
    const { colors, tools } = await geometry();
    expect(colors.x).toBeLessThan(tools.x + tools.width);
    expect(colors.y).toBeGreaterThan(tools.y + tools.height);

    await page.setViewportSize({ width: 844, height: 390 });
    await expect.poll(async () => {
      const { colors, frames } = await geometry();
      return Math.abs(colors.y - frames.y);
    }).toBeLessThan(1);

    await page.setViewportSize({ width: 1280, height: 470 });
    await expect(palette).toBeVisible();
    await expect(timeline).toBeVisible();
    await expect(palette.locator(".quick")).toBeVisible();
  });

  test("F preserves canvas focus and returns to the canvas if a focused control is hidden", async ({ page }) => {
    await openApp(page);
    const editor = shadow(page);
    const canvas = editor.locator(".stage canvas");
    const restore = editor.locator(".app.zen-mode");
    await canvas.focus();
    await page.keyboard.press("f");
    await expect(restore).toBeVisible();
    await expect(canvas).toBeFocused();
    await page.keyboard.press("f");
    await expect(restore).toBeHidden();
    await expect(canvas).toBeFocused();

    await editor.getByRole("button", { name: "Zoom in", exact: true }).focus();
    await page.keyboard.press("f");
    await expect(restore).toBeVisible();
    await expect(canvas).toBeFocused();
    await page.keyboard.press("f");
    await expect(restore).toBeHidden();
    await expect(canvas).toBeFocused();
  });

  test("zoom uses the second bottom row before folding into Colors", async ({ page }) => {
    // Wide enough for Zoom beside the eight-tool rail (Generate shows by default) with Linux CI fonts, which
    // fold it into Colors below about 510 px; narrow enough that the timeline still pushes it there.
    await page.setViewportSize({ width: 540, height: 660 });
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
    await editor.getByRole("menuitem", { name: "Fit", exact: true }).click();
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

  test("Zoom stays on the bottom two rows above the compact breakpoint", async ({ page }) => {
    await page.setViewportSize({ width: 654, height: 900 });
    await openApp(page);
    const editor = shadow(page);
    await editor.getByRole("button", { name: "Animate", exact: true }).click();
    const timeline = editor.getByRole("region", { name: "Animate" });
    const colors = editor.getByRole("toolbar", { name: "Colors" });
    const zoom = editor.getByRole("toolbar", { name: "View" });
    const embedded = colors.getByRole("button", { name: /^Zoom: / });

    await expect(timeline).toBeVisible();
    await expect.poll(async () => {
      const [bar, palette, frames] = await Promise.all([zoom.boundingBox(), colors.boundingBox(), timeline.boundingBox()]);
      return !!(bar && palette && frames && bar.y === palette.y && bar.y < frames.y
        && (bar.x >= palette.x + palette.width || bar.x + bar.width <= palette.x));
    }).toBe(true);

    // Keep the wide layout while making the usable row widths too narrow for a separate Zoom.
    await editor.evaluate((host: HTMLElement) => {
      host.style.setProperty("--pixiful-safe-l", "58px");
      host.style.setProperty("--pixiful-safe-r", "58px");
    });
    await page.setViewportSize({ width: 656, height: 900 });
    await expect(zoom).toBeHidden();
    await expect(embedded).toBeVisible();
    await embedded.click();
    await expect(editor.getByRole("menuitem", { name: /^Zoom in/ })).toBeVisible();
    await page.keyboard.press("Escape");

    await page.setViewportSize({ width: 1240, height: 900 });
    await expect(embedded).toBeHidden();
    await expect.poll(async () => {
      const [bar, frames] = await Promise.all([zoom.boundingBox(), timeline.boundingBox()]);
      return !!(bar && frames && bar.y === frames.y);
    }).toBe(true);
  });

  test("Zoom is available inside the Colors sheet when its toolbar is too narrow", async ({ page }) => {
    await page.setViewportSize({ width: 410, height: 660 });
    await openApp(page);
    const editor = shadow(page);
    await editor.getByRole("button", { name: "Panels", exact: true }).click();
    for (const name of ["Animate", "Tools", "Tool options"]) {
      await editor.getByRole("menuitemcheckbox", { name, exact: true }).click();
    }
    await page.keyboard.press("Escape");

    const colors = editor.getByRole("toolbar", { name: "Colors" });
    const well = colors.getByRole("button", { name: /^Colors:/ });
    const zoom = editor.getByRole("toolbar", { name: "View" });
    await zoom.getByRole("button", { name: /^Zoom: / }).focus();
    await page.setViewportSize({ width: 280, height: 200 });
    await expect(editor.getByRole("region", { name: "Animate" })).toBeVisible();
    await expect(zoom).toBeHidden();
    await expect(colors.getByRole("button", { name: /^Zoom: / })).toBeHidden();
    await expect(well).toBeFocused();
    await well.press("Enter");
    const sheet = editor.getByRole("dialog", { name: "Colors" });
    await sheet.getByRole("button", { name: "Zoom", exact: true }).click();
    await expect(editor.getByRole("menuitem", { name: /^Zoom in/ })).toBeVisible();
    await editor.getByRole("menuitem", { name: "Back to Colors" }).click();
    await expect(sheet.getByRole("button", { name: "Zoom", exact: true })).toBeFocused();
  });

  test("panel switches are independent and zen mode keeps the Main menu reachable", async ({ page }) => {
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
    await editor.getByRole("menuitem", { name: "View", exact: true }).click();
    await editor.getByRole("menuitem", { name: "Screen", exact: true }).click();
    await editor.getByRole("menuitemcheckbox", { name: "Zen mode" }).click();
    const restore = editor.locator(".app.zen-mode");
    const screen = editor.locator(".bar.lead .zen-btn");
    await expect(restore).toBeVisible();
    await expect(doc).toBeFocused();
    expect(await badgeStyle()).toEqual(regularBadge);
    await expect(doc).toBeVisible();
    await expect(doc.locator(".name")).toBeHidden();
    await doc.click();
    await expect(editor.getByRole("menu", { name: "Main" })).toBeVisible();
    await page.keyboard.press("Escape");
    // The Screen button opens its menu from the keyboard; leaving returns focus to it.
    await screen.focus();
    await page.keyboard.press("Enter");
    const zenRow = editor.getByRole("menu", { name: "Screen", exact: true }).getByRole("menuitemcheckbox", { name: "Zen mode" });
    await zenRow.focus();
    await page.keyboard.press("Enter");
    await expect(restore).toBeHidden();
    await expect(screen).toBeFocused();
    await expect(editor.locator(".rail")).toBeHidden();
    await expect(editor.locator(".zoombar")).toBeHidden();
  });

  test("both Panels menus list the default-visible panels first and the toolbar puts Layers before Animate", async ({ page }) => {
    await openApp(page);
    const editor = shadow(page);
    const quickActions = editor.getByRole("toolbar", { name: "Quick actions" });
    const shortcuts = quickActions.locator("[data-panel-shortcut]");
    const order = ["Tools", "Tool options", "Colors", "Zoom", "Quick actions", "Layers", "Animate"];
    expect(await shortcuts.evaluateAll((buttons) => buttons.map((button) => button.getAttribute("aria-label"))))
      .toEqual(["Layers", "Animate"]);
    await expect(quickActions.getByRole("button", { name: "Export" })).toHaveText("");
    const panelsButton = quickActions.getByRole("button", { name: "Panels", exact: true });
    const menu = editor.getByRole("menu", { name: "Panels", exact: true });
    const rows = menu.getByRole("menuitemcheckbox");
    await panelsButton.click();
    // The Panels button lists exactly what View → Panels lists.
    await expect(rows.locator(".menu-label")).toHaveText(order);
    expect(await rows.evaluateAll((items) => items.map((item) => item.getAttribute("aria-checked"))))
      .toEqual(["true", "true", "true", "true", "true", "false", "false"]);
    await expect(menu.getByRole("menuitemcheckbox", { name: "Quick actions", exact: true }))
      .toHaveAttribute("aria-disabled", "true");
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

  test("the top-right bar can be hidden only from the Main menu Panels group", async ({ page }) => {
    await openApp(page);
    const editor = shadow(page);
    const quickActions = editor.getByRole("toolbar", { name: "Quick actions" });
    const panelsButton = quickActions.getByRole("button", { name: "Panels", exact: true });
    const toggle = editor.getByRole("menuitemcheckbox", { name: "Quick actions", exact: true });

    // Opened from the bar itself the row is disabled: hiding it would remove the
    // button that anchors this very menu.
    await panelsButton.click();
    await expect(toggle).toHaveAttribute("aria-checked", "true");
    await expect(toggle).toHaveAttribute("aria-disabled", "true");
    await expect(toggle).toHaveAccessibleDescription("Use Panels in the Main menu to hide this bar.");
    await toggle.press("Enter");
    await expect(quickActions).toBeVisible();
    await page.keyboard.press("Escape");

    // The Main menu can hide the whole bar, including its Panels button.
    await editor.locator(".doc-btn").click();
    await editor.getByRole("menuitem", { name: "View", exact: true }).click();
    await editor.getByRole("menuitem", { name: "Panels", exact: true }).click();
    await expect(toggle).not.toHaveAttribute("aria-disabled", "true");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-checked", "false");
    await expect(quickActions).toBeHidden();
    await expect(panelsButton).toBeHidden();

    // The same submenu brings it back.
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-checked", "true");
    await expect(quickActions).toBeVisible();
    await expect(panelsButton).toBeVisible();
  });

  test("a host's Close has its own bar right of Quick actions, and Fit keeps the artwork clear of it", async ({ page }) => {
    const sizes = [[1920, 951], [844, 390], [320, 568]] as const;
    const docs = [[128, 8], [32, 64]] as const;
    for (const [width, height] of docs) {
      await page.route("**/close-host/index.html", (route) => route.fulfill({
        contentType: "text/html",
        body: `<!doctype html><meta charset=utf-8>
<style>html,body{margin:0;height:100%} #box{position:fixed;inset:0}</style><div id=box></div>
<script type=module>
import { createPixelEditor } from "/lib/index.js";
window.closes = 0;
window.el = await createPixelEditor(document.querySelector("#box"), { width: ${width}, height: ${height}, saveLabel: "Save", onSave: () => {}, onClose: () => window.closes++ });
window.ready = true;
</script>`,
      }));
      for (const [vw, vh] of sizes) {
        await page.setViewportSize({ width: vw, height: vh });
        await page.goto("close-host/index.html");
        await page.waitForFunction(() => (window as unknown as { ready: boolean }).ready);
        const editor = page.locator("pixiful-editor");
        const canvas = editor.locator(".stage canvas");
        await canvas.press("0");
        await settle(page);
        const measure = () => canvas.evaluate((el: HTMLCanvasElement, [docWidth, docHeight]) => {
          const [x, y, zoom, dpr] = el.dataset.view!.split(",").map(Number) as [number, number, number, number];
          const root = el.getRootNode() as ShadowRoot;
          const stage = el.getBoundingClientRect();
          const art = { x0: stage.left + x / dpr, y0: stage.top + y / dpr, x1: stage.left + (x + docWidth * zoom) / dpr, y1: stage.top + (y + docHeight * zoom) / dpr };
          const box = (q: Element | null) => { const r = q?.getBoundingClientRect(); return r?.width ? { x0: r.left, y0: r.top, x1: r.right, y1: r.bottom } : null; };
          const groups = [...root.querySelectorAll<HTMLElement>(".app > .float")]
            .filter((g) => g.offsetWidth && g.offsetHeight && !g.matches(".panel-chip:not([data-docked]), [data-artwork-overlay]"))
            .filter((g) => getComputedStyle(g).visibility !== "hidden")
            .map((g) => ({ name: g.className, ...box(g)! }));
          return { art, dpr, groups, quick: box(root.querySelector(".bar.quick-actions")), close: box(root.querySelector(".bar.end-bar")),
            exportBtn: box(root.querySelector(".bar.quick-actions [aria-label=Export]")), save: box(root.querySelector(".save-btn")) };
        }, [width, height] as const);
        const view = await measure();
        const at = `${width}×${height} at ${vw}×${vh}`;
        expect(view.close, at).not.toBeNull();
        expect(view.close!.x0 - view.quick!.x1, at).toBeGreaterThanOrEqual(12 - 1);
        expect(Math.abs(view.close!.y0 - view.quick!.y0), at).toBeLessThanOrEqual(1);
        if (view.exportBtn) expect(view.save!.x0, at).toBeGreaterThanOrEqual(view.exportBtn.x1);
        // The artwork clears every group by the panel gap, the Close bar included.
        const clear = (v: typeof view, label: string, only?: (name: string) => boolean) => {
          const slack = 8 - 1 / v.dpr - 0.5;
          for (const g of v.groups.filter((group) => !only || only(group.name))) {
            const apart = v.art.x1 <= g.x0 - slack || g.x1 + slack <= v.art.x0 || v.art.y1 <= g.y0 - slack || g.y1 + slack <= v.art.y0;
            expect(apart, `${label}: artwork under ${g.name}`).toBe(true);
          }
        };
        clear(view, at);
        // Zen mode keeps Close on screen, and the artwork it refits to still clears it.
        await canvas.press("f");
        await expect(editor.locator(".app.zen-mode")).toHaveCount(1);
        await expect(editor.locator(".bar.end-bar .close-btn")).toBeVisible();
        await canvas.press("0");
        await settle(page);
        // Zen mode hides the other groups, so the artwork may take their room; it still clears Close.
        clear(await measure(), `${at} in zen mode`, (name) => name.includes("end-bar"));
        const zen = await measure();
        expect(zen.save!.x1 + 8 - 1 <= zen.art.x0 || zen.art.y0 >= zen.save!.y1 + 8 - 1 || zen.art.x1 <= zen.save!.x0 - 8 + 1, `${at}: artwork under Save in zen mode`).toBe(true);
        await canvas.press("f");
        await expect(editor.locator(".app.zen-mode")).toHaveCount(0);
      }
      await page.unroute("**/close-host/index.html");
    }
    // Close has its own bar: hiding Quick actions (View → Panels) leaves it reachable.
    const host = page.locator("pixiful-editor");
    await host.locator(".doc-btn").click();
    await host.getByRole("menuitem", { name: "Panels", exact: true }).click();
    await host.getByRole("menuitemcheckbox", { name: "Quick actions", exact: true }).click();
    await page.keyboard.press("Escape");
    await expect(host.locator(".bar.quick-actions")).toBeHidden();
    await expect(host.locator(".bar.end-bar")).toBeVisible();
    await page.locator("pixiful-editor").getByRole("button", { name: "Close Pixiful", exact: true }).click();
    expect(await page.evaluate(() => (window as unknown as { closes: number }).closes)).toBe(1);
  });

  test("on a touch phone, a host session's top bars never overlap with Close shown", async ({ browser, baseURL }) => {
    for (const width of [280, 320, 390]) {
      const context = await browser.newContext({ baseURL, viewport: { width, height: 568 }, hasTouch: true, isMobile: true });
      const page = await context.newPage();
      await page.route("**/close-phone/index.html", (route) => route.fulfill({
        contentType: "text/html",
        body: `<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1">
<style>html,body{margin:0;height:100%} #box{position:fixed;inset:0}</style><div id=box></div>
<script type=module>
import { createPixelEditor } from "/lib/index.js";
window.el = await createPixelEditor(document.querySelector("#box"), { width: 32, height: 64, projectDownload: false, onClose() {} });
const c = await el.getController();
c.load({ width: 32, height: 64, layers: [{ key: "a" }], frames: [{ key: "1" }, { key: "2" }], policy: { preset: "fixed-structure" } });
c.setHostChrome({ fitLabel: "Fit", controls: [
  { id: "anim", kind: "select", label: "Animation", value: "walk", options: [{ value: "walk", label: "Walking cycle" }], onChange() {} },
  { id: "facing", kind: "select", label: "Facing", value: "s", options: [{ value: "s", label: "South" }], onChange() {} }] });
window.ready = true;
</script>`,
      }));
      await page.goto("close-phone/index.html");
      await page.waitForFunction(() => (window as unknown as { ready: boolean }).ready);
      const editor = page.locator("pixiful-editor");
      // The first edit adds Undo to the leading bar.
      const canvas = (await editor.locator(".stage canvas").boundingBox())!;
      await page.touchscreen.tap(canvas.x + canvas.width / 2, canvas.y + canvas.height / 2);
      await expect(editor.getByRole("button", { name: "Undo", exact: true })).toBeVisible();
      await settle(page);
      const bars = await editor.evaluate((el) => [".bar.lead", ".bar.quick-actions", ".bar.end-bar"].map((q) => {
        const r = el.shadowRoot!.querySelector(q)!.getBoundingClientRect();
        return { q, x0: r.left, x1: r.right, y0: r.top, y1: r.bottom };
      }));
      for (let i = 0; i < bars.length; i++) for (const other of bars.slice(i + 1)) {
        const a = bars[i]!;
        const apart = a.x1 <= other.x0 || other.x1 <= a.x0 || a.y1 <= other.y0 || other.y1 <= a.y0;
        expect(apart, `${width}px: ${a.q} overlaps ${other.q}`).toBe(true);
      }
      await expect(editor.getByRole("button", { name: "Close Pixiful", exact: true })).toBeVisible();
      await expect(editor.locator(".save-btn")).toBeVisible();
      await context.close();
    }
  });

  test("Save shows wherever saving is possible unless turned off, and Close only with onClose", async ({ page }) => {
    await page.route("**/save-matrix/index.html", (route) => route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><meta charset=utf-8>
<style>body{margin:0;display:flex;flex-wrap:wrap;gap:8px} .box{width:480px;height:320px}</style>
<div id=plain class=box></div><div id=off class=box></div><div id=nofiles class=box></div><div id=closable class=box></div>
<script type=module>
import { createPixelEditor } from "/lib/index.js";
await createPixelEditor(document.querySelector("#plain"), { width: 16, height: 16 });
await createPixelEditor(document.querySelector("#off"), { width: 16, height: 16, saveButton: false, onSave: () => {} });
await createPixelEditor(document.querySelector("#nofiles"), { width: 16, height: 16, projectDownload: false });
await createPixelEditor(document.querySelector("#closable"), { width: 16, height: 16, onClose: () => {} });
window.ready = true;
</script>`,
    }));
    await page.goto("save-matrix/index.html");
    await page.waitForFunction(() => (window as unknown as { ready: boolean }).ready);
    const plain = page.locator("#plain pixiful-editor");
    const off = page.locator("#off pixiful-editor");
    const nofiles = page.locator("#nofiles pixiful-editor");
    const closable = page.locator("#closable pixiful-editor");
    // A plain embed saves by downloading the project file.
    await expect(plain.locator(".save-btn")).toBeVisible();
    await expect(plain.locator(".save-btn")).toHaveAccessibleName("Save project");
    await expect(plain.locator(".bar.end-bar")).toHaveCount(0);
    const download = page.waitForEvent("download");
    await plain.locator(".save-btn").click();
    expect((await download).suggestedFilename()).toMatch(/\.pixiful$/);
    await expect(off.locator(".save-btn")).toBeHidden();
    // Without onSave, Save would download a project file, which this host turned off.
    await expect(nofiles.locator(".save-btn")).toBeHidden();
    await expect(closable.locator(".bar.end-bar .close-btn")).toBeVisible();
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
    await menu.getByRole("menuitem", { name: "Canvas background", exact: true }).click();
    await menu.getByRole("menuitemradio", { name: "Light", exact: true }).click();
    await settle(page);

    expect(await sampleDoc(page, 4, 4, one)).toEqual(LIGHT_A);
    // The sibling instance is untouched by another editor's view state.
    expect(await sampleDoc(page, 4, 4, two)).toEqual(DARK_A);

    await page.locator(two).locator(".doc-btn").click();
    const otherMenu = page.locator(two).getByRole("menu");
    const download = page.waitForEvent("download");
    await otherMenu.getByRole("menuitem", { name: "Download project file", exact: true }).click();
    expect((await download).suggestedFilename()).toBe("Untitled.pixiful");
    await page.locator(two).locator(".doc-btn").click();
    await otherMenu.getByRole("menuitem", { name: "Help", exact: true }).click();
    await expect(otherMenu.getByRole("menuitem", { name: "Pixiful.app website", exact: true })).toHaveAttribute("href", "https://pixiful.app/");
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

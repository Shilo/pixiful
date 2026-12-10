import { expect, test, type Locator, type Page } from "@playwright/test";
import { expectNoErrors, openApp, shadow } from "./helpers.js";

/** Drags from the center of `from` by (dx, dy) in steps, so the handle passes its drag threshold. */
async function drag(page: Page, from: Locator, dx: number, dy: number, release = true) {
  const box = (await from.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 8 });
  if (release) await page.mouse.up();
}

async function openLayers(page: Page) {
  const editor = shadow(page);
  await editor.getByRole("button", { name: "Layers", exact: true }).click();
  const panel = editor.getByRole("complementary", { name: "Layers" });
  await expect(panel).toHaveAttribute("data-docked", "");
  return { editor, panel, handle: panel.getByRole("button", { name: "Layers menu" }) };
}

/** Sizes match to a pixel: WebKit lays a resized panel out on whole pixels. */
function expectNear(actual: number, expected: number) {
  expect(Math.abs(actual - expected), `${actual} is within 1px of ${expected}`).toBeLessThanOrEqual(1);
}

async function reload(page: Page) {
  await page.reload();
  await page.waitForFunction(() => document.body.classList.contains("ready"));
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
});

test("the Layers handle replaces More: it names the panel and opens its commands and window rows", async ({ page }) => {
  const { errors } = await openApp(page);
  const { editor, panel, handle } = await openLayers(page);
  await expect(panel.getByRole("heading", { name: "Layers" })).toContainText("Layers");
  await expect(editor.getByRole("button", { name: /^(Layer|Frame) actions$/ })).toHaveCount(0);
  await handle.click();
  const menu = editor.getByRole("menu", { name: "Layers menu" });
  await expect(menu.getByRole("menuitem", { name: "Duplicate layer" })).toBeVisible();
  await expect(menu.getByRole("menuitemradio", { name: "Place on the right" })).toHaveAttribute("aria-checked", "true");
  await expect(menu.getByRole("menuitemradio", { name: "Place on the left" })).toHaveAttribute("aria-checked", "false");
  await expect(menu.getByRole("menuitemcheckbox", { name: "Float over artwork" })).toHaveAttribute("aria-checked", "false");
  // Nothing was resized yet, so there is no size to reset.
  await expect(menu.getByRole("menuitem", { name: "Reset size" })).toHaveCount(0);
  await handle.click();
  await expect(menu).toBeHidden();
  await expectNoErrors(errors);
});

test("dragging Layers by its handle docks it on the left beside the tools, and the dock is remembered", async ({ page }) => {
  const { errors } = await openApp(page);
  const { editor, panel, handle } = await openLayers(page);
  const rail = editor.getByRole("toolbar", { name: "Tools" });
  const view = () => editor.locator(".stage canvas").getAttribute("data-view");
  const resting = await view();
  await drag(page, handle, -900, 120, false);
  // The artwork never refits around a panel in flight.
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  expect(await view()).toBe(resting);
  // While dragging, each dock shows as a zone and the one nearest the pointer is marked.
  await expect(editor.locator(".dock-zone")).toHaveCount(2);
  await expect(editor.locator('.dock-zone[data-edge="left"]')).toHaveAttribute("data-active", "");
  await page.mouse.up();
  await expect(editor.locator(".dock-zone")).toHaveCount(0);
  await expect(panel).toHaveAttribute("data-dock-edge", "left");
  const placed = async () => {
    const [p, r] = [(await panel.boundingBox())!, (await rail.boundingBox())!];
    return { panelLeft: p.x, railRight: r.x + r.width, panelTop: p.y, railTop: r.y };
  };
  await expect.poll(async () => {
    const { panelLeft, railRight } = await placed();
    return panelLeft > railRight;
  }).toBe(true);
  // Dropping never opens the menu.
  await expect(editor.getByRole("menu")).toHaveCount(0);
  // Docked left, it resizes from its right and bottom edges.
  await expect(panel.getByRole("separator", { name: "Layers width" }).and(panel.locator('[data-edge="right"]'))).toBeVisible();
  await expect(panel.locator('.panel-resize[data-edge="left"]')).toBeHidden();
  await expect(panel.getByRole("separator", { name: "Layers height" })).toBeVisible();
  await reload(page);
  const again = await openLayers(page);
  await expect(again.panel).toHaveAttribute("data-dock-edge", "left");
  await expectNoErrors(errors);
});

test("Escape cancels a panel drag and the menu places it from the keyboard", async ({ page }) => {
  const { errors } = await openApp(page);
  const { editor, panel, handle } = await openLayers(page);
  const before = (await panel.boundingBox())!;
  await drag(page, handle, -700, 0, false);
  await page.keyboard.press("Escape");
  await expect(editor.locator(".dock-zone")).toHaveCount(0);
  await page.mouse.up();
  await expect(panel).toHaveAttribute("data-dock-edge", "right");
  expect((await panel.boundingBox())!.x).toBeCloseTo(before.x, 0);
  await expect(editor.getByRole("menu")).toHaveCount(0);

  await handle.focus();
  await page.keyboard.press("Enter");
  await editor.getByRole("menuitemradio", { name: "Place on the left" }).click();
  await expect(panel).toHaveAttribute("data-dock-edge", "left");
  await expect(handle).toBeFocused();
  await expectNoErrors(errors);
});

test("Layers resizes from its bottom edge and corner, remembers its size, and resets it", async ({ page }) => {
  const { errors } = await openApp(page);
  const { panel } = await openLayers(page);
  const height = panel.getByRole("separator", { name: "Layers height" });
  await panel.hover();
  const before = (await panel.boundingBox())!;
  await drag(page, height, 0, 160);
  const taller = (await panel.boundingBox())!;
  expectNear(taller.height, before.height + 160);
  expect(taller.y).toBeCloseTo(before.y, 0);
  await height.press("ArrowUp");
  await expect(height).toHaveAttribute("aria-valuenow", String(Math.round(taller.height) - 16));

  // The free corner (bottom left, docked right) resizes both at once.
  const corner = panel.locator('.panel-resize-corner[data-edge="bottom-left"]');
  await panel.hover();
  const start = (await panel.boundingBox())!;
  await drag(page, corner, -40, 30);
  const both = (await panel.boundingBox())!;
  expectNear(both.width, start.width + 40);
  expectNear(both.height, start.height + 30);
  expectNear(both.x + both.width, start.x + start.width);

  await reload(page);
  const again = await openLayers(page);
  await expect.poll(async () => Math.abs((await again.panel.boundingBox())!.height - both.height)).toBeLessThanOrEqual(1);
  expectNear((await again.panel.boundingBox())!.width, both.width);

  await again.handle.click();
  await again.editor.getByRole("menuitem", { name: "Reset size" }).click();
  await expect.poll(async () => Math.abs((await again.panel.boundingBox())!.height - before.height)).toBeLessThanOrEqual(1);
  await reload(page);
  const reset = await openLayers(page);
  expectNear((await reset.panel.boundingBox())!.height, before.height);

  // A double click on an edge forgets that axis alone.
  const resetWidth = reset.panel.getByRole("separator", { name: "Layers width" });
  await reset.panel.hover();
  await drag(page, resetWidth, -60, 0);
  await drag(page, reset.panel.getByRole("separator", { name: "Layers height" }), 0, 80);
  const grown = (await reset.panel.boundingBox())!;
  await resetWidth.dblclick();
  const after = (await reset.panel.boundingBox())!;
  expectNear(after.width, before.width);
  expectNear(after.height, grown.height);

  await expectNoErrors(errors);
});

test("Float over artwork lets the artwork use the room a panel takes, per panel and remembered", async ({ page }) => {
  // Narrow and tall, so the artwork's width is what the Layers panel limits.
  await page.setViewportSize({ width: 760, height: 900 });
  const { errors } = await openApp(page);
  const { editor, panel, handle } = await openLayers(page);
  const zoom = () => editor.locator(".stage canvas").evaluate((el) => Number((el as HTMLElement).dataset.view?.split(",")[2]));
  await expect.poll(zoom).toBeGreaterThan(0);
  const reserved = await zoom();
  await expect(panel).not.toHaveAttribute("data-artwork-overlay", "");
  await handle.click();
  const row = editor.getByRole("menuitemcheckbox", { name: "Float over artwork" });
  await row.click();
  // A view setting: the menu stays open for another change.
  await expect(row).toHaveAttribute("aria-checked", "true");
  await expect(panel).toHaveAttribute("data-artwork-overlay", "");
  await expect.poll(zoom).toBeGreaterThan(reserved);
  await page.keyboard.press("Escape");
  await reload(page);
  const again = await openLayers(page);
  await expect(again.panel).toHaveAttribute("data-artwork-overlay", "");
  // Animate keeps its own setting.
  await again.editor.getByRole("button", { name: "Animate", exact: true }).click();
  await expect(again.editor.getByRole("region", { name: "Animate" })).not.toHaveAttribute("data-artwork-overlay", "");
  await expectNoErrors(errors);
});

test("Animate shares the handle: its menu, and dragging it to the top below the top bars", async ({ page }) => {
  // With motion on: the artwork refits once the strip has settled, not to where it was mid-animation.
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const { errors } = await openApp(page);
  const editor = shadow(page);
  await editor.getByRole("button", { name: "Animate", exact: true }).click();
  const strip = editor.getByRole("region", { name: "Animate" });
  const handle = strip.getByRole("button", { name: "Animate menu" });
  await expect(handle).toBeVisible();
  await handle.click();
  const menu = editor.getByRole("menu", { name: "Animate menu" });
  await expect(menu.getByRole("menuitemradio", { name: "Place at the bottom" })).toHaveAttribute("aria-checked", "true");
  await expect(menu.getByRole("menuitemradio", { name: "Place at the top" })).toBeVisible();
  await page.keyboard.press("Escape");
  await drag(page, handle, 0, -700);
  await expect(strip).toHaveAttribute("data-dock-edge", "top");
  const top = (await strip.boundingBox())!;
  const options = (await editor.getByRole("toolbar", { name: "Tool options" }).boundingBox())!;
  expect(top.y).toBeLessThan(300);
  // It never covers the top bars, and the artwork fits below it.
  expect(top.y >= options.y + options.height || top.x >= options.x + options.width || top.x + top.width <= options.x).toBe(true);
  await expect.poll(async () => {
    // The artwork's top edge: the canvas publishes its pan (device px) and pixel ratio.
    const artTop = await editor.locator(".stage canvas").evaluate((el) => {
      const [, panY, , dpr] = (el as HTMLElement).dataset.view!.split(",").map(Number) as [number, number, number, number];
      return el.getBoundingClientRect().top + panY / dpr;
    });
    const settled = (await strip.boundingBox())!;
    return artTop >= settled.y + settled.height;
  }).toBe(true);
  await reload(page);
  await editor.getByRole("button", { name: "Animate", exact: true }).click();
  await expect(strip).toHaveAttribute("data-dock-edge", "top");
  await expectNoErrors(errors);
});

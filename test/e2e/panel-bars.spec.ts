import { expect, test, type Locator, type Page } from "@playwright/test";
import { expectNoErrors, openApp, shadow } from "./helpers.js";

/** Holds the center of `from` with the mouse until the panel lifts, then moves to a point and lets go. */
async function holdDrag(page: Page, from: Locator, x: number, y: number) {
  const box = (await from.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(450);
  await page.mouse.move(x, y, { steps: 10 });
  await page.mouse.up();
}

/** Holds the center of `at` with the mouse until the panel lifts, and lets go without moving. */
async function hold(page: Page, at: Locator) {
  const box = (await at.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(450);
  await page.mouse.up();
}

type Rect = { x: number; y: number; width: number; height: number; name: string };

/** Every bar and panel on screen, and the artwork's rectangle (from the view the canvas publishes). */
async function chrome(page: Page): Promise<{ groups: Rect[]; art: Rect }> {
  return shadow(page).locator(".app").evaluate((app) => {
    const groups = [...app.querySelectorAll<HTMLElement>(":scope > .float")]
      .filter((el) => el.offsetWidth && el.offsetHeight && getComputedStyle(el).visibility !== "hidden" && !el.hasAttribute("data-artwork-overlay"))
      .map((el) => {
        const r = el.getBoundingClientRect();
        return { x: r.x, y: r.y, width: r.width, height: r.height, name: el.getAttribute("aria-label") ?? el.className };
      });
    const canvas = app.querySelector<HTMLCanvasElement>(".stage canvas")!;
    const [panX, panY, zoom, dpr] = canvas.dataset.view!.split(",").map(Number) as [number, number, number, number];
    const c = canvas.getBoundingClientRect();
    const editor = (app.getRootNode() as ShadowRoot).host as HTMLElement & { document?: { width: number; height: number } };
    const doc = { width: Number(editor.getAttribute("width") ?? 32), height: Number(editor.getAttribute("height") ?? 32) };
    return { groups, art: { x: c.x + panX / dpr, y: c.y + panY / dpr, width: (doc.width * zoom) / dpr, height: (doc.height * zoom) / dpr, name: "artwork" } };
  });
}

const apart = (a: Rect, b: Rect) => a.x + a.width <= b.x + 1 || b.x + b.width <= a.x + 1 || a.y + a.height <= b.y + 1 || b.y + b.height <= a.y + 1;

/** No two groups overlap, and the artwork is clear of every one that reserves room. */
async function expectLaidOut(page: Page) {
  await expect.poll(async () => {
    const { groups, art } = await chrome(page);
    const clashes: string[] = [];
    for (const [i, a] of groups.entries()) {
      for (const b of groups.slice(i + 1)) if (!apart(a, b)) clashes.push(`${a.name} / ${b.name}`);
      if (!apart(a, art)) clashes.push(`${a.name} / artwork`);
    }
    return clashes;
  }).toEqual([]);
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
});

test("holding any bar opens its menu; a click on the same control still does what it did", async ({ page }) => {
  const { errors } = await openApp(page);
  const editor = shadow(page);
  const menu = (name: string) => editor.getByRole("menu", { name: `${name} menu`, exact: true });
  // Colors: a click picks a swatch; a hold opens Colors' menu (its palette rows, then where it goes) and picks nothing.
  const swatch = editor.locator(".quick .swatch").nth(3);
  await hold(page, swatch);
  await expect(menu("Colors").getByRole("menuitem", { name: /^Load palette/ })).toBeVisible();
  await expect(menu("Colors").getByRole("menuitemradio", { name: "Place at the bottom" })).toHaveAttribute("aria-checked", "true");
  await expect(swatch).not.toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Escape");
  await swatch.click();
  await expect(swatch).toHaveAttribute("aria-selected", "true");
  // Tools: a hold on a tool leaves the current tool as it was.
  const eraser = editor.getByRole("button", { name: "Eraser", exact: true });
  await hold(page, eraser);
  await expect(menu("Tools").getByRole("menuitem", { name: "Hide Tools" })).toBeVisible();
  await expect(eraser).toHaveAttribute("aria-pressed", "false");
  await page.keyboard.press("Escape");
  await eraser.click();
  await expect(eraser).toHaveAttribute("aria-pressed", "true");
  // Zoom: a secondary click opens the same menu at once; its zoom rows come first.
  await editor.getByRole("toolbar", { name: "View", exact: true }).click({ button: "right", position: { x: 4, y: 20 } });
  await expect(menu("Zoom").getByRole("menuitem").first()).toHaveAccessibleName(/^Zoom in/);
  await expect(menu("Zoom").getByRole("menuitemradio", { name: "Place at the top" })).toBeVisible();
  await page.keyboard.press("Escape");
  // Document holds the Main menu: its own menu has no Hide.
  await hold(page, editor.locator(".doc-btn"));
  await expect(menu("Document").getByRole("menuitemradio")).toHaveCount(4);
  await expect(menu("Document").getByRole("menuitem", { name: /^Hide/ })).toHaveCount(0);
  await page.keyboard.press("Escape");
  // The keyboard's context-menu shortcut on a focused control opens its bar's menu.
  await eraser.focus();
  await page.keyboard.press("Shift+F10");
  await expect(menu("Tools")).toBeVisible();
  await page.keyboard.press("Escape");
  await expectNoErrors(errors);
});

test("the Main menu's Panels lists each panel's own menu group", async ({ page }) => {
  const { errors } = await openApp(page);
  const editor = shadow(page);
  await editor.locator(".doc-btn").click();
  await editor.getByRole("menuitem", { name: "Panels", exact: true }).click();
  const panels = editor.getByRole("menu").last();
  await expect(panels.getByText("Hold any panel to move it or open its menu.")).toBeVisible();
  for (const name of ["Document", "Tools", "Tool options", "Colors", "Zoom", "Quick actions"]) {
    await expect(panels.getByRole("menuitem", { name, exact: true })).toHaveAttribute("aria-haspopup", "menu");
  }
  await panels.getByRole("menuitem", { name: "Zoom", exact: true }).click();
  const zoom = editor.getByRole("menu").last();
  await expect(zoom.getByRole("menuitem").first()).toHaveAccessibleName(/^Zoom in/);
  await zoom.getByRole("menuitemradio", { name: "Place on the left" }).click();
  await expect(editor.getByRole("toolbar", { name: "View", exact: true })).toHaveAttribute("data-dock-edge", "left");
  await expectNoErrors(errors);
});

test("bars held and moved to each edge take its shape, keep clear of each other and the artwork, and are remembered", async ({ page }) => {
  const { errors } = await openApp(page);
  const editor = shadow(page);
  await editor.getByRole("button", { name: "Layers", exact: true }).click();
  const viewport = page.viewportSize()!;
  const colors = editor.getByRole("toolbar", { name: "Colors", exact: true });
  const tools = editor.getByRole("toolbar", { name: "Tools", exact: true });
  const zoom = editor.getByRole("toolbar", { name: "View", exact: true });
  const quick = editor.getByRole("toolbar", { name: "Quick actions", exact: true });
  const doc = editor.getByRole("toolbar", { name: "Document", exact: true });

  await holdDrag(page, editor.locator(".quick .swatch").nth(2), 20, viewport.height / 2);
  await expect(colors).toHaveAttribute("data-dock-edge", "left");
  await expect(colors).toHaveAttribute("aria-orientation", "vertical");
  let box = (await colors.boundingBox())!;
  expect(box.height).toBeGreaterThan(box.width);
  await expectLaidOut(page);

  await holdDrag(page, editor.getByRole("button", { name: "Fill", exact: true }), viewport.width / 2, 20);
  await expect(tools).toHaveAttribute("data-dock-edge", "top");
  await expect(tools).toHaveAttribute("aria-orientation", "horizontal");
  box = (await tools.boundingBox())!;
  expect(box.width).toBeGreaterThan(box.height);
  await expectLaidOut(page);

  await holdDrag(page, zoom.getByRole("button", { name: /^Zoom:/ }), viewport.width - 20, viewport.height / 2);
  await expect(zoom).toHaveAttribute("data-dock-edge", "right");
  await holdDrag(page, editor.getByRole("button", { name: "Panels", exact: true }), viewport.width / 2, viewport.height - 20);
  await expect(quick).toHaveAttribute("data-dock-edge", "bottom");
  await holdDrag(page, editor.locator(".doc-btn"), viewport.width - 20, viewport.height / 3);
  await expect(doc).toHaveAttribute("data-dock-edge", "right");
  await expect(doc).toHaveAttribute("aria-orientation", "vertical");
  await expectLaidOut(page);
  // Layers steps in beside the columns on its side.
  const layers = (await editor.getByRole("complementary", { name: "Layers" }).boundingBox())!;
  const zoomBox = (await zoom.boundingBox())!;
  expect(layers.x + layers.width).toBeLessThanOrEqual(zoomBox.x + 1);

  await page.reload();
  await page.waitForFunction(() => document.body.classList.contains("ready"));
  await expect(colors).toHaveAttribute("data-dock-edge", "left");
  await expect(tools).toHaveAttribute("data-dock-edge", "top");
  await expect(doc).toHaveAttribute("data-dock-edge", "right");
  await expectLaidOut(page);

  // Back home from the menu: the default place drops the saved one.
  await colors.click({ button: "right", position: { x: 20, y: 4 } });
  await editor.getByRole("menuitemradio", { name: "Place at the bottom" }).click();
  await expect(colors).not.toHaveAttribute("data-dock-edge", /./);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("pixiful-panels") ?? "{}"));
  expect(saved.colors).toBeUndefined();
  await expectLaidOut(page);
  await expectNoErrors(errors);
});

test("Tool options stay a row: they move between the top and the bottom only", async ({ page }) => {
  const { errors } = await openApp(page);
  const editor = shadow(page);
  const options = editor.getByRole("toolbar", { name: "Tool options", exact: true });
  await options.getByRole("button", { name: "Tool options" }).click({ button: "right" });
  await expect(editor.getByRole("menu", { name: "Tool options menu" })).toBeVisible();
  const menu = editor.getByRole("menu");
  await expect(menu.getByRole("menuitemradio")).toHaveCount(2);
  await menu.getByRole("menuitemradio", { name: "Place at the bottom" }).click();
  await expect(options).toHaveAttribute("data-dock-edge", "bottom");
  const box = (await options.boundingBox())!;
  expect(box.y).toBeGreaterThan(page.viewportSize()!.height / 2);
  await expectLaidOut(page);
  await expectNoErrors(errors);
});

test.describe("on a touch phone", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 760 } });

  test("a held bar moves to any edge, apart from where it sits on a wide screen; a swipe still scrolls", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "Touch is driven through the Chrome DevTools Protocol");
    const { errors } = await openApp(page);
    const editor = shadow(page);
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: "touchStart" | "touchMove" | "touchEnd", x = 0, y = 0) =>
      cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
    const rail = editor.getByRole("toolbar", { name: "Tools", exact: true });
    const fill = (await editor.getByRole("button", { name: "Fill", exact: true }).boundingBox())!;
    const x = fill.x + fill.width / 2;
    const y = fill.y + fill.height / 2;
    // A swipe along the swatch strip scrolls it and lifts nothing.
    const strip = editor.locator(".quick");
    const s = (await strip.boundingBox())!;
    await touch("touchStart", s.x + s.width - 20, s.y + s.height / 2);
    for (let i = 1; i <= 8; i++) await touch("touchMove", s.x + s.width - 20 - 20 * i, s.y + s.height / 2);
    await touch("touchEnd");
    await expect.poll(() => strip.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
    await expect(editor.locator("[data-lifted]")).toHaveCount(0);
    // Held, then moved to the right edge: the rail becomes a column there.
    await touch("touchStart", x, y);
    await page.waitForTimeout(650);
    for (let i = 1; i <= 12; i++) await touch("touchMove", x + (380 - x) * i / 12, y - 300 * i / 12);
    await touch("touchEnd");
    await expect(rail).toHaveAttribute("data-dock-edge", "right");
    await expect(rail).toHaveAttribute("aria-orientation", "vertical");
    await expect(editor.getByRole("button", { name: "Fill", exact: true })).toHaveAttribute("aria-pressed", "false");
    await expectLaidOut(page);
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem("pixiful-panels") ?? "{}"))).toEqual({ tools: { phoneDock: "right" } });
    // A wide screen keeps its own place for the rail.
    await page.setViewportSize({ width: 1000, height: 760 });
    await expect(rail).not.toHaveAttribute("data-dock-edge", /./);
    await expectNoErrors(errors);
  });
});

test("Layers docks at the bottom and grows up; Animate docks on a side as a column", async ({ page }) => {
  const { errors } = await openApp(page);
  const editor = shadow(page);
  await editor.getByRole("button", { name: "Layers", exact: true }).click();
  await editor.getByRole("button", { name: "Animate", exact: true }).click();
  const layers = editor.getByRole("complementary", { name: "Layers" });
  await layers.getByRole("button", { name: "Layers menu" }).click();
  await editor.getByRole("menuitemradio", { name: "Place at the bottom" }).click();
  await expect(layers).toHaveAttribute("data-dock-edge", "bottom");
  await expect(layers).toHaveAttribute("data-resize-edges", "left top");
  const before = (await layers.boundingBox())!;
  expect(before.y + before.height).toBeGreaterThan(page.viewportSize()!.height - 40);
  await expectLaidOut(page);
  // Its top edge resizes it upward; its bottom stays put.
  await layers.hover();
  const top = layers.getByRole("separator", { name: "Layers height" });
  const handle = (await top.boundingBox())!;
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
  await page.mouse.down();
  await page.mouse.move(handle.x + handle.width / 2, handle.y - 80, { steps: 6 });
  await page.mouse.up();
  const taller = (await layers.boundingBox())!;
  expect(Math.abs(taller.y + taller.height - (before.y + before.height))).toBeLessThanOrEqual(1);
  expect(taller.height).toBeGreaterThan(before.height + 60);
  await expectLaidOut(page);

  const strip = editor.getByRole("region", { name: "Animate" });
  await holdDrag(page, strip.getByRole("button", { name: "Play" }), 20, page.viewportSize()!.height / 2);
  await expect(strip).toHaveAttribute("data-dock-edge", "left");
  await expect(strip).toHaveAttribute("data-orient", "vertical");
  const column = (await strip.boundingBox())!;
  expect(column.height).toBeGreaterThan(column.width);
  await expectLaidOut(page);
  // Its menu opens beside the column.
  await strip.getByRole("button", { name: "Animate menu" }).click();
  const menu = (await editor.getByRole("menu", { name: "Animate menu" }).boundingBox())!;
  expect(menu.x).toBeGreaterThanOrEqual(column.x + column.width);
  await expectNoErrors(errors);
});

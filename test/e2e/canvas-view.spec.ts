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
  await shadow(page).locator(".zoom-btn").click();
  return shadow(page).getByRole("menu");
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

    // A doc-pixel boundary inside a checker cell still carries that cell's colour.
    expect(await sampleEdge(page, 1, 4)).toEqual(DARK_A);

    // The readout carries a small chevron so View is discoverable but the label stays the zoom.
    const zoom = shadow(page).locator(".zoom-btn");
    await expect(zoom).toHaveAttribute("aria-label", /^View: zoom /);
    await expect(zoom.locator(".zoom-chevron svg")).toBeVisible();
    await expect(zoom).toHaveText(/^\d+(\.\d)?×$/);
  });

  test("the View menu turns the grid on, and it reads over both checkers", async ({ page }) => {
    await openApp(page);
    await page.evaluate(() => document.querySelector("pixiful-editor")!.setAttribute("theme", "dark"));
    await settle(page);
    let menu = await openView(page);
    await expect(menu.getByRole("menuitem", { name: "Show pixel grid" })).toBeVisible();
    await expect(menu.getByRole("menuitemradio", { name: "Background: match theme", checked: true })).toBeVisible();
    await menu.getByRole("menuitem", { name: "Show pixel grid" }).click();
    await settle(page);

    const line = await sampleEdge(page, 1, 4);
    expect(line[0]!).toBeGreaterThan(DARK_A[0]!);

    menu = await openView(page);
    await menu.getByRole("menuitemradio", { name: "Background: light", checked: false }).press("Enter");
    await expect(shadow(page).locator(".zoom-btn")).toBeFocused();
    await settle(page);
    expect((await sampleEdge(page, 1, 4))[0]).toBeLessThan(LIGHT_A[0]!);

    menu = await openView(page);
    await expect(menu.getByRole("menuitemradio", { name: "Background: light", checked: true })).toBeVisible();
    await expect(menu.getByRole("menuitem", { name: "Hide pixel grid" })).toBeVisible();
    await menu.getByRole("menuitem", { name: "Hide pixel grid" }).click();
    await settle(page);
    expect(await sampleEdge(page, 1, 4)).toEqual(LIGHT_A);

    menu = await openView(page);
    await menu.getByRole("menuitem", { name: /Actual size/ }).click();
    menu = await openView(page);
    await menu.getByRole("menuitem", { name: "Show pixel grid" }).click();
    await expect(shadow(page).locator(".notice")).toHaveText("Zoom in to see the pixel grid");
  });

  test("light, dark and theme backgrounds stay local view state and never change the artwork", async ({ page }) => {
    await openApp(page);
    await click(page, 3, 3);
    await settle(page);

    let menu = await openView(page);
    await menu.getByRole("menuitemradio", { name: "Background: light" }).click();
    await settle(page);
    expect(await sampleDoc(page, 4, 4)).toEqual(LIGHT_A);
    expect(await sampleDoc(page, 12, 4)).toEqual(LIGHT_B);

    // The explicit choice ignores the editor theme until reset to it.
    await page.evaluate(() => document.querySelector("pixiful-editor")!.setAttribute("theme", "light"));
    await settle(page);
    expect(await sampleDoc(page, 4, 4)).toEqual(LIGHT_A);

    menu = await openView(page);
    await menu.getByRole("menuitemradio", { name: "Background: dark" }).click();
    await settle(page);
    expect(await sampleDoc(page, 4, 4)).toEqual(DARK_A);
    expect(await sampleDoc(page, 12, 4)).toEqual(DARK_B);

    menu = await openView(page);
    await menu.getByRole("menuitemradio", { name: "Background: match theme" }).click();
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
});

test.describe("View on compact and embedded editors", () => {
  test("a short host reaches the same controls through Document > View options", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 240 });
    await openApp(page);
    await expect(shadow(page).locator(".zoombar")).toBeHidden();

    await shadow(page).locator(".doc-btn").click();
    const docMenu = shadow(page).getByRole("menu");
    await docMenu.getByRole("menuitem", { name: "View options" }).click();
    const viewMenu = shadow(page).getByRole("menu");
    await viewMenu.getByRole("menuitemradio", { name: "Background: dark" }).click();
    await settle(page);

    expect(await sampleDoc(page, 4, 4)).toEqual(DARK_A);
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
    await menu.getByRole("menuitem", { name: "View options" }).click();
    await page.locator(one).getByRole("menu").getByRole("menuitemradio", { name: "Background: light" }).click();
    await settle(page);

    expect(await sampleDoc(page, 4, 4, one)).toEqual(LIGHT_A);
    // The sibling instance is untouched by another editor's view state.
    expect(await sampleDoc(page, 4, 4, two)).toEqual(DARK_A);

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

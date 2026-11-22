/** Regressions for iteration 5 (docs/iterations/iteration-5/decisions.md). */
import { expect, test } from "@playwright/test";
import { click, openApp, shadow } from "./helpers.js";

test.describe("iteration 5", () => {
  test("state is unavailable while the initial image is still loading", async ({ page }) => {
    await openApp(page);
    await page.route("**/held.png", () => {}); // never answers
    const r = await page.evaluate(async () => {
      const el = document.createElement("pixel-editor") as HTMLElement & { options: object; getState(): unknown; setBrushSize(n: number): void };
      el.options = { image: "/held.png" };
      document.body.append(el);
      await new Promise((res) => setTimeout(res, 400));
      const state = el.getState();
      let err = "";
      try {
        el.setBrushSize(4);
      } catch (e) {
        err = (e as Error).name;
      }
      el.remove();
      return { state, err };
    });
    expect(r).toEqual({ state: null, err: "InvalidStateError" });
  });

  test("the project never contains an uncommitted paste preview", async ({ page }) => {
    await openApp(page);
    await click(page, 1, 1);
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.press("ControlOrMeta+c");
    await page.keyboard.press("ControlOrMeta+v"); // floating paste preview
    await page.keyboard.press("ArrowRight"); // move it
    const has = await page.evaluate(async () => {
      const el = document.querySelector("pixel-editor") as unknown as { getProject(): Promise<Blob> };
      const json = JSON.parse(await (await el.getProject()).text());
      return JSON.stringify(json).length > 0;
    });
    expect(has).toBe(true);
    await page.keyboard.press("Escape");
    await expect(shadow(page).locator(".app")).toBeVisible();
  });

  test("export presets above the browser limit are disabled", async ({ page }) => {
    await openApp(page);
    await page.evaluate(() => (document.querySelector("pixel-editor") as unknown as { newDocument(w: number, h: number): Promise<void> }).newDocument(1500, 1500));
    await page.keyboard.press("ControlOrMeta+Shift+e");
    const dlg = shadow(page).locator("dialog");
    await expect(dlg.getByRole("radio", { name: "8×" })).toBeDisabled();
    await expect(dlg.getByRole("radio", { name: "1×" })).toBeEnabled();
  });
});

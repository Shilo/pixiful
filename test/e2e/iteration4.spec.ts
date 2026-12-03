/** Regressions for iteration 4 (docs/iterations/iteration-4/decisions.md). */
import { expect, test } from "@playwright/test";
import { click, openApp, pixelAt, shadow } from "./helpers.js";

type El = HTMLElement & {
  ready: Promise<void>;
  setTool(t: string): void;
  setColor(hex: string, which?: string): void;
  setBrushSize(n: number): void;
  getState(): { tool: string; brushSize: number } | null;
};

test.describe("iteration 4", () => {
  test("embed setters validate input and refuse calls before ready", async ({ page }) => {
    await openApp(page);
    const r = await page.evaluate(async () => {
      const out: string[] = [];
      const fresh = document.createElement("pixiful-editor") as unknown as El;
      try {
        fresh.setTool("move");
      } catch (e) {
        out.push((e as DOMException).name);
      }
      const el = document.querySelector("pixiful-editor") as unknown as El;
      for (const f of [() => el.setColor("#abcdef", "typo"), () => el.setBrushSize(Number.NaN), () => el.setBrushSize(65), () => el.setTool("lasso")]) {
        try {
          f();
          out.push("ok");
        } catch (e) {
          out.push((e as Error).name);
        }
      }
      el.setBrushSize(9);
      out.push(String(el.getState()!.brushSize));
      return out;
    });
    expect(r).toEqual(["InvalidStateError", "RangeError", "RangeError", "RangeError", "RangeError", "9"]);
  });

  test("detaching during the initial load settles ready", async ({ page }) => {
    await openApp(page);
    const name = await page.evaluate(async () => {
      const el = document.createElement("pixiful-editor") as unknown as El & { options: object };
      el.options = { image: "/never-responds.png" };
      document.body.append(el);
      await new Promise((r) => setTimeout(r, 50));
      el.remove();
      try {
        await Promise.race([el.ready, new Promise((_, rej) => setTimeout(() => rej(new Error("pending")), 2000))]);
        return "resolved";
      } catch (e) {
        return (e as Error).name;
      }
    });
    expect(["AbortError", "ImageLoadError"]).toContain(name);
  });

  test("export Cancel never downloads", async ({ page }) => {
    await openApp(page);
    await click(page, 2, 2);
    const ed = shadow(page);
    let downloads = 0;
    page.on("download", () => downloads++);
    await page.keyboard.press("ControlOrMeta+Shift+e");
    const dlg = ed.locator("dialog");
    await expect(dlg).toBeVisible();
    // Start a (slow enough) GIF-free PNG export at 8x, then cancel at once.
    await dlg.getByRole("radio", { name: "8×" }).click();
    await dlg.getByRole("button", { name: "Cancel" }).click();
    await expect(dlg).toBeHidden();
    await page.waitForTimeout(300);
    expect(downloads).toBe(0);
  });

  test("export dialog: presets and Custom, no slider", async ({ page }) => {
    await openApp(page);
    const ed = shadow(page);
    await page.keyboard.press("ControlOrMeta+Shift+e");
    const dlg = ed.locator("dialog");
    await expect(dlg.locator('input[type="range"]')).toHaveCount(0);
    const custom = dlg.getByRole("spinbutton", { name: "Custom scale" });
    await expect(custom).toBeHidden();
    await dlg.getByRole("radio", { name: "Custom" }).click();
    await expect(custom).toBeVisible();
    await custom.fill("3");
    await expect(dlg.locator("output")).toHaveText(/96 × 96 px/);
  });

  test("Document menu has no doubled, leading or trailing separators", async ({ page }) => {
    await openApp(page);
    const ed = shadow(page);
    await ed.locator(".doc-btn").click();
    const seq = await ed.locator(".menu").evaluate((m) => [...m.children].map((c) => c.tagName));
    expect(seq[0]).not.toBe("HR");
    expect(seq.at(-1)).not.toBe("HR");
    for (let i = 1; i < seq.length; i++) expect(seq[i] === "HR" && seq[i - 1] === "HR").toBe(false);
  });

  test("keyboard draws a rectangle selection from the canvas", async ({ page }) => {
    await openApp(page);
    const canvas = shadow(page).locator(".stage canvas");
    await canvas.focus();
    await page.keyboard.press("m");
    await canvas.focus();
    await page.keyboard.press("ArrowLeft"); // crosshair on at 16,16
    await page.keyboard.press("Enter"); // anchor
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter"); // finish
    const live = await shadow(page).locator("[aria-live]").first().textContent();
    expect(live).toMatch(/Selected 3 by 2/);
  });

  test("tool changes and undo are announced", async ({ page }) => {
    await openApp(page);
    await click(page, 3, 3);
    const canvas = shadow(page).locator(".stage canvas");
    await canvas.focus();
    await page.keyboard.press("e");
    const live = shadow(page).locator(".sr-only[aria-live]").first();
    await expect(live).toHaveText("Eraser");
    await page.keyboard.press("ControlOrMeta+z");
    await expect(live).toHaveText(/^Undid /);
    expect((await pixelAt(page, 3, 3))[3]).toBe(0);
  });

  test("setTool accepts the documented shape and selection aliases", async ({ page }) => {
    await openApp(page);
    const tools = await page.evaluate(() => {
      const el = document.querySelector("pixiful-editor") as unknown as El;
      return ["line", "rect", "ellipse", "wand"].map((t) => {
        el.setTool(t);
        return el.getState()!.tool;
      });
    });
    expect(tools).toEqual(["shape", "shape", "shape", "select"]);
  });
});

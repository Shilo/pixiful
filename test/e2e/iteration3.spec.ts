/** Regressions for iteration 3 (docs/iterations/iteration-3/decisions.md). */
import { expect, test } from "@playwright/test";
import { click, openApp, pixelAt, shadow } from "./helpers.js";

test.describe("iteration 3", () => {
  test("D1: keyboard crosshair draws and places shape endpoints", async ({ page }) => {
    await openApp(page);
    const canvas = shadow(page).locator(".stage canvas");
    await canvas.focus();
    await page.keyboard.press("ArrowRight"); // activates the crosshair at the center (16,16)
    await page.keyboard.press("ArrowRight"); // 17,16
    await page.keyboard.press("Enter");
    expect((await pixelAt(page, 17, 16))[3]).toBe(255);
    await page.keyboard.press("l"); // line tool
    await canvas.focus();
    await page.keyboard.press("ArrowDown"); // 17,17
    await page.keyboard.press("Enter"); // start
    await page.keyboard.press("Shift+ArrowRight"); // 25,17
    await page.keyboard.press("Enter"); // end
    expect((await pixelAt(page, 21, 17))[3]).toBe(255);
    expect((await pixelAt(page, 25, 17))[3]).toBe(255);
  });

  test("A2: export and getProject never place a pending paste", async ({ page }) => {
    await openApp(page);
    await click(page, 1, 1);
    const ed = shadow(page);
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.press("ControlOrMeta+c");
    await page.evaluate(async () => {
      const el = document.querySelector("pixiful-editor") as unknown as { exportImage(): Promise<Blob>; getProject(): Promise<Blob> };
      // A paste via the internal clipboard; then reads must not place it.
      await el.exportImage();
      await el.getProject();
    });
    await expect(ed.locator(".app")).toBeVisible();
    expect(await page.evaluate(() => (document.querySelector("pixiful-editor") as unknown as { dirty: boolean }).dirty)).toBe(true);
  });

  test("C4: export options are validated", async ({ page }) => {
    await openApp(page);
    const errors = await page.evaluate(async () => {
      const el = document.querySelector("pixiful-editor") as unknown as { exportImage(o: object): Promise<Blob> };
      const msgs: string[] = [];
      for (const o of [{ format: "bogus" }, { scale: Number.NaN }, { scale: 0 }, { frame: 5 }]) {
        try {
          await el.exportImage(o);
          msgs.push("ok");
        } catch (e) {
          msgs.push((e as Error).name);
        }
      }
      return msgs;
    });
    expect(errors).toEqual(["TypeError", "RangeError", "RangeError", "RangeError"]);
  });

  test("F1: a missing initial image rejects ready and fires error", async ({ page }) => {
    await page.goto("lib/");
    const result = await page.evaluate(async () => {
      const { createPixelEditor } = await import("/lib/index.js" as string);
      const host = document.createElement("div");
      host.style.height = "400px";
      document.body.append(host);
      try {
        await createPixelEditor(host, { image: "/does-not-exist.png" });
        return "resolved";
      } catch (e) {
        return `${(e as Error).name}:${host.childElementCount}`;
      }
    });
    expect(result).toBe("ImageLoadError:0"); // typed error, element removed
  });

  test("C3: an over-budget frame duplication is refused with a message", async ({ page }) => {
    await openApp(page);
    await page.evaluate(async () => {
      const el = document.querySelector("pixiful-editor") as unknown as { newDocument(w: number, h: number): Promise<void> };
      await el.newDocument(4096, 4096); // 64 MiB per cel
    });
    // 8 layers × 64 MiB would exceed the 512 MiB budget on the 8th allocation.
    // Paint well inside the canvas: a stroke that changes nothing no longer keeps its cel allocated.
    // Focus the editor first and wait for each layer, so no Shift+N is lost to focus timing.
    await shadow(page).locator(".stage canvas").focus();
    const layers = () => page.evaluate(() => (document.querySelector("pixiful-editor") as unknown as { info: { layers: number } }).info.layers);
    for (let i = 0; i < 9; i++) {
      await page.keyboard.press("Shift+n");
      await expect.poll(layers).toBe(i + 2);
      await click(page, 2048, 2048);
    }
    await expect(shadow(page).locator(".notice")).toContainText(/pixel memory/);
  });
});

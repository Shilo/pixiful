/**
 * Safari paths exercised in every engine: Safari's trackpad pinch (gesture events, synthesized
 * here: Playwright cannot pinch a trackpad) and an image copy whose clipboard item is handed over
 * within the click (Safari refuses a write after an await). Real Safari was not run.
 */
import { expect, test, type Page } from "@playwright/test";
import { docToClient, drawLine, expectNoErrors, openApp, shadow } from "./helpers.js";

const zoomOf = (page: Page) => shadow(page).locator(".stage canvas").evaluate((el: HTMLCanvasElement) => Number(el.dataset.view!.split(",")[2]));

test("a Safari trackpad pinch (gesture events) zooms the canvas and never the page", async ({ page }) => {
  const { errors } = await openApp(page);
  const before = await zoomOf(page);
  const at = await docToClient(page, 16, 16);
  const prevented = await page.evaluate(({ x, y }) => {
    const canvas = document.querySelector("pixiful-editor")!.shadowRoot!.querySelector(".stage canvas")!;
    const fire = (type: string, scale: number) => {
      const e = Object.assign(new Event(type, { bubbles: true, cancelable: true }), { scale, clientX: x, clientY: y });
      canvas.dispatchEvent(e);
      return e.defaultPrevented;
    };
    return [fire("gesturestart", 1), fire("gesturechange", 1.5), fire("gesturechange", 2.1), fire("gestureend", 2.1)];
  }, at);
  expect(prevented).toEqual([true, true, true, true]);
  await expect.poll(() => zoomOf(page)).toBeGreaterThan(before * 1.5);
  await expectNoErrors(errors);
});

test("Copy image hands the clipboard a PNG within the click", async ({ page }) => {
  const { errors } = await openApp(page);
  await drawLine(page, [2, 2], [8, 2]);
  await page.evaluate(() => {
    const w = window as unknown as { copied?: Promise<string>; inClick?: boolean };
    // Recorded synchronously: Safari allows a clipboard write only in the gesture's task.
    document.addEventListener("click", () => { w.inClick = true; queueMicrotask(() => setTimeout(() => (w.inClick = false))); }, true);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        write: (items: ClipboardItem[]) => {
          const during = w.inClick;
          w.copied = items[0]!.getType("image/png").then((b) => `${during}:${b.type}:${b.size > 0}`);
          return w.copied.then(() => {});
        },
      },
    });
  });
  await shadow(page).locator(".doc-btn").click();
  await shadow(page).getByRole("menuitem", { name: "Export…", exact: true }).click();
  const dialog = shadow(page).getByRole("dialog", { name: "Export" });
  await dialog.getByRole("button", { name: "Copy image" }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { copied?: Promise<string> }).copied)).toBe("true:image/png:true");
  await expect(shadow(page).getByRole("status").filter({ hasText: "Image copied" })).toHaveCount(1);
  await expectNoErrors(errors);
});

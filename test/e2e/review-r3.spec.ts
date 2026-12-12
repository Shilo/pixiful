/** Regressions for the round-3 challenger review (docs/design/iteration2-codex-review.md). */
import { expect, test } from "@playwright/test";
import { click, docToClient, openApp, pixelAt, shadow } from "./helpers.js";

test.describe("round-3 review regressions", () => {
  test("#1 typing a hex value keeps focus and commits the full color", async ({ page }) => {
    await openApp(page);
    const ed = shadow(page);
    await ed.locator(".well").click();
    const hex = ed.getByRole("textbox", { name: "Hex color" });
    await hex.fill("");
    await hex.pressSequentially("#12abef");
    await expect(hex).toBeFocused();
    await expect(ed.getByRole("button", { name: "Pencil" })).toHaveAttribute("aria-pressed", "true"); // "e" did not switch tools
    await hex.press("Enter");
    await page.keyboard.press("Escape");
    await expect(ed.locator(".pop")).toHaveCount(0);
    await click(page, 1, 1);
    expect(await pixelAt(page, 1, 1)).toEqual([0x12, 0xab, 0xef, 255]);
  });

  test("#5 a stroke keeps the rail steady and releases it for the next click", async ({ page }) => {
    await openApp(page);
    await click(page, 2, 2);
    const ed = shadow(page);
    const eraser = ed.getByRole("button", { name: "Eraser", exact: true });
    const box = (await eraser.boundingBox())!;
    const point = await docToClient(page, 5, 5);
    await page.mouse.move(point.x, point.y);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    const during = await ed.locator(".rail").evaluate(el => {
      const css = getComputedStyle(el);
      return [css.opacity, ...el.getAnimations().filter(a => a instanceof CSSTransition && a.transitionProperty === "opacity").map(a => a.playState)];
    });
    await page.mouse.up();
    expect(during).toEqual(["1"]);
    await expect(ed.locator(".app")).not.toHaveClass(/stroking/);
    await expect(eraser).toHaveAttribute("aria-pressed", "false");
    await eraser.click();
    await expect(eraser).toHaveAttribute("aria-pressed", "true");
  });

  test("touch and pen strokes block the rail until release or cancellation", async ({ page }) => {
    await openApp(page);
    await click(page, 2, 2); // dismiss the first-mark hint
    const point = await docToClient(page, 5, 5);
    const states = await shadow(page).evaluate(async (host, point) => {
      const root = host.shadowRoot!;
      const canvas = root.querySelector<HTMLCanvasElement>(".stage canvas")!;
      const rail = root.querySelector(".rail")!;
      canvas.setPointerCapture = canvas.releasePointerCapture = () => {};
      const result: string[] = [];
      for (const [pointerType, end] of [["touch", "pointerup"], ["pen", "pointercancel"]] as const) {
        for (const type of ["pointerdown", end]) {
          canvas.dispatchEvent(new PointerEvent(type, {
            pointerId: 11, pointerType, isPrimary: true, clientX: point.x, clientY: point.y,
            button: 0, buttons: type === "pointerdown" ? 1 : 0, bubbles: true, composed: true, cancelable: true,
          }));
          await new Promise(requestAnimationFrame);
          result.push(getComputedStyle(rail).pointerEvents);
        }
      }
      return result;
    }, point);
    expect(states).toEqual(["none", "auto", "none", "auto"]);
  });

  test("#6 dialogs stay inside the editor and return focus", async ({ page }) => {
    await openApp(page);
    const ed = shadow(page);
    const exportBtn = ed.getByRole("button", { name: "Export" });
    await exportBtn.click();
    const dialog = ed.getByRole("dialog", { name: "Export" });
    await expect(dialog).toBeVisible();
    const app = (await ed.locator(".app").boundingBox())!;
    const d = (await dialog.boundingBox())!;
    expect(d.x).toBeGreaterThanOrEqual(app.x);
    expect(d.x + d.width).toBeLessThanOrEqual(app.x + app.width);
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(exportBtn).toBeFocused();
  });

  test("#7 Shift+I inverts the selection; Mod+Alt+N opens New", async ({ page }) => {
    await openApp(page);
    const ed = shadow(page);
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.press("Shift+i");
    await expect(ed.getByRole("button", { name: /Deselect/ })).toHaveCount(0); // inverting "all" leaves nothing selected
    await page.keyboard.press("ControlOrMeta+Alt+n");
    await expect(ed.getByRole("dialog", { name: "New drawing" })).toBeVisible();
  });

  test("#8 opacity arrows keep focus and step by one each", async ({ page }) => {
    await openApp(page);
    const ed = shadow(page);
    await ed.getByRole("button", { name: "Layers", exact: true }).click();
    const range = ed.getByRole("slider", { name: "Layer opacity" });
    await range.focus();
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowLeft");
    await expect(range).toBeFocused();
    await expect(range).toHaveValue("98");
    await expect(range).toHaveAttribute("aria-valuetext", "98%");
  });
});

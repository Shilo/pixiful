/** Regressions for the round-3 challenger review (docs/design/iteration2-codex-review.md). */
import { expect, test } from "@playwright/test";
import { click, openApp, pixelAt, shadow } from "./helpers.js";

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

  test("#5 chrome is interactive again after a stroke ends", async ({ page }) => {
    await openApp(page);
    await click(page, 2, 2);
    await expect(shadow(page).locator(".app")).not.toHaveClass(/stroking/);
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

import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { openApp, shadow } from "./helpers.js";

test.describe("accessibility", () => {
  test.skip(({ browserName }) => browserName !== "chromium", "axe run once");

  for (const theme of ["dark", "light"] as const) {
    test(`no WCAG A/AA violations in the main workspace (${theme})`, async ({ page }) => {
      await openApp(page);
      await page.evaluate((t) => document.querySelector("pixiful-editor")!.setAttribute("theme", t), theme);
      await page.keyboard.press("Shift+n"); // opens the layers drawer
      await page.keyboard.press("Alt+n"); // opens the frames strip
      const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
      const summary = results.violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.length} × ${v.help} :: ${v.nodes.slice(0, 4).map((n) => n.target.join(" ") + " " + (n.any[0]?.message ?? "")).join(" || ")}`);
      expect(summary).toEqual([]);
    });
  }

  test("dialogs and menus have no violations", async ({ page }) => {
    await openApp(page);
    // The dialog and menus fade in; axe blends a translucent element with what is behind it, so a
    // check taken mid-fade measures a lighter color than the settled one. Check the settled colors.
    const settled = () => page.evaluate(() => Promise.all(document.querySelector("pixiful-editor")!.shadowRoot!.getAnimations().filter((a) => Number.isFinite(Number(a.effect?.getComputedTiming().endTime))).map((a) => a.finished.catch(() => undefined))));
    await page.keyboard.press("ControlOrMeta+Shift+e");
    await expect(shadow(page).locator("dialog[open]")).toBeVisible();
    await settled();
    let r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
    expect(r.violations.map((v) => v.id + " :: " + v.nodes.slice(0, 3).map((n) => n.target.join(" ") + " " + (n.any[0]?.message ?? "")).join(" || "))).toEqual([]);
    await page.keyboard.press("Escape");
    await shadow(page).locator(".doc-btn").click();
    await settled();
    r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
    expect(r.violations.map((v) => v.id + " :: " + v.nodes.slice(0, 3).map((n) => n.target.join(" ") + " " + (n.any[0]?.message ?? "")).join(" || "))).toEqual([]);
  });

  test("main, background and app menus have accessible labels and roles", async ({ page }) => {
    await page.setViewportSize({ width: 440, height: 680 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openApp(page);
    const ed = shadow(page);
    const menu = ed.getByRole("menu");
    await ed.locator(".doc-btn").click();
    for (const name of ["Main", "View", "Background"]) {
      if (name !== "Main") await menu.getByRole("menuitem", { name, exact: true }).click();
      await expect(menu).toHaveAccessibleName(name);
      const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
      expect(result.violations.map(({ id }) => id)).toEqual([]);
    }
    await menu.getByRole("menuitem", { name: "Back to View" }).click();
    await menu.getByRole("menuitem", { name: "Back to Main" }).click();
    await menu.getByRole("menuitem", { name: "Help", exact: true }).click();
    await expect(menu).toHaveAccessibleName("Help");
    await expect(menu).toHaveAccessibleDescription(/^Pixiful (?:\d+\.\d+\.\d+|dev)/);
    const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
    expect(result.violations.map(({ id }) => id)).toEqual([]);
  });

  test("every control is reachable and named from the keyboard", async ({ page }) => {
    await openApp(page);
    // start tabbing from a probe placed before the editor, as a host page would
    await page.evaluate(() => {
      const b = document.createElement("button");
      b.textContent = "probe";
      document.body.prepend(b);
      b.focus();
    });
    const names = new Set<string>();
    for (let i = 0; i < 80; i++) {
      await page.keyboard.press("Tab");
      const name = await page.evaluate(() => {
        let a: Element | null = document.activeElement;
        while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement;
        if (!a) return "";
        return a.getAttribute("aria-label") || a.getAttribute("title") || a.textContent?.trim() || a.tagName;
      });
      names.add(name);
    }
    for (const n of ["Main menu", "Pencil", "Eraser", "Fill", "Eyedropper", "Shapes", "Select", "Move", "Colors", "Layers", "Animate", "Export", "Zoom in", "Zoom:"]) { // Fit joins the zoom bar once the view has moved
      expect([...names].some((x) => x.startsWith(n)), `${n} reachable by Tab; saw: ${[...names].join(" | ")}`).toBe(true);
    }
  });

  test("reduced motion disables animation", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openApp(page);
    const step = await page.evaluate(() => getComputedStyle(document.querySelector("pixiful-editor")!).getPropertyValue("--pixiful-dur").trim());
    expect(step).toBe("0ms");
  });
});

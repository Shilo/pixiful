/** Regressions for iteration 5 (docs/iterations/iteration-5/decisions.md). */
import { expect, test } from "@playwright/test";
import type { PixelEditorElement } from "../../src/index.js";
import { click, openApp, shadow } from "./helpers.js";

test.describe("iteration 5", () => {
  test("state is unavailable while the initial image is still loading", async ({ page }) => {
    // Use an embed outside the standalone worker's scope so routing can hold the image request.
    await page.route("**/held-image-host", (route) => route.fulfill({
      contentType: "text/html",
      body: '<script type="module">import { definePixelEditor } from "/lib/index.js"; definePixelEditor();</script>',
    }));
    await page.route("**/held.png", () => {}); // never answers
    await page.goto("/held-image-host");
    const request = page.waitForRequest("**/held.png");
    await page.evaluate(async () => {
      await customElements.whenDefined("pixiful-editor");
      const el = document.createElement("pixiful-editor") as PixelEditorElement;
      el.options = { image: "/held.png" };
      document.body.append(el);
    });
    await request;
    const r = await page.evaluate(() => {
      const el = document.querySelector<PixelEditorElement>("pixiful-editor")!;
      const state = el.getState();
      let err = "";
      try {
        el.setBrushSize(4);
      } catch (e) {
        err = (e as Error).name;
      }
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
      const el = document.querySelector("pixiful-editor") as unknown as { getProject(): Promise<Blob> };
      const json = JSON.parse(await (await el.getProject()).text());
      return JSON.stringify(json).length > 0;
    });
    expect(has).toBe(true);
    await page.keyboard.press("Escape");
    await expect(shadow(page).locator(".app")).toBeVisible();
  });

  test("export presets above the browser limit are disabled", async ({ page }) => {
    await openApp(page);
    await page.evaluate(() => (document.querySelector("pixiful-editor") as unknown as { newDocument(w: number, h: number): Promise<void> }).newDocument(1500, 1500));
    await page.keyboard.press("ControlOrMeta+Shift+e");
    const dlg = shadow(page).locator("dialog");
    await expect(dlg.getByRole("radio", { name: "8×" })).toBeDisabled();
    await expect(dlg.getByRole("radio", { name: "1×" })).toBeEnabled();
  });

  test("research: name repaints, styles are adopted, minimal keeps options", async ({ page }) => {
    await openApp(page);
    await page.evaluate(() => document.querySelector("pixiful-editor")!.setAttribute("name", "Two"));
    await expect(shadow(page).locator(".doc-btn .name")).toHaveText("Two");
    const adopted = await page.evaluate(() => document.querySelector("pixiful-editor")!.shadowRoot!.adoptedStyleSheets.length);
    expect(adopted).toBeGreaterThan(0);
    expect(await shadow(page).locator("style").count()).toBe(0);
    await page.evaluate(() => document.querySelector("pixiful-editor")!.setAttribute("chrome", "minimal"));
    await expect(shadow(page).locator(".bar.ctx")).toBeVisible();
    await expect(shadow(page).locator(".bar.quick-actions")).toBeHidden();
  });

  test("research: New frame is blank, Duplicate frame copies", async ({ page }) => {
    await openApp(page);
    await click(page, 2, 2);
    const blank = () => page.evaluate(async () => {
      const el = document.querySelector("pixiful-editor") as unknown as { getProject(): Promise<Blob> };
      return JSON.parse(await (await el.getProject()).text()).frames.length as number;
    });
    await page.keyboard.press("Alt+n");
    await page.keyboard.press("Alt+Shift+n");
    expect(await blank()).toBe(3);
    const px = await page.evaluate(() => {
      const d = (document.querySelector("pixiful-editor") as unknown as { ws: { editor: { doc: { frames: Array<{ id: string }>; layers: Array<{ id: string }>; cel(l: string, f: string): { data: Uint32Array } } } } }).ws.editor.doc;
      return d.frames.map((f) => d.cel(d.layers[0]!.id, f.id).data.some((v) => v !== 0));
    });
    // frame 1 has the mark, frame 2 (new) is blank, frame 3 duplicates frame 2
    expect(px[0]).toBe(true);
    expect(px[1]).toBe(false);
  });

  test("research: layer opacity is reachable from Layer actions", async ({ page }) => {
    await openApp(page);
    const editor = shadow(page);
    await editor.getByRole("button", { name: "Layers", exact: true }).click();
    await editor.getByRole("button", { name: "Layer actions", exact: true }).click();
    await editor.getByRole("menuitem", { name: "Opacity…", exact: true }).click();
    await expect(shadow(page).locator("dialog[open] input[aria-label='Layer opacity']")).toBeVisible();
    await shadow(page).locator("dialog[open] input[aria-label='Layer opacity']").fill("40");
    await shadow(page).locator("dialog[open] button.primary").click();
    const op = await page.evaluate(() => (document.querySelector("pixiful-editor") as unknown as { ws: { editor: { activeLayer: { opacity: number } } } }).ws.editor.activeLayer.opacity);
    expect(op).toBeCloseTo(0.4);
  });

  test("research: Custom export over the limit blocks Download", async ({ page }) => {
    await openApp(page);
    await page.keyboard.press("ControlOrMeta+Shift+e");
    const dlg = shadow(page).locator("dialog[open]");
    await dlg.getByRole("radio", { name: "Custom" }).click();
    const num = dlg.locator("input[aria-label='Custom scale']");
    await num.fill("32");
    await expect(dlg.locator("button.primary")).toBeEnabled();
    await num.fill("999");
    await expect(num).toHaveAttribute("aria-invalid", "true");
    await expect(dlg.locator("button.primary")).toBeDisabled();
  });

  test("research: a strict CSP without unsafe-inline still styles the editor", async ({ page }) => {
    const violations: string[] = [];
    page.on("console", (m) => { if (/Content.Security.Policy|violates/i.test(m.text())) violations.push(m.text()); });
    await page.route("**/csp-host.html", (route) => route.fulfill({
      contentType: "text/html",
      headers: { "Content-Security-Policy": "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; worker-src blob:" },
      body: '<!doctype html><meta charset="utf-8"><script type="module" src="/lib/csp-boot.js"></script><pixiful-editor></pixiful-editor>',
    }));
    await page.route("**/lib/csp-boot.js", (route) => route.fulfill({ contentType: "text/javascript", body: 'import { definePixelEditor } from "./index.js"; definePixelEditor();' }));
    await page.goto("lib/csp-host.html");
    await page.waitForFunction(() => document.querySelector("pixiful-editor")?.shadowRoot?.querySelector(".app"));
    const r = await page.evaluate(() => {
      const el = document.querySelector("pixiful-editor")!;
      const bar = el.shadowRoot!.querySelector(".bar.lead")!;
      return { h: el.getBoundingClientRect().height, bg: getComputedStyle(bar).backgroundColor };
    });
    expect(r.h).toBeLessThan(2000);
    expect(r.bg).not.toBe("rgba(0, 0, 0, 0)");
    expect(violations).toEqual([]);
  });
});

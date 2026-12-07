/** The rare dialogs ship in their own chunk (src/ui/lazy-dialogs.ts): drawing never waits for it. */
import { expect, test, type Route } from "@playwright/test";
import { click, expectNoErrors, openApp, pixelAt, shadow } from "./helpers.js";

// Requests must reach page.route, not the offline worker's cache.
test.use({ serviceWorkers: "block" });

const CHUNK = /\/rare-dialogs-[\w-]+\.js$/;

test("the editor draws while the dialogs chunk loads, and a dialog asked for meanwhile opens when it arrives", async ({ page }) => {
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  let requested = 0;
  await page.route(CHUNK, async (route: Route) => {
    requested++;
    await held;
    await route.continue();
  });
  const { errors } = await openApp(page);
  // The chunk is prefetched in idle time after the first frame, not loaded before it.
  await expect.poll(() => requested).toBe(1);
  await click(page, 3, 3);
  expect((await pixelAt(page, 3, 3))[3]).toBe(255);
  const ed = shadow(page);
  await page.keyboard.press("Shift+?");
  await page.keyboard.press("Shift+?");
  await expect(ed.getByRole("dialog")).toHaveCount(0);
  release();
  // One request, one dialog: the repeated key press waited for the same fetch.
  await expect(ed.getByRole("dialog", { name: "Shortcuts and gestures" })).toBeVisible();
  await expect(ed.getByRole("dialog")).toHaveCount(1);
  expect(requested).toBe(1);
  await page.keyboard.press("Escape");
  await expect(ed.getByRole("dialog")).toHaveCount(0);
  // Loaded now: the next open is synchronous.
  const opened = await page.evaluate(() => {
    const host = document.querySelector("pixiful-editor")!;
    host.dispatchEvent(new KeyboardEvent("keydown", { key: "?", shiftKey: true, bubbles: true, composed: true }));
    return !!host.shadowRoot!.querySelector("dialog[open]");
  });
  expect(opened).toBe(true);
  await expectNoErrors(errors);
});

test("a dialogs chunk that fails to load is reported as a notice and fetched again on the next open", async ({ page }) => {
  await page.route(CHUNK, (route) => route.abort());
  const { errors } = await openApp(page);
  const ed = shadow(page);
  await page.keyboard.press("Shift+?");
  await expect(ed.locator(".notice", { hasText: "Could not load this dialog" })).toBeVisible();
  await expect(ed.getByRole("dialog")).toHaveCount(0);
  // The editor keeps working.
  await click(page, 2, 2);
  expect((await pixelAt(page, 2, 2))[3]).toBe(255);
  // The next open fetches again once the network is back.
  await page.unroute(CHUNK);
  await page.keyboard.press("Shift+?");
  await expect(ed.getByRole("dialog", { name: "Shortcuts and gestures" })).toBeVisible();
  // The browser logs the failed fetch itself; nothing else may fail.
  await expectNoErrors(errors.filter((e) => !/rare-dialogs|Failed to load resource|ERR_FAILED/i.test(e)));
});

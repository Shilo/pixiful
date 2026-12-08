/**
 * Enhance prompt's undo in every engine. Chromium and WebKit record the rewrite as the field's own undo step
 * (insertText); Firefox has no insertText inside a shadow root, so the surface keeps that step itself. Either way
 * Ctrl+Z (Cmd+Z on a Mac) brings back the words the person typed, and their next typing ends it. Live on
 * pixiful.app, Firefox kept the rewrite until this was fixed (8 December 2026).
 */
import { expect, test } from "@playwright/test";
import { defaultReply, mockProviders, prompt, setUpKey } from "./ai-helpers.js";
import { openApp, shadow } from "./helpers.js";

test.use({ serviceWorkers: "block", viewport: { width: 1280, height: 800 } });

const ENHANCED = "A shiny red apple with a green leaf, soft highlight";

test("Ctrl+Z takes back the rewrite in every engine; typing after it is the field's own undo again", async ({ page }) => {
  await mockProviders(page, (req) => /\/enhance-pixen-prompt$/.test(req.path)
    ? { json: { enhanced_prompt: ENHANCED, usage: { type: "usd", usd: 0.0003 } } } : defaultReply(req));
  await page.addInitScript(() => localStorage.setItem("pixiful:ai:notice:pixellab", "1"));
  await openApp(page);
  await setUpKey(page, "PixelLab", "pl-test-KEYMARKER-1234");
  const field = prompt(page);
  const mod = process.platform === "darwin" ? "Meta" : "Control";
  await field.fill("a red apple");
  await shadow(page).locator(".ai-enhance").click();
  await expect(field).toHaveValue(ENHANCED);
  await expect(field).toBeFocused();
  await field.press(`${mod}+z`);
  await expect(field).toHaveValue("a red apple");
  // Enhanced again, then edited by hand: the rewrite's step is gone, and undo is the field's own (never the old words at once).
  await shadow(page).locator(".ai-enhance").click();
  await expect(field).toHaveValue(ENHANCED);
  await field.press("End");
  await field.pressSequentially("!");
  await expect(field).toHaveValue(`${ENHANCED}!`);
  await field.press(`${mod}+z`);
  await expect(field).not.toHaveValue("a red apple");
});

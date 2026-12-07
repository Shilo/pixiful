import { expect, test, type Locator, type Page } from "@playwright/test";
import type { PixelEditorElement } from "../../src/element.js";
import { openApp } from "./helpers.js";

const editor = (page: Page) => page.locator("pixiful-editor");
const notice = (page: Page) => editor(page).locator(".notice");
const update = (page: Page) => page.locator("#update-notice.toast");

async function message(page: Page, text: string, error = false) {
  await editor(page).evaluate(async (host: PixelEditorElement, { text, error }) => {
    (await host.getController()).setSaveState({ status: error ? "error" : "saved", message: text });
  }, { text, error });
}

async function showUpdate(page: Page, detail = "") {
  await expect(update(page)).toBeAttached();
  await update(page).evaluate((toast: HTMLElement, detail) => {
    // Keep the real update markup and overlay while isolating this layout fixture from worker polling.
    if (!toast.hasAttribute("data-toast-fixture")) {
      const fixture = toast.cloneNode(true) as HTMLElement;
      fixture.setAttribute("data-toast-fixture", "");
      fixture.querySelector("[data-action=later]")!.addEventListener("click", () => { fixture.hidden = true; });
      toast.replaceWith(fixture);
      toast = fixture;
    }
    toast.querySelector("[data-detail]")!.textContent = detail;
    toast.hidden = false;
  }, detail);
  await expect(update(page)).toBeVisible();
}

const view = (page: Page) => editor(page).getByRole("application").evaluate(async (canvas) => {
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  return [canvas.getAttribute("data-view"), canvas.getBoundingClientRect().toJSON()];
});

const typography = (page: Page, selector: string) => page.locator(selector).evaluate((node) => {
  const style = getComputedStyle(node);
  return [style.fontSize, style.lineHeight, style.fontWeight, style.fontFamily];
});

const clearsDocks = (locator: Locator) => locator.evaluate((surface) => {
  const toast = surface.getBoundingClientRect();
  const groups = document.querySelector("pixiful-editor")!.shadowRoot!.querySelectorAll<HTMLElement>(".app > .float");
  return [...groups].every((group) => {
    if (!group.offsetHeight || getComputedStyle(group).visibility === "hidden") return true;
    const dock = group.getBoundingClientRect();
    return toast.right <= dock.left || toast.left >= dock.right || toast.bottom <= dock.top || toast.top >= dock.bottom;
  });
});

test("toast typography and dock gaps match when tool options are visible or hidden", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openApp(page);
  const toolbar = editor(page).getByRole("toolbar", { name: "Tool options" });
  await expect(toolbar).toBeVisible();
  const before = await view(page);
  await message(page, "Saved");
  await expect(notice(page)).toBeVisible();
  await showUpdate(page);
  await expect.poll(async () => {
    const toast = (await notice(page).boundingBox())!;
    const dock = (await toolbar.boundingBox())!;
    return Math.round(toast.y - dock.y - dock.height);
  }).toBe(8);
  const lowerGap = async () => {
    const toast = (await update(page).boundingBox())!;
    const dock = (await editor(page).locator(".palette").boundingBox())!;
    return Math.round(dock.y - toast.y - toast.height);
  };
  await expect.poll(lowerGap).toBe(8);
  expect((await notice(page).boundingBox())!.height).toBe(36);
  expect((await update(page).boundingBox())!.height).toBe(36);
  await expect(notice(page)).toHaveCSS("border-radius", "8px");
  await expect(update(page)).toHaveCSS("border-radius", "8px");
  const savedText = await typography(page, "pixiful-editor .notice");
  expect(savedText.slice(0, 3)).toEqual(["13px", "18px", "500"]);
  expect(await typography(page, "#update-notice strong")).toEqual(savedText);
  expect(await typography(page, "#update-notice [data-action=update]")).toEqual(savedText);
  expect(await typography(page, "#update-notice [data-action=later]")).toEqual(savedText);
  expect(await view(page)).toEqual(before);

  await editor(page).getByRole("button", { name: "Panels", exact: true }).click();
  await editor(page).getByRole("menuitemcheckbox", { name: "Tool options", exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(toolbar).toBeHidden();
  const hiddenOptions = await view(page);
  await message(page, "Could not save. Try again.", true);
  await expect(notice(page)).toBeVisible();
  await expect.poll(async () => Math.round((await notice(page).boundingBox())!.y)).toBe(8);
  expect(await typography(page, "pixiful-editor .notice")).toEqual(savedText);
  expect(await view(page)).toEqual(hiddenOptions);

  await editor(page).getByRole("button", { name: "Panels", exact: true }).click();
  await editor(page).getByRole("menuitemcheckbox", { name: "Colors", exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(editor(page).locator(".palette")).toBeHidden();
  await expect.poll(async () => {
    const { y, height } = (await update(page).boundingBox())!;
    return Math.round(800 - y - height);
  }).toBe(8);
  const withoutDocks = await view(page);
  const alert = page.locator(".standalone-feedback .toast[role=alert]");
  await alert.evaluate((surface: HTMLElement) => {
    surface.textContent = "Local recovery is unavailable.";
    surface.hidden = false;
  });
  await expect.poll(async () => {
    const upper = (await update(page).boundingBox())!;
    const lower = (await alert.boundingBox())!;
    return [Math.round(lower.y - upper.y - upper.height), Math.round(800 - lower.y - lower.height)];
  }).toEqual([8, 8]);
  expect((await alert.boundingBox())!.height).toBe(36);
  expect(await view(page)).toEqual(withoutDocks);
});

test("prioritizes the update action in a short viewport and restores the other toast when space returns", async ({ page }) => {
  await page.clock.install();
  await page.setViewportSize({ width: 320, height: 200 });
  await openApp(page);
  // Wider text metrics can wrap the update message onto a third line.
  await page.addStyleTag({ content: "#update-notice { letter-spacing: 2px; }" });
  const before = await view(page);
  await showUpdate(page, "Couldn’t back up your drawing. Save your work (Ctrl+S), then update.");
  await expect.poll(() => clearsDocks(update(page))).toBe(true);
  const updateStatus = update(page).getByRole("status");
  await updateStatus.press("End");
  await expect.poll(() => updateStatus.evaluate((status) => status.scrollTop)).toBeGreaterThan(0);
  await message(page, "Could not save. This project is too large for the available storage.", true);
  await expect(notice(page)).toContainText("Could not save.");
  const lanesAreSeparate = () => editor(page).evaluate((host) => {
    const upper = host.shadowRoot!.querySelector<HTMLElement>(".notice")!;
    const lower = document.querySelector("#update-notice")!;
    return getComputedStyle(upper).visibility === "hidden" ||
      lower.getBoundingClientRect().top - upper.getBoundingClientRect().bottom >= 8;
  });
  await expect.poll(lanesAreSeparate).toBe(true);
  expect(await view(page)).toEqual(before);

  await page.setViewportSize({ width: 320, height: 140 });
  // WebKit can report the old canvas for a frame or two after a resize.
  await expect.poll(async () => {
    const [state, rect] = await view(page);
    const [, , , ratio, , rendered] = state!.split(",").map(Number);
    return [rect.height, rendered! / ratio!];
  }).toEqual([140, 140]);
  const tighter = await view(page);
  await expect(notice(page)).toBeHidden();
  await update(page).getByRole("button", { name: "Update now" }).click({ trial: true });
  expect(await view(page)).toEqual(tighter);
  await page.clock.fastForward(7_000);
  await update(page).getByRole("button", { name: "Later" }).click();
  await expect(notice(page)).toBeVisible();
  expect(await view(page)).toEqual(tighter);
  await showUpdate(page, "Couldn’t back up your drawing. Save your work (Ctrl+S), then update.");
  await expect(notice(page)).toBeHidden();

  await page.setViewportSize({ width: 480, height: 540 });
  await expect(notice(page)).toBeVisible();
  const a = (await notice(page).boundingBox())!;
  const b = (await update(page).boundingBox())!;
  expect(b.y - a.y - a.height).toBeGreaterThanOrEqual(8);
  const roomy = await view(page);
  await update(page).getByRole("button", { name: "Later" }).click();
  await expect(update(page)).toBeHidden();
  await expect(notice(page)).toBeVisible();
  expect(await view(page)).toEqual(roomy);
});

test("update clears the docks in a short landscape window", async ({ page }) => {
  await page.setViewportSize({ width: 667, height: 375 });
  await openApp(page);
  await showUpdate(page, "Couldn’t back up your drawing. Save your work (Ctrl+S), then update.");
  await expect.poll(() => clearsDocks(update(page))).toBe(true);
});

test("returns keyboard focus to Main when a focused recovery toast is deferred", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 140 });
  await openApp(page);
  await editor(page).evaluate((host: PixelEditorElement) => {
    const recovery = host.options.recovery!;
    recovery.list = () => [{ id: "older", title: "Earlier draft", attention: true }];
    recovery.acknowledge = () => {};
    host.refreshRecoveryAttention();
  });
  const recovery = editor(page).getByRole("button", { name: "View recovery copies" });
  await recovery.focus();
  await expect(recovery).toBeFocused();
  await showUpdate(page, "Couldn’t back up your drawing. Save your work (Ctrl+S), then update.");
  await expect(recovery).toBeHidden();
  await expect(editor(page).locator(".doc-btn")).toBeFocused();
});

test.describe("coarse pointer toast sizing", () => {
  test.use({ hasTouch: true });

  test("keeps text-only and actionable messages at the same minimum height", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "Chromium coarse-pointer emulation");
    await page.setViewportSize({ width: 750, height: 640 });
    await openApp(page);
    expect(await page.evaluate(() => matchMedia("(pointer: coarse)").matches)).toBe(true);
    await message(page, "Saved");
    await showUpdate(page);
    await expect(notice(page)).toBeVisible();
    expect((await notice(page).boundingBox())!.height).toBe(52);
    expect((await update(page).boundingBox())!.height).toBe(52);
    expect((await update(page).getByRole("button", { name: "Later" }).boundingBox())!.height).toBe(44);

    await page.setViewportSize({ width: 320, height: 200 });
    await expect.poll(() => clearsDocks(update(page))).toBe(true);
    await update(page).getByRole("button", { name: "Later" }).click();
    await message(page, "Could not save. Try again.", true);
    await expect(notice(page)).toBeVisible();
    await expect.poll(() => clearsDocks(notice(page))).toBe(true);
  });
});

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
  await expect(update(page).locator(".toast-body")).toBeAttached();
  await update(page).evaluate((toast: HTMLElement, detail) => {
    // Keep the real update markup and overlay while isolating this layout fixture from worker polling.
    if (!toast.hasAttribute("data-toast-fixture")) {
      const fixture = toast.cloneNode(true) as HTMLElement;
      fixture.setAttribute("data-toast-fixture", "");
      fixture.querySelector(".toast-close")!.addEventListener("click", () => { fixture.hidden = true; });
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

test("toasts stack under the top bars with matching typography and gaps", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openApp(page);
  const toolbar = editor(page).getByRole("toolbar", { name: "Tool options" });
  await expect(toolbar).toBeVisible();
  const before = await view(page);
  await message(page, "Saved");
  await expect(notice(page)).toBeVisible();
  await showUpdate(page);
  // The app’s Update takes the first slot under the top bars; the editor’s notice stacks below it.
  const gaps = async () => {
    const dock = (await toolbar.boundingBox())!;
    const upper = (await update(page).boundingBox())!;
    const lower = (await notice(page).boundingBox())!;
    return [Math.round(upper.y - dock.y - dock.height), Math.round(lower.y - upper.y - upper.height)];
  };
  await expect.poll(gaps).toEqual([8, 8]);
  // A text-only toast is one 36px row; an actionable one adds an 8px gap and its 28px buttons, 14px from the bottom.
  expect((await notice(page).boundingBox())!.height).toBe(36);
  // 8 + 18 + 8 + 28 + 14, plus the hairline (a device pixel each side, half a pixel in WebKit).
  expect([77, 78]).toContain(Math.round((await update(page).boundingBox())!.height));
  // Capsules: half the one-row height, so a wrapped toast stays concentric with its 28px buttons.
  await expect(notice(page)).toHaveCSS("border-radius", "18px");
  await expect(update(page)).toHaveCSS("border-radius", "18px");
  const savedText = await typography(page, "pixiful-editor .notice");
  expect(savedText.slice(0, 3)).toEqual(["13px", "18px", "500"]);
  // Titles and buttons are labels (600); otherwise they match the message.
  const label = [...savedText.slice(0, 2), "600", savedText[3]];
  expect(await typography(page, "#update-notice strong")).toEqual(label);
  expect(await typography(page, "#update-notice [data-action=update]")).toEqual(label);
  await expect(update(page).getByRole("button", { name: "Dismiss update notice" })).toBeVisible();
  expect(await view(page)).toEqual(before);

  await editor(page).getByRole("button", { name: "Panels", exact: true }).click();
  await editor(page).getByRole("menuitemcheckbox", { name: "Tool options", exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(toolbar).toBeHidden();
  const hiddenOptions = await view(page);
  await message(page, "Could not save. Try again.", true);
  await expect(notice(page)).toBeVisible();
  await expect.poll(async () => {
    const upper = (await update(page).boundingBox())!;
    const lower = (await notice(page).boundingBox())!;
    return [Math.round(upper.y), Math.round(lower.y - upper.y - upper.height)];
  }).toEqual([8, 8]);
  expect(await typography(page, "pixiful-editor .notice")).toEqual(savedText);
  expect(await view(page)).toEqual(hiddenOptions);

  // Another app toast joins the app’s lane under Update, and the editor’s notice moves below both.
  const alert = page.locator(".standalone-feedback .toast[role=alert]");
  await alert.evaluate((surface: HTMLElement) => {
    surface.textContent = "Local recovery is unavailable.";
    surface.hidden = false;
  });
  await expect.poll(async () => {
    const upper = (await update(page).boundingBox())!;
    const middle = (await alert.boundingBox())!;
    const lower = (await notice(page).boundingBox())!;
    return [Math.round(middle.y - upper.y - upper.height), Math.round(lower.y - middle.y - middle.height)];
  }).toEqual([8, 8]);
  expect((await alert.boundingBox())!.height).toBe(36);
  expect(await view(page)).toEqual(hiddenOptions);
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
    const lower = host.shadowRoot!.querySelector<HTMLElement>(".notice")!;
    const upper = document.querySelector("#update-notice")!;
    return getComputedStyle(lower).visibility === "hidden" ||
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
  await update(page).getByRole("button", { name: "Dismiss update notice" }).click();
  await expect(notice(page)).toBeVisible();
  expect(await view(page)).toEqual(tighter);
  await showUpdate(page, "Couldn’t back up your drawing. Save your work (Ctrl+S), then update.");
  await expect(notice(page)).toBeHidden();

  await page.setViewportSize({ width: 480, height: 540 });
  await expect(notice(page)).toBeVisible();
  const a = (await update(page).boundingBox())!;
  const b = (await notice(page).boundingBox())!;
  expect(b.y - a.y - a.height).toBeGreaterThanOrEqual(8);
  const roomy = await view(page);
  await update(page).getByRole("button", { name: "Dismiss update notice" }).click();
  await expect(update(page)).toBeHidden();
  await expect(notice(page)).toBeVisible();
  expect(await view(page)).toEqual(roomy);
});

test("puts actions on their own row under the text and Close at the top right at every width", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 700 });
  await openApp(page);
  await page.evaluate(async () => {
    const editor = document.querySelector<PixelEditorElement>("pixiful-editor")!;
    const host = document.createElement("pixiful-editor") as PixelEditorElement;
    host.options = { recovery: {
      list: () => [{ id: "draft", title: "Draft", attention: true }],
      recover: async () => {},
      acknowledge: () => {},
    } };
    editor.replaceWith(host);
    await host.ready;
    host.refreshRecoveryAttention();
  });
  const toast = editor(page).locator(".recovery-notice");
  const rows = () => toast.evaluate((surface) => {
    const [text, action, close, icon] = [".toast-message", ".toast-actions button", ".toast-close", ".toast-close svg"].map((part) => surface.querySelector(part)!.getBoundingClientRect());
    const line = Math.round(text!.top + 9);
    const middle = (box: DOMRect) => Math.round(box.top + box.height / 2);
    const edge = surface.getBoundingClientRect();
    return { height: Math.round(edge.height), text: middle(text!), action: middle(action!), icon: middle(icon!), line,
      textLeft: Math.round(text!.left), actionLeft: Math.round(action!.left), actionBottom: Math.round(edge.bottom - action!.bottom),
      close: [Math.round(close!.width), Math.round(close!.top - edge.top), Math.round(edge.right - close!.right), Math.round(edge.bottom - close!.bottom)] };
  });
  await expect(toast.getByRole("button", { name: "View recovery copies" })).toBeVisible();
  for (const width of [1280, 375]) {
    await page.setViewportSize({ width, height: 600 });
    await expect.poll(async () => [77, 78].includes((await rows()).height)).toBe(true);
    const layout = await rows();
    // The text, then the action below it on the left, as far from the bottom edge as the side inset.
    expect(layout.action).toBeGreaterThan(layout.text);
    expect(layout.actionLeft).toBe(layout.textLeft);
    expect(Math.abs(layout.actionBottom - 14)).toBeLessThanOrEqual(1);
    // Close: a 44px-wide target reaching the top, right and bottom edges, its icon level with the first line.
    expect(layout.close[0]).toBe(44);
    expect(layout.close.slice(1).every((inset) => Math.abs(inset) <= 1)).toBe(true);
    expect(Math.abs(layout.icon - layout.line)).toBeLessThanOrEqual(1);
  }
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

  test("raises toast rows and buttons to touch size", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "Chromium coarse-pointer emulation");
    await page.setViewportSize({ width: 750, height: 640 });
    await openApp(page);
    expect(await page.evaluate(() => matchMedia("(pointer: coarse)").matches)).toBe(true);
    await message(page, "Saved");
    await showUpdate(page);
    await expect(notice(page)).toBeVisible();
    // One 52px row; an actionable toast adds its 44px buttons, and Close stays 44px wide down the whole edge.
    expect((await notice(page).boundingBox())!.height).toBe(52);
    const box = (await update(page).boundingBox())!;
    expect([101, 102]).toContain(Math.round(box.height));
    expect((await update(page).getByRole("button", { name: "Update now" }).boundingBox())!.height).toBe(44);
    const close = (await update(page).getByRole("button", { name: "Dismiss update notice" }).boundingBox())!;
    expect(close.width).toBe(44);
    expect(Math.abs(close.height - box.height)).toBeLessThanOrEqual(2);

    // A phone held upright; a 200px-tall touch window has no slot for two touch rows.
    await page.setViewportSize({ width: 320, height: 480 });
    await expect.poll(() => clearsDocks(update(page))).toBe(true);
    await update(page).getByRole("button", { name: "Dismiss update notice" }).click();
    await message(page, "Could not save. Try again.", true);
    await expect(notice(page)).toBeVisible();
    await expect.poll(() => clearsDocks(notice(page))).toBe(true);
  });
});

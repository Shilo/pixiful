/**
 * Closing with unsaved work: Close (and requestClose) ask Save, Don't save or Keep editing, and
 * onClose runs only once the editor should close. A host session's Save closes after the host
 * acknowledges the save and stays open when it reports a failure.
 */
import { expect, test, type Locator, type Page } from "@playwright/test";

type Calls = { calls: string[] };

async function openHost(page: Page, options: string) {
  await page.route("**/close-prompt/index.html", (route) => route.fulfill({
    contentType: "text/html",
    body: `<!doctype html><meta charset=utf-8>
<style>html,body{margin:0;height:100%} #box{position:fixed;inset:0}</style><div id=box></div>
<script type=module>
import { createPixelEditor } from "/lib/index.js";
window.calls = [];
window.el = await createPixelEditor(document.querySelector("#box"), { width: 16, height: 16, onClose: () => calls.push("close"), ${options} });
window.ready = true;
</script>`,
  }));
  await page.goto("close-prompt/index.html");
  await page.waitForFunction(() => (window as unknown as { ready: boolean }).ready);
  return page.locator("pixiful-editor");
}

const calls = (page: Page) => page.evaluate(() => (window as unknown as Calls).calls);

/** One pencil mark in the middle of the canvas. */
async function draw(editor: Locator) {
  const box = (await editor.locator(".stage canvas").boundingBox())!;
  await editor.page().mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect.poll(() => editor.evaluate((el) => (el as unknown as { dirty: boolean }).dirty)).toBe(true);
}

test.describe("closing with unsaved changes", () => {
  test("a clean editor closes at once", async ({ page }) => {
    const editor = await openHost(page, "");
    await editor.getByRole("button", { name: "Close Pixiful", exact: true }).click();
    expect(await calls(page)).toEqual(["close"]);
    await expect(editor.getByRole("dialog")).toHaveCount(0);
  });

  test("Keep editing stays, Don't save closes without saving", async ({ page }) => {
    const editor = await openHost(page, `saveLabel: "Save to My App", onSave: () => { calls.push("save"); }`);
    await draw(editor);
    const close = editor.getByRole("button", { name: "Close Pixiful", exact: true });
    await close.click();
    const dialog = editor.getByRole("dialog", { name: "Save changes before closing?" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Save to My App" })).toBeFocused();
    await dialog.getByRole("button", { name: "Keep editing" }).click();
    await expect(dialog).toHaveCount(0);
    expect(await calls(page)).toEqual([]);

    // Escape keeps editing too.
    await close.click();
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    expect(await calls(page)).toEqual([]);

    await close.click();
    await dialog.getByRole("button", { name: "Don't save" }).click();
    await expect.poll(() => calls(page)).toEqual(["close"]);
  });

  test("Save saves, then closes; a failed save keeps the editor open", async ({ page }) => {
    const editor = await openHost(page, `onSave: async () => { calls.push("save"); if (window.fail) throw new Error("Server down"); }`);
    await draw(editor);
    await page.evaluate(() => ((window as unknown as { fail: boolean }).fail = true));
    await editor.evaluate((el) => void (el as unknown as { requestClose(): Promise<boolean> }).requestClose());
    const dialog = editor.getByRole("dialog", { name: "Save changes before closing?" });
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    await expect(dialog.getByRole("alert")).toHaveText(/Could not save/);
    expect(await calls(page)).toEqual(["save"]);

    await page.evaluate(() => ((window as unknown as { fail: boolean }).fail = false));
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    await expect.poll(() => calls(page)).toEqual(["save", "save", "close"]);
    expect(await editor.evaluate((el) => (el as unknown as { dirty: boolean }).dirty)).toBe(false);
  });

  test("a hidden Save button is still offered on close; a second close joins the open prompt", async ({ page }) => {
    const editor = await openHost(page, `saveButton: false, onSave: () => new Promise((done) => { calls.push("save"); window.finishSave = done; })`);
    await expect(editor.locator(".save-btn")).toBeHidden();
    await draw(editor);
    const close = editor.getByRole("button", { name: "Close Pixiful", exact: true });
    await close.click();
    const dialog = editor.getByRole("dialog", { name: "Save changes before closing?" });
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    await expect.poll(() => calls(page)).toEqual(["save"]);
    // Mid-save, Don't save cannot close under the save, and focus rests on Keep editing.
    const dontSave = dialog.getByRole("button", { name: "Don't save" });
    await expect(dontSave).toHaveAttribute("aria-disabled", "true");
    await expect(dialog.getByRole("button", { name: "Keep editing" })).toBeFocused();
    await dontSave.click({ force: true });
    expect(await calls(page)).toEqual(["save"]);

    // While that save runs, another close joins the open prompt instead of stacking a second one.
    await editor.evaluate((el) => {
      (window as unknown as { again: Promise<boolean> }).again = (el as unknown as { requestClose(): Promise<boolean> }).requestClose();
    });
    await expect(editor.getByRole("dialog")).toHaveCount(1);
    await page.evaluate(() => (window as unknown as { finishSave(): void }).finishSave());
    expect(await page.evaluate(() => (window as unknown as { again: Promise<boolean> }).again)).toBe(true);
    await expect.poll(() => calls(page)).toEqual(["save", "close"]);
  });

  test("in a host session, Save waits for the host's acknowledgement or its failure", async ({ page }) => {
    const editor = await openHost(page, "");
    await page.evaluate(async () => {
      const el = (window as unknown as { el: { getController(): Promise<{ load(o: object): unknown; subscribe(fn: (e: unknown) => void): unknown }> } }).el;
      const c = await el.getController();
      (window as unknown as { c: unknown }).c = c;
      c.load({ width: 8, height: 8, layers: [{ key: "a" }], frames: [{ key: "f" }] });
      c.subscribe((e: unknown) => {
        if ((e as { type: string }).type === "save-requested") (window as unknown as Calls).calls.push("save-requested");
      });
    });
    // A host session shows Save by default.
    await expect(editor.locator(".save-btn")).toBeVisible();
    await draw(editor);
    await editor.getByRole("button", { name: "Close Pixiful", exact: true }).click();
    const dialog = editor.getByRole("dialog", { name: "Save changes before closing?" });
    const save = dialog.getByRole("button", { name: "Save", exact: true });

    await save.click();
    await expect.poll(() => calls(page)).toEqual(["save-requested"]);
    await page.evaluate(() => (window as unknown as { c: { setSaveState(s: object): void } }).c.setSaveState({ status: "error", message: "The studio is offline." }));
    await expect(dialog.getByRole("alert")).toHaveText("The studio is offline.");
    expect(await calls(page)).toEqual(["save-requested"]);

    await page.evaluate(() => (window as unknown as { c: { setSaveState(s: object): void } }).c.setSaveState({ status: "idle" }));
    await save.click();
    await expect.poll(() => calls(page)).toEqual(["save-requested", "save-requested"]);
    // Still open until the host acknowledges.
    await expect(dialog).toBeVisible();
    await page.evaluate(() => {
      const c = (window as unknown as { c: { capture(): { token: unknown }; acknowledgeSaved(t: unknown): unknown } }).c;
      c.acknowledgeSaved(c.capture().token);
    });
    await expect.poll(() => calls(page)).toEqual(["save-requested", "save-requested", "close"]);
  });
});

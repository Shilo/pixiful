/** Standalone app: "Recover" in the Document menu (iteration 6 follow-up, owner decision). */
import { expect, test } from "@playwright/test";
import { click, openApp, pixelAt } from "./helpers.js";

test("ignores recovery records without a session ID or edit sequence", async ({ page }) => {
  await openApp(page);
  await page.evaluate(async () => {
    const editor = document.querySelector("pixiful-editor") as HTMLElement & { getProject(): Promise<Blob> };
    const project = await (await editor.getProject()).text();
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open("pixel-editor", 2);
      request.onupgradeneeded = () => request.result.createObjectStore("autosave");
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const database = request.result;
        const transaction = database.transaction("autosave", "readwrite");
        const store = transaction.objectStore("autosave");
        const saved = { title: "Obsolete drawing", project, savedAt: Date.now() };
        store.put({ ...saved, seq: 1 }, "current");
        store.put({ ...saved, docId: "obsolete" }, "previous");
        transaction.oncomplete = () => { database.close(); resolve(); };
        transaction.onabort = () => { database.close(); reject(transaction.error); };
      };
    });
  });
  await page.reload();
  const editor = page.locator("pixiful-editor");
  await expect(editor.locator(".doc-btn")).toHaveAccessibleName(/Untitled/);
  await editor.locator(".doc-btn").click();
  await expect(editor.getByRole("menuitem", { name: /^Recover / })).toHaveCount(0);
});

test("the previous drawing can be recovered from the Document menu, and swapped back", async ({ page }) => {
  const { errors } = await openApp(page);
  const ed = page.locator("pixiful-editor");
  const menu = () => ed.locator(".doc-btn").click();
  const recoveryStatus = page.locator('.recovery-warning[role="status"]');
  await expect(recoveryStatus).toHaveText("");
  const canvas = ed.getByRole("application");
  // Use a manual zoom so auto-fit cannot move the target between reading and clicking it.
  await canvas.press("-");
  // Drawing A: one pixel, then a new drawing B with a pixel elsewhere.
  await click(page, 3, 3);
  // Wait until drawing A's recovery record is stored (written 250 ms after an edit).
  // Reads without ever creating the database (an upgrade is aborted) and closes its connection.
  const stored = (key = "current") => page.evaluate((k) => new Promise<boolean>((resolve) => {
    const req = indexedDB.open("pixel-editor");
    req.onupgradeneeded = () => req.transaction?.abort();
    req.onerror = () => resolve(false);
    req.onsuccess = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("autosave")) {
        db.close();
        return resolve(false);
      }
      const get = db.transaction("autosave").objectStore("autosave").get(k);
      get.onsuccess = () => {
        resolve(!!get.result);
        db.close();
      };
      get.onerror = () => {
        resolve(false);
        db.close();
      };
    };
  }), key);
  await expect.poll(stored, { timeout: 10_000 }).toBe(true);
  await page.evaluate(() => (document.querySelector("pixiful-editor") as unknown as { newDocument(w: number, h: number): Promise<void> }).newDocument(32, 32));
  await canvas.press("-");
  await click(page, 10, 10);
  expect((await pixelAt(page, 10, 10))[3], "Drawing B's pixel before recovery").toBe(255);
  // Drawing B's first recovery write moves A into "previous" (IndexedDB can be slow under load).
  await expect.poll(() => stored("previous"), { timeout: 15_000 }).toBe(true);
  await expect.poll(async () => {
    await menu();
    const n = await ed.getByRole("menuitem", { name: /^Recover “/ }).count();
    await page.keyboard.press("Escape");
    return n;
  }, { timeout: 10_000 }).toBe(1);
  // Recover A.
  await menu();
  await ed.getByRole("menuitem", { name: /^Recover “/ }).click();
  await expect(recoveryStatus).toHaveText("Recovered “Untitled”. Choose Recover “Untitled” to switch back.");
  await expect.poll(() => pixelAt(page, 3, 3).then((p) => p[3])).toBe(255);
  expect((await pixelAt(page, 10, 10))[3]).toBe(0);
  // B is now the previous drawing: recover it back.
  await expect.poll(async () => {
    await menu();
    const n = await ed.getByRole("menuitem", { name: /^Recover “/ }).count();
    if (!n) await page.keyboard.press("Escape");
    return n;
  }, { timeout: 10_000 }).toBe(1);
  await ed.getByRole("menuitem", { name: /^Recover “/ }).click();
  await expect.poll(() => pixelAt(page, 10, 10).then((p) => p[3])).toBe(255);
  expect(errors).toEqual([]);
});

test("recovery keeps working after New: an edit made after the new drawing's first (clean) write is stored", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => (document.querySelector("pixiful-editor") as unknown as { newDocument(w: number, h: number): Promise<void> }).newDocument(32, 32));
  await page.waitForTimeout(600); // the clean write after New runs (nothing dirty yet) and must not block later writes
  await click(page, 7, 7);
  const projectHasInk = () => page.evaluate(() => new Promise<boolean>((resolve) => {
    const req = indexedDB.open("pixel-editor");
    req.onupgradeneeded = () => req.transaction?.abort();
    req.onerror = () => resolve(false);
    req.onsuccess = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("autosave")) return (db.close(), resolve(false));
      const get = db.transaction("autosave").objectStore("autosave").get("current");
      get.onsuccess = () => {
        resolve(!!get.result && (get.result as { project: string }).project.includes('"cels":[{'));
        db.close();
      };
      get.onerror = () => (db.close(), resolve(false));
    };
  }));
  await expect.poll(projectHasInk, { timeout: 10_000 }).toBe(true);
});

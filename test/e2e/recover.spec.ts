/** Standalone app: "Recover" in the Document menu (iteration 6 follow-up, owner decision). */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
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
    const n = await ed.getByRole("menuitem", { name: "Recover work…" }).count();
    await page.keyboard.press("Escape");
    return n;
  }, { timeout: 10_000 }).toBe(1);
  const recovery = ed.getByRole("dialog", { name: "Recover work" });
  // Recover A. Opening the chooser never applies it.
  await menu();
  await ed.getByRole("menuitem", { name: "Recover work…" }).click();
  await expect(recovery.getByRole("radio", { name: /Untitled/ })).toBeFocused();
  const preview = recovery.getByRole("img", { name: "Artwork preview" });
  await expect(preview).toBeVisible();
  expect(await preview.evaluate(async (image: HTMLImageElement) => {
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(image, 0, 0);
    return [ctx.getImageData(3, 3, 1, 1).data[3], ctx.getImageData(10, 10, 1, 1).data[3]];
  })).toEqual([255, 0]);
  await expect(recovery.locator("label img")).toHaveCount(0);
  expect((await pixelAt(page, 10, 10))[3]).toBe(255);
  await recovery.getByRole("button", { name: "Recover", exact: true }).click();
  await expect(recoveryStatus).toHaveText("Recovered “Untitled”. Use Recover work to switch back.");
  await expect.poll(() => pixelAt(page, 3, 3).then((p) => p[3])).toBe(255);
  expect((await pixelAt(page, 10, 10))[3]).toBe(0);
  // B is now the previous drawing: recover it back.
  await expect.poll(async () => {
    await menu();
    const n = await ed.getByRole("menuitem", { name: "Recover work…" }).count();
    if (!n) await page.keyboard.press("Escape");
    return n;
  }, { timeout: 10_000 }).toBe(1);
  await ed.getByRole("menuitem", { name: "Recover work…" }).click();
  await recovery.getByRole("button", { name: "Recover", exact: true }).click();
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


async function seedPrevious(page: Page, withCurrent = false, previousProject?: string, currentNeedsFileSave?: boolean) {
  await page.evaluate(async ({ withCurrent, previousProject, currentNeedsFileSave }) => {
    const editor = document.querySelector("pixiful-editor") as HTMLElement & { getProject(): Promise<Blob> };
    const project = await (await editor.getProject()).text();
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open("pixel-editor", 2);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const transaction = db.transaction("autosave", "readwrite");
        const store = transaction.objectStore("autosave");
        store.put({
          docId: "previous", seq: 1, savedAt: Date.now(), title: "Earlier drawing", project: previousProject ?? project,
        }, "previous");
        if (withCurrent) store.put({
          docId: "current", seq: 1, savedAt: Date.now(), title: "Latest drawing", project, needsFileSave: currentNeedsFileSave,
        }, "current");
        transaction.oncomplete = () => { db.close(); resolve(); };
        transaction.onabort = () => { db.close(); reject(transaction.error); };
      };
    });
  }, { withCurrent, previousProject, currentNeedsFileSave });
}

test("focus refreshes previous drawing details off the main thread", async ({ page }) => {
  await page.addInitScript(() => {
    const instrumented = window as Window & { previousReads?: number; previousReplies?: number };
    instrumented.previousReads = 0;
    instrumented.previousReplies = 0;
    const get = IDBObjectStore.prototype.get;
    IDBObjectStore.prototype.get = function (key) {
      if (key === "previous") instrumented.previousReads!++;
      return get.call(this, key);
    };
    const Native = window.Worker;
    window.Worker = class extends Native {
      constructor(url: string | URL, options?: WorkerOptions) {
        super(url, options);
        if (options?.name === "pixiful-recovery") this.addEventListener("message", (event) => {
          if (event.data.ok && event.data.previous) instrumented.previousReplies!++;
        });
      }
    };
  });
  await openApp(page);
  await seedPrevious(page);
  await openApp(page, { keepStorage: true });
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect.poll(() => page.evaluate(() => (window as Window & { previousReplies?: number }).previousReplies ?? 0)).toBeGreaterThan(0);
  expect(await page.evaluate(() => (window as Window & { previousReads?: number }).previousReads)).toBe(1);
  const editor = page.locator("pixiful-editor");
  await editor.locator(".doc-btn").click();
  const recover = editor.getByRole("menuitem", { name: "Recover work…" });
  await expect(recover).toBeVisible();
  await recover.click();
  const dialog = editor.getByRole("dialog", { name: "Recover work" });
  await expect(dialog.getByRole("radio", { name: /Earlier drawing/ })).toBeChecked();
  await expect(dialog.getByRole("img", { name: "Artwork preview" })).toBeVisible();
  expect(await page.evaluate(() => (window as Window & { previousReads?: number }).previousReads ?? 0)).toBeGreaterThan(1);
});

for (const unsaved of [true, false]) {
  test(`startup restores a ${unsaved ? "dirty recovery copy" : "clean update backup"} with the right save protection`, async ({ page }) => {
    await page.addInitScript(() => Reflect.deleteProperty(window, "showSaveFilePicker"));
    await openApp(page);
    await seedPrevious(page, true, undefined, unsaved);
    await openApp(page, { keepStorage: true });
    const editor = page.locator("pixiful-editor");
    const menu = editor.locator(".doc-btn");
    const preventsClose = () => page.evaluate(() => {
      const event = new Event("beforeunload", { cancelable: true });
      return !window.dispatchEvent(event);
    });
    await expect(page).toHaveTitle(`${unsaved ? "• " : ""}Latest drawing · Pixiful`);
    await expect(menu.locator(".dot")).toBeVisible({ visible: unsaved });
    expect(await preventsClose()).toBe(unsaved);
    if (!unsaved) return;

    await menu.click();
    await editor.getByRole("menuitem", { name: "New…" }).click();
    await editor.getByRole("button", { name: "Create" }).click();
    await expect(editor.getByRole("dialog", { name: "Discard unsaved changes?" })).toBeVisible();
    await editor.getByRole("button", { name: "Keep editing" }).click();
    await page.keyboard.press("Escape");
    await menu.click();
    const download = page.waitForEvent("download");
    await editor.getByRole("menuitem", { name: "Save project" }).click();
    const projectFile = await download;
    // Linux WebKit replaces spaces in suggested download filenames.
    expect(projectFile.suggestedFilename()).toMatch(/^Latest[ _]drawing\.pixiful$/);
    expect(await projectFile.failure()).toBeNull();
    await expect(page).toHaveTitle("Latest drawing · Pixiful");
    expect(await preventsClose()).toBe(false);
  });
}

test("opening an unsaved recovery copy in a second tab leaves the first tab's autosave working", async ({ page, context }) => {
  await openApp(page);
  const snapshot = (target: Page) => target.evaluate(() => new Promise<{ seq: number; savedAt: number } | undefined>((resolve, reject) => {
    const request = indexedDB.open("pixel-editor", 2);
    request.onupgradeneeded = () => request.result.createObjectStore("autosave");
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const query = db.transaction("autosave").objectStore("autosave").get("current");
      query.onsuccess = () => { db.close(); resolve(query.result); };
      query.onerror = () => { db.close(); reject(query.error); };
    };
  }));
  await page.locator("pixiful-editor").getByRole("application").press("-");
  await click(page, 6, 6);
  await expect.poll(async () => (await snapshot(page))?.seq).toBe(1);
  const original = await snapshot(page);
  const peer = await context.newPage();
  await openApp(peer, { keepStorage: true });
  await expect(peer).toHaveTitle("• Untitled · Pixiful");
  await peer.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    Reflect.deleteProperty(document, "visibilityState");
  });
  // A spurious change notification would schedule a write after the autosave debounce.
  await peer.waitForTimeout(400);
  expect(await snapshot(peer)).toEqual(original);
  await peer.close();
  await click(page, 9, 9);
  await expect.poll(async () => (await snapshot(page))?.seq).toBe(2);
});

test("a new untouched canvas can recover the drawing it just replaced", async ({ page }) => {
  await openApp(page);
  await seedPrevious(page, true);
  await openApp(page, { keepStorage: true });
  await expect(page).toHaveTitle(/Latest drawing · Pixiful/);
  await page.evaluate(() => document.querySelector<import("../../src/element.js").PixelEditorElement>("pixiful-editor")!.newDocument(32, 32));
  const editor = page.locator("pixiful-editor");
  await editor.locator(".doc-btn").click();
  await editor.getByRole("menuitem", { name: "Recover work…" }).click();
  const recovery = editor.getByRole("dialog", { name: "Recover work" });
  await recovery.getByRole("radio", { name: /Latest drawing/ }).check();
  await recovery.getByRole("button", { name: "Recover", exact: true }).click();
  await expect(page).toHaveTitle("• Latest drawing · Pixiful");
});

test("a changed recovery record never replaces the active drawing", async ({ page }) => {
  await openApp(page);
  await seedPrevious(page);
  await openApp(page, { keepStorage: true });
  const editor = page.locator("pixiful-editor");
  const main = editor.locator(".doc-btn");
  await main.click();
  await editor.getByRole("menuitem", { name: "Recover work…" }).click();
  const recovery = editor.getByRole("dialog", { name: "Recover work" });
  await expect(recovery.getByRole("radio", { name: /Earlier drawing/ })).toBeChecked();

  await seedPrevious(page); // Another session replaced the selected revision.
  await recovery.getByRole("button", { name: "Recover", exact: true }).click();
  await expect(recovery.getByRole("alert")).toContainText("has changed");
  await expect(page).toHaveTitle(/Untitled · Pixiful/);
  await page.keyboard.press("Escape");
  await expect(main).toBeFocused();

  await main.click();
  await editor.getByRole("menuitem", { name: "Recover work…" }).click();
  await recovery.getByRole("button", { name: "Recover", exact: true }).click();
  await expect(page).toHaveTitle(/Earlier drawing · Pixiful/);
});

test("recovery checks the exact previewed project even when its metadata is unchanged", async ({ page }) => {
  await openApp(page);
  await seedPrevious(page);
  await openApp(page, { keepStorage: true });
  const editor = page.locator("pixiful-editor");
  await editor.locator(".doc-btn").click();
  await editor.getByRole("menuitem", { name: "Recover work…" }).click();
  const recovery = editor.getByRole("dialog", { name: "Recover work" });
  await expect(recovery.getByRole("img", { name: "Artwork preview" })).toBeVisible();
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const request = indexedDB.open("pixel-editor", 2);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction("autosave", "readwrite");
      const store = tx.objectStore("autosave");
      const get = store.get("previous");
      get.onsuccess = () => store.put({ ...get.result, project: `${get.result.project} ` }, "previous");
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onabort = () => { db.close(); reject(tx.error); };
    };
  }));
  await recovery.getByRole("button", { name: "Recover", exact: true }).click();
  await expect(recovery.getByRole("alert")).toContainText("has changed");
  await expect(page).toHaveTitle(/Untitled · Pixiful/);
});

test("Recover retries when reading the previous drawing for its preview failed", async ({ page }) => {
  await openApp(page);
  await seedPrevious(page);
  await openApp(page, { keepStorage: true });
  await page.evaluate(() => {
    const get = IDBObjectStore.prototype.get;
    IDBObjectStore.prototype.get = function (key) {
      if (key === "previous") {
        IDBObjectStore.prototype.get = get;
        throw new Error("Temporary failure reading the previous drawing");
      }
      return get.call(this, key);
    };
  });
  const editor = page.locator("pixiful-editor");
  await editor.locator(".doc-btn").click();
  await editor.getByRole("menuitem", { name: "Recover work…" }).click();
  const recovery = editor.getByRole("dialog", { name: "Recover work" });
  await expect(recovery.getByText("Preview unavailable")).toBeVisible();
  await recovery.getByRole("button", { name: "Recover", exact: true }).click();
  await expect(page).toHaveTitle(/Earlier drawing · Pixiful/);
});

test("recovery preserves a peer tab's active snapshot at the same edit sequence", async ({ page }) => {
  await openApp(page);
  await seedPrevious(page, true);
  await openApp(page, { keepStorage: true });
  const editor = page.locator("pixiful-editor");
  await editor.locator(".doc-btn").click();
  await editor.getByRole("menuitem", { name: "Recover work…" }).click();
  const recovery = editor.getByRole("dialog", { name: "Recover work" });
  const peerRecords = (write: boolean) => page.evaluate((write) => new Promise<string[]>((resolve, reject) => {
    const request = indexedDB.open("pixel-editor", 2);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const transaction = db.transaction("autosave", write ? "readwrite" : "readonly");
      const store = transaction.objectStore("autosave");
      const records = store.getAll();
      if (write) {
        const current = store.get("current");
        current.onsuccess = () => store.put({ ...current.result, title: "Peer tab drawing" }, "current");
      }
      transaction.oncomplete = () => { db.close(); resolve(records.result.map((record) => record.title)); };
      transaction.onabort = () => { db.close(); reject(transaction.error); };
    };
  }), write);
  await peerRecords(true);
  await recovery.getByRole("button", { name: "Recover", exact: true }).click();
  await expect(recovery.getByRole("alert")).toContainText("has changed");
  await expect(page).toHaveTitle(/Latest drawing · Pixiful/);
  expect(await peerRecords(false)).toEqual(["Peer tab drawing", "Earlier drawing"]);
  await page.keyboard.press("Escape");
  await click(page, 5, 5);
  const warning = page.locator('.recovery-warning[role="status"]');
  await expect(warning).toContainText("Another tab changed the recovery copy");
  await click(page, 6, 6);
  await expect(warning).toContainText("reload Pixiful to resume local recovery");
  expect(await peerRecords(false)).toEqual(["Peer tab drawing", "Earlier drawing"]);
});

test("a failed recovery write keeps the active drawing and previous record", async ({ page }) => {
  await openApp(page);
  await seedPrevious(page);
  await openApp(page, { keepStorage: true });
  const editor = page.locator("pixiful-editor");
  await editor.locator(".doc-btn").click();
  await editor.getByRole("menuitem", { name: "Recover work…" }).click();
  const recovery = editor.getByRole("dialog", { name: "Recover work" });
  await page.evaluate(() => {
    const write = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value, key) {
      const request = write.call(this, value, key);
      if (this.name === "autosave" && key === "previous") this.transaction.abort();
      return request;
    };
  });
  await recovery.getByRole("button", { name: "Recover", exact: true }).click();
  await expect(recovery.getByRole("alert")).toContainText("aborted");
  await expect(page).toHaveTitle(/Untitled · Pixiful/);
  await expect(recovery.getByRole("radio", { name: /Earlier drawing/ })).toBeFocused();
});

test("an unreadable recovery copy is kept and explained without replacing the drawing", async ({ page }) => {
  await openApp(page);
  await seedPrevious(page, true, "{invalid JSON");
  await openApp(page, { keepStorage: true });
  const editor = page.locator("pixiful-editor");
  await editor.locator(".doc-btn").click();
  await editor.getByRole("menuitem", { name: "Recover work…" }).click();
  const dialog = editor.getByRole("dialog", { name: "Recover work" });
  const recover = dialog.getByRole("button", { name: "Recover", exact: true });
  await recover.click();
  await expect(dialog.getByRole("alert")).toHaveText("Pixiful kept the recovery copy and left your drawing unchanged.");
  await expect(recover).toBeDisabled();
  await expect(recover).toHaveAccessibleDescription("This recovery copy could not be read.");
  await expect(page).toHaveTitle(/Latest drawing · Pixiful/);
});

test("an embedded recovery notice leaves the badge until the exact drafts are seen", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 550 });
  await openApp(page);
  await page.evaluate(async () => {
    const editor = document.querySelector<import("../../src/element.js").PixelEditorElement>("pixiful-editor")!;
    const host = document.createElement("pixiful-editor") as typeof editor;
    const seen = new Set<string>();
    let attention = false;
    const drafts = [{ id: "draft", title: "Draft" }, { id: "stale", title: "Stale", unavailable: "Artwork changed" }];
    host.options = { recovery: {
      list: () => drafts.map((draft) => ({ ...draft, attention: attention && !seen.has(draft.id) })),
      recover: async () => { throw new Error("Choosing a record must not apply it"); },
      acknowledge: (ids) => {
        for (const id of ids) seen.add(id);
        host.dataset.acknowledged = [...seen].join(",");
      },
    } };
    host.addEventListener("test-show-recovery", () => {
      attention = true;
      host.refreshRecoveryAttention();
    });
    host.addEventListener("test-new-draft", () => {
      drafts.push({ id: "new", title: "Another draft" });
      host.refreshRecoveryAttention();
    });
    editor.replaceWith(host);
    await host.ready;
    host.refreshRecoveryAttention();
  });
  const editor = page.locator("pixiful-editor");
  const main = editor.locator(".doc-btn");
  const notice = editor.locator(".recovery-notice");
  const row = editor.getByRole("menuitem", { name: "Recover work…" });
  const geometry = () => editor.evaluate(async (host: import("../../src/element.js").PixelEditorElement) => {
    const controller = await host.getController();
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    const { width, height, zoom } = controller.getState();
    return {
      canvas: host.shadowRoot!.querySelector(".stage canvas")!.getBoundingClientRect().toJSON(),
      start: controller.documentToClient({ x: 0, y: 0 }),
      end: controller.documentToClient({ x: width, y: height }),
      zoom,
    };
  });
  const before = await geometry();
  await editor.dispatchEvent("test-show-recovery");
  await expect(notice.getByRole("button", { name: "View recovery copies" })).toBeVisible();
  expect(await geometry()).toEqual(before);
  await editor.evaluate(async (host: import("../../src/element.js").PixelEditorElement) => (await host.getController()).fit());
  expect(await geometry()).toEqual(before);
  await expect(main).toHaveAccessibleDescription("Recoverable work is available.");
  await notice.getByRole("button", { name: "Dismiss recovery notice" }).click();
  await expect(notice).toBeHidden();
  expect(await geometry()).toEqual(before);
  await expect(main).toBeFocused();
  await main.click();
  await expect(row).toHaveAccessibleDescription("Recoverable work is available.");
  await expect(editor).not.toHaveAttribute("data-acknowledged");
  await row.click();
  const dialog = editor.getByRole("dialog", { name: "Recover work" });
  await expect(dialog).toBeVisible();
  await expect(editor).toHaveAttribute("data-acknowledged", "draft");
  await editor.dispatchEvent("test-new-draft");
  await expect(dialog.getByRole("radio", { name: "Another draft" })).toBeVisible();
  await expect(editor).toHaveAttribute("data-acknowledged", "draft,new");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(main.locator(".recovery-badge")).toBeHidden();
  await main.click();
  await expect(row.locator(".recovery-badge")).toHaveCount(0);
});

test("embedded recovery handles a changing block and keeps discard confirmation keyboard-safe", async ({ page, browserName }) => {
  await page.setViewportSize({ width: 320, height: 420 });
  await openApp(page);
  await page.evaluate(() => {
    const editor = document.querySelector("pixiful-editor") as import("../../src/element.js").PixelEditorElement;
    let record: import("../../src/types.js").RecoveryEntry = { id: "one", title: "Previous draft", details: "2 frames · Joint edits" };
    let reason = "Wait for saving to finish.";
    const host = document.createElement("pixiful-editor") as typeof editor;
    host.options = { recovery: {
      list: () => [record],
      blocked: () => reason || undefined,
      discardBlocked: () => reason || undefined,
      recover: async () => {
        if (record.id === "one") throw new Error("Test recovery failure");
        await new Promise<void>((done) => host.addEventListener("test-recover-finished", () => done(), { once: true }));
      },
      discard: async () => { throw new Error("Unexpected discard"); },
    } };
    host.addEventListener("test-save-finished", () => { reason = ""; });
    host.addEventListener("test-draft-stale", () => { record = { ...record, unavailable: "The character changed." }; });
    host.addEventListener("test-draft-replaced", () => {
      record = { ...record, id: "two", title: "Updated draft", unavailable: undefined };
    });
    editor.replaceWith(host);
  });
  const editor = page.locator("pixiful-editor");
  const back = () => editor.evaluate(async (host: import("../../src/element.js").PixelEditorElement) =>
    (await host.getController()).dismissTransient());
  await editor.locator(".doc-btn").click();
  await editor.getByRole("menuitem", { name: "Recover work…" }).click();
  const dialog = editor.getByRole("dialog", { name: "Recover work" });
  const recover = dialog.getByRole("button", { name: "Recover", exact: true });
  await expect(recover).toBeDisabled();
  await expect(dialog.getByRole("button", { name: "Discard…", exact: true })).toBeDisabled();
  if (browserName === "chromium") {
    for (const theme of ["dark", "light"]) {
      await editor.evaluate((element, theme) => element.setAttribute("theme", theme), theme);
      const { violations } = await new AxeBuilder({ page }).include(["pixiful-editor", ".recovery-dialog"]).withRules("color-contrast").analyze();
      expect(violations.map(({ nodes }) => nodes.map(({ failureSummary }) => failureSummary))).toEqual([]);
    }
  }
  await editor.dispatchEvent("test-save-finished");
  await expect(recover).toBeEnabled();
  await dialog.getByRole("radio").press("Enter");
  await expect(dialog.getByRole("radio")).toBeFocused();
  await expect(dialog.locator('[role="alert"]')).toHaveText("");
  await recover.click();
  await expect(dialog.getByRole("alert")).toHaveText("Test recovery failure");
  await expect(dialog.getByRole("radio")).toBeFocused();
  await dialog.getByRole("button", { name: "Discard…", exact: true }).dblclick();
  const confirmation = editor.getByRole("dialog", { name: "Discard draft?" });
  await expect(confirmation.locator('[role="alert"]')).toHaveText("");
  await expect(confirmation.getByRole("button", { name: "Cancel", exact: true })).toHaveAccessibleDescription(/permanently deleted/);
  expect(await back()).toBe(true);
  await expect(dialog.getByRole("radio")).toBeFocused();
  await expect(dialog.locator('[role="alert"]')).toHaveText("");
  await editor.dispatchEvent("test-draft-stale");
  await expect(dialog.getByRole("radio", { name: /character changed/ })).toBeFocused();
  await expect(recover).toBeDisabled();
  await expect(recover).toHaveAccessibleDescription("The character changed.");
  await editor.dispatchEvent("test-draft-replaced");
  const updated = dialog.getByRole("radio", { name: /Updated draft/ });
  await expect(updated).not.toBeChecked();
  await expect(recover).toBeDisabled();
  await updated.check();
  await expect(recover).toBeEnabled();
  await recover.click();
  await expect(recover).toBeDisabled();
  expect(await back()).toBe(true);
  await expect(dialog).toBeVisible();
  await editor.dispatchEvent("test-recover-finished");
  await expect(dialog).toBeHidden();
  await expect(editor.locator(".doc-btn")).toBeFocused();
});

test("embedded thumbnails follow the exact selected revision and use compact dates", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    const prior = document.querySelector<import("../../src/element.js").PixelEditorElement>("pixiful-editor")!;
    const host = document.createElement("pixiful-editor") as typeof prior;
    const now = new Date();
    now.setHours(14, 2, 0, 0);
    const older = new Date(now);
    older.setDate(older.getDate() - 2);
    let entries = [{ id: "today", title: "", savedAt: +now }, { id: "earlier", title: "", savedAt: +older }];
    host.options = { recovery: {
      list: () => entries,
      locale: () => "en-US",
      recover: async () => { throw new Error("Preview alone must not recover"); },
      preview: async (id) => {
        if (id === "today") await new Promise<void>((done) => host.addEventListener("release-preview", () => done(), { once: true }));
        const canvas = document.createElement("canvas");
        canvas.width = id === "today" ? 8 : 16;
        canvas.height = 8;
        const ctx = canvas.getContext("2d")!;
        ctx.fillStyle = id === "today" ? "red" : "blue";
        ctx.fillRect(0, 0, canvas.width / 2, canvas.height);
        const png = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve));
        return png && { png, width: canvas.width * 3, height: canvas.height * 4 };
      },
    } };
    host.addEventListener("replace-draft", () => { entries = [entries[0]!, { ...entries[1]!, id: "replacement" }]; });
    prior.replaceWith(host);
  });
  const editor = page.locator("pixiful-editor");
  await editor.locator(".doc-btn").click();
  await editor.getByRole("menuitem", { name: "Recover work…" }).click();
  const recovery = editor.getByRole("dialog", { name: "Recover work" });
  const rows = recovery.getByRole("radio");
  await expect(rows.first()).toHaveAccessibleName(/^2:02\s*PM$/);
  await expect(rows.last()).toHaveAccessibleName(/[A-Z][a-z]{2}\s+\d{1,2}.*2:02\s*PM$/);
  await rows.last().check();
  const preview = recovery.getByRole("img", { name: "Artwork preview" });
  await expect.poll(() => preview.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(16);
  const backdrop = async () => preview.evaluate((img: HTMLImageElement) => {
    const style = getComputedStyle(img);
    const box = img.getBoundingClientRect();
    return {
      color: style.backgroundColor,
      tile: style.backgroundSize.split(" ").map((value) => Math.round(parseFloat(value))),
      ratio: Math.round(box.width / box.height * 100),
      surround: getComputedStyle(img.parentElement!).backgroundImage,
      surroundMatchesCanvas: getComputedStyle(img.parentElement!).backgroundColor ===
        getComputedStyle((img.getRootNode() as ShadowRoot).querySelector(".stage")!).backgroundColor,
    };
  });
  await editor.evaluate((node) => node.setAttribute("theme", "dark"));
  expect(await backdrop()).toEqual({ color: "rgb(83, 83, 90)", tile: [33, 50], ratio: 150, surround: "none", surroundMatchesCanvas: true });
  await editor.evaluate((node) => node.setAttribute("theme", "light"));
  expect((await backdrop()).color).toBe("rgb(255, 255, 255)");
  expect((await backdrop()).surroundMatchesCanvas).toBe(true);
  await editor.evaluate((node) => node.shadowRoot!.querySelector<HTMLElement>(".app")!.dataset.canvasBackdrop = "dark");
  expect((await backdrop()).color).toBe("rgb(83, 83, 90)");
  expect(await preview.evaluate((img: HTMLImageElement) => {
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(img, 0, 0);
    return [ctx.getImageData(0, 0, 1, 1).data[3], ctx.getImageData(img.naturalWidth - 1, 0, 1, 1).data[3]];
  })).toEqual([255, 0]);
  await editor.dispatchEvent("release-preview");
  await expect.poll(() => recovery.locator("label img").first().evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(8);
  expect(await preview.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(16);
  await editor.dispatchEvent("replace-draft");
  await expect(preview).toHaveCount(0);
  await expect(recovery.getByRole("button", { name: "Recover", exact: true })).toBeDisabled();
});

// ---------------------------------------------------------------- autosave off the main thread
// The autosave stores from a worker (app/recovery-writer.ts) with the same record and check as
// every older build, so tabs of different builds stay safe with each other during an update.

type StoredRecord = { docId: string; seq: number; title: string; project: string; savedAt: number; needsFileSave?: boolean };

/** The stored record under `key` (raw, as any build reads it). */
const record = (page: Page, key = "current") => page.evaluate((k) => new Promise<StoredRecord | undefined>((resolve, reject) => {
  const request = indexedDB.open("pixel-editor", 2);
  request.onupgradeneeded = () => request.result.createObjectStore("autosave");
  request.onerror = () => reject(request.error);
  request.onsuccess = () => {
    const db = request.result;
    const query = db.transaction("autosave").objectStore("autosave").get(k);
    query.onsuccess = () => { db.close(); resolve(query.result); };
    query.onerror = () => { db.close(); reject(query.error); };
  };
}), key);

/** Writes "current" the way an older build does: a plain put of the full record, nothing else. */
const olderBuildWrites = (page: Page, value: StoredRecord) => page.evaluate((v) => new Promise<void>((resolve, reject) => {
  const request = indexedDB.open("pixel-editor", 2);
  request.onerror = () => reject(request.error);
  request.onsuccess = () => {
    const db = request.result;
    const transaction = db.transaction("autosave", "readwrite");
    transaction.objectStore("autosave").put(v, "current");
    transaction.oncomplete = () => { db.close(); resolve(); };
    transaction.onabort = () => { db.close(); reject(transaction.error); };
  };
}), value);

async function firstAutosave(page: Page): Promise<StoredRecord> {
  await page.locator("pixiful-editor").getByRole("application").press("-");
  await click(page, 3, 3);
  await expect.poll(async () => (await record(page))?.seq, { timeout: 10_000 }).toBe(1);
  return (await record(page))!;
}

test("the autosave stores from a worker and never reads the stored records on the page", async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __workerNames: string[] };
    w.__workerNames = [];
    const Native = window.Worker;
    window.Worker = class extends Native {
      constructor(url: string | URL, opts?: WorkerOptions) {
        super(url, opts);
        w.__workerNames.push(opts?.name ?? "");
      }
    } as typeof Worker;
  });
  const { errors } = await openApp(page);
  await page.evaluate(() => {
    const w = window as unknown as { __pageReads: number };
    w.__pageReads = 0;
    const get = IDBObjectStore.prototype.get;
    IDBObjectStore.prototype.get = function (key) {
      // "previous" too: a write reports what it moved there instead of the page reading it back.
      if (this.name === "autosave" && (key === "current" || key === "previous")) w.__pageReads++;
      return get.call(this, key);
    };
  });
  // Records are read from another page of the same origin, so every read counted here is the app's.
  const probe = await page.context().newPage();
  await probe.goto("/healthz");
  await page.locator("pixiful-editor").getByRole("application").press("-");
  await click(page, 3, 3);
  await expect.poll(async () => (await record(probe))?.seq, { timeout: 10_000 }).toBe(1);
  const first = (await record(probe))!;
  await click(page, 4, 4);
  await expect.poll(async () => (await record(probe))?.seq, { timeout: 10_000 }).toBe(2);
  const stored = (await record(probe))!;
  expect(stored.docId).toBe(first.docId);
  expect(stored.project).toContain('"cels":[{');
  expect(await page.evaluate(() => (window as unknown as { __workerNames: string[] }).__workerNames)).toContain("pixiful-recovery");
  expect(await page.evaluate(() => (window as unknown as { __pageReads: number }).__pageReads)).toBe(0);
  await probe.close();
  expect(errors).toEqual([]);
});

test("an older build's tab that stores another drawing keeps it: it moves to the previous record", async ({ page }) => {
  await openApp(page);
  const ours = await firstAutosave(page);
  // An older build in another tab stores its own drawing over "current".
  await olderBuildWrites(page, { ...ours, docId: "older-build-tab", seq: 4, title: "Older tab drawing", savedAt: Date.now() + 1 });
  await click(page, 5, 5);
  await expect.poll(async () => (await record(page))?.seq, { timeout: 10_000 }).toBe(2);
  expect((await record(page))!.docId).toBe(ours.docId);
  const previous = (await record(page, "previous"))!;
  expect([previous.docId, previous.seq, previous.title]).toEqual(["older-build-tab", 4, "Older tab drawing"]);
  // The write reported the record it moved, so the Document menu offers it without reading it back,
  // and the chooser reads its project for the preview.
  const ed = page.locator("pixiful-editor");
  await ed.locator(".doc-btn").click();
  await ed.getByRole("menuitem", { name: "Recover work…" }).click();
  const recovery = ed.getByRole("dialog", { name: "Recover work" });
  await expect(recovery.getByRole("radio", { name: /Older tab drawing/ })).toBeFocused();
  await expect(recovery.getByRole("img", { name: "Artwork preview" })).toBeVisible();
});

test("an older build's tab that changes only the project of this drawing is detected as a conflict", async ({ page }) => {
  await openApp(page);
  const ours = await firstAutosave(page);
  // Same session, sequence, time, title and flag: only the full project shows the change.
  const theirs = { ...ours, project: `${ours.project} ` };
  await olderBuildWrites(page, theirs);
  await click(page, 6, 6);
  await expect(page.locator('.recovery-warning[role="status"]')).toContainText("Another tab changed the recovery copy");
  expect(await record(page)).toEqual(theirs);
});

test("the autosave still stores on the page when workers cannot start", async ({ page }) => {
  await page.addInitScript(() => {
    window.Worker = class {
      constructor() {
        throw new DOMException("Refused to create a worker (test CSP)", "SecurityError");
      }
    } as unknown as typeof Worker;
  });
  const { errors } = await openApp(page);
  const first = await firstAutosave(page);
  await click(page, 7, 7);
  await expect.poll(async () => (await record(page))?.seq, { timeout: 10_000 }).toBe(2);
  expect((await record(page))!.docId).toBe(first.docId);
  expect(errors).toEqual([]);
});

test("a missing metadata reply cannot hold the next drawing's autosave", async ({ page }) => {
  await page.clock.install();
  await page.addInitScript(() => {
    const Native = window.Worker;
    window.Worker = class extends Native {
      constructor(url: string | URL, options?: WorkerOptions) {
        super(url, options);
        if (options?.name !== "pixiful-recovery") return;
        const post = this.postMessage.bind(this);
        this.postMessage = (message: { readPrevious?: boolean }) => {
          if (!message.readPrevious) post(message);
        };
      }
    };
  });
  await openApp(page);
  const canvas = page.locator("pixiful-editor").getByRole("application");
  await canvas.press("-");
  await click(page, 3, 3);
  await page.clock.fastForward(1_000);
  await expect.poll(async () => (await record(page))?.seq).toBe(1);
  const original = (await record(page))!.docId;
  await page.evaluate(() => (document.querySelector("pixiful-editor") as unknown as {
    newDocument(w: number, h: number): Promise<void>;
  }).newDocument(32, 32));
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await canvas.press("-");
  await click(page, 7, 7);
  await page.clock.fastForward(1_000);
  await expect.poll(async () => {
    const saved = await record(page);
    return !!saved && saved.docId !== original && saved.seq === 1;
  }).toBe(true);
});

test("a recovery worker that never answers is stopped after a deadline and the write runs on the page", async ({ page }) => {
  await page.clock.install();
  await page.addInitScript(() => {
    const Native = window.Worker;
    window.Worker = class extends Native {
      constructor(url: string | URL, opts?: WorkerOptions) {
        super(url, opts);
        // Alive, but the requests never reach it: it never answers.
        if (opts?.name === "pixiful-recovery") this.postMessage = () => {};
      }
    } as typeof Worker;
  });
  await openApp(page);
  await seedPrevious(page);
  await openApp(page, { keepStorage: true });
  const editor = page.locator("pixiful-editor");
  await editor.locator(".doc-btn").click();
  await expect(editor.getByRole("menuitem", { name: "Recover work…" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.locator("pixiful-editor").getByRole("application").press("-");
  await click(page, 3, 3);
  await page.clock.fastForward(1_000); // the autosave debounce: the request goes to the silent worker
  await page.waitForTimeout(500);
  expect(await record(page)).toBeUndefined();
  await page.clock.fastForward(31_000);
  await expect.poll(async () => (await record(page))?.seq, { timeout: 10_000 }).toBe(1);
  // Later edits are not stuck behind it.
  await click(page, 4, 4);
  await page.clock.fastForward(1_000);
  await expect.poll(async () => (await record(page))?.seq, { timeout: 10_000 }).toBe(2);
});

test("leaving the page stores pending edits at once: hidden, pagehide and freeze", async ({ page }) => {
  await openApp(page);
  await page.locator("pixiful-editor").getByRole("application").press("-");
  // Drop the 250 ms autosave debounce: from now on only leaving the page can store an edit.
  await page.evaluate(() => {
    const native = window.setTimeout;
    window.setTimeout = ((fn: TimerHandler, ms?: number, ...args: unknown[]) => ms === 250 ? 0 : native(fn, ms, ...args)) as typeof setTimeout;
  });
  await click(page, 3, 3);
  await page.waitForTimeout(800);
  expect(await record(page)).toBeUndefined();
  const leave = [
    () => page.evaluate(() => {
      Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
      Reflect.deleteProperty(document, "visibilityState");
    }),
    () => page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true }))),
    () => page.evaluate(() => document.dispatchEvent(new Event("freeze"))),
  ];
  for (const [i, event] of leave.entries()) {
    if (i) await click(page, 3 + i, 3);
    await event();
    await expect.poll(async () => (await record(page))?.seq, { timeout: 10_000 }).toBe(i + 1);
    expect((await record(page))!.project).toContain('"cels":[{');
  }
});

import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { PixelDocument, projectToBlob, rgba } from "../../src/core/index.js";
import type { ProjectFile } from "../../src/core/project.js";
import { openApp, pixelAt, recoveryDrafts, shadow } from "./helpers.js";

function comparableProject({ layers, frames, cels, ...project }: ProjectFile) {
  // Opening a project assigns fresh IDs. Compare each cel's position in the layer and frame lists.
  return {
    ...project,
    layers: layers.map(({ id, ...layer }) => layer),
    frames: frames.map(({ id, ...frame }) => frame),
    cels: cels.map(({ layer, frame, ...cel }) => ({
      ...cel,
      layer: layers.findIndex(({ id }) => id === layer),
      frame: frames.findIndex(({ id }) => id === frame),
    })),
  };
}

test("recovery preserves editable Aseprite content, frame metadata and the imported file payload", async ({ page }) => {
  const bytes = [...await readFile(new URL("../fixtures/aseprite/animation-24.aseprite", import.meta.url))];
  await openApp(page);
  const editor = shadow(page);
  await editor.locator(".stage canvas").evaluate((canvas, bytes) => {
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(new File([new Uint8Array(bytes)], "Animation.aseprite"));
    canvas.dispatchEvent(new DragEvent("drop", { dataTransfer, bubbles: true, composed: true, cancelable: true }));
  }, bytes);
  await expect(page).toHaveTitle("Animation · Pixiful");
  await page.evaluate(() => {
    const set = window.setTimeout;
    window.setTimeout = ((handler: TimerHandler, delay?: number, ...args: unknown[]) =>
      delay === 250 ? 0 : set(handler, delay, ...args)) as typeof set;
  });
  await editor.locator(".doc-btn").click();
  await editor.getByRole("menuitem", { name: "Drawing", exact: true }).hover();
  await editor.getByRole("menuitem", { name: "Rename…" }).click();
  await editor.getByRole("textbox", { name: "Name", exact: true }).fill("Animated draft");
  await editor.getByRole("button", { name: "Rename", exact: true }).click();
  await expect(page).toHaveTitle("• Animated draft · Pixiful");
  const snapshot = () => editor.evaluate(async (host: import("../../src/element.js").PixelEditorElement) =>
    JSON.parse(await (await host.getProject()).text()) as ProjectFile);
  const expected = await snapshot();
  expect(expected.frames.length).toBeGreaterThan(1);
  expect(expected.origin?.format).toBe("aseprite");
  expect(expected.origin?.data.length).toBeGreaterThan(0);
  type DepartureWindow = Window & {
    finishDeparture?: () => void;
    finishLockRelease?: () => void;
    finishOldRefresh?: () => void;
    oldDraftCount?: number;
    sawReleasedAuthority?: boolean;
    sawHeldLock?: boolean;
  };
  await page.evaluate(() => {
    const state = window as DepartureWindow;
    const lockRequest = navigator.locks.request.bind(navigator.locks);
    navigator.locks.request = <T,>(name: string, options: LockOptions | LockGrantedCallback<T>, callback?: LockGrantedCallback<T>) =>
      typeof options === "function" ? lockRequest(name, options) : lockRequest(name, options, async (lock) => {
        const result = await callback!(lock);
        if (lock && !state.finishLockRelease) await new Promise<void>((resolve) => { state.finishLockRelease = resolve; });
        return result;
      });
    const query = navigator.locks.query.bind(navigator.locks);
    navigator.locks.query = () => {
      if (state.finishOldRefresh) return query().then((snapshot) => {
        if (state.finishLockRelease) state.sawHeldLock = !!snapshot.held?.some(({ name }) => name?.startsWith("pixiful-recovery:"));
        return snapshot;
      });
      return new Promise((resolve) => { state.finishOldRefresh = () => resolve({ held: [], pending: [] }); });
    };
    const getAll = IDBIndex.prototype.getAll;
    IDBIndex.prototype.getAll = function (...args) {
      const request = getAll.apply(this, args);
      if (this.name === "savedAt" && this.objectStore.name === "heads") {
        request.addEventListener("success", () => {
          state.oldDraftCount ??= request.result.length;
          if (state.finishLockRelease) state.sawReleasedAuthority = request.result.some(
            ({ owner, draft }) => owner === null && draft?.title === "Animated draft",
          );
        }, { once: true });
      }
      return request;
    };
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value, key) {
      const request = put.call(this, value, key);
      if (this.name === "heads" && value.owner === null && value.draft?.title === "Animated draft" && key !== undefined) {
        // Keep the real authority release transaction alive until the menu and chooser have opened.
        let waiting = true;
        state.finishDeparture = () => { waiting = false; };
        const keepAlive = () => { if (waiting) this.get(key).onsuccess = keepAlive; };
        keepAlive();
      }
      return request;
    };
    window.dispatchEvent(new Event("focus"));
  });
  await page.waitForFunction(() => (window as DepartureWindow).oldDraftCount === 0);
  await editor.evaluate((host: import("../../src/element.js").PixelEditorElement) => host.newDocument(24, 24));
  await expect(page).toHaveTitle("Untitled · Pixiful");
  await page.waitForFunction(() => !!(window as DepartureWindow).finishDeparture);
  const recoverMenu = editor.getByRole("menuitem", { name: "Recover work…" });
  try {
    await page.evaluate(() => (window as DepartureWindow).finishOldRefresh!());
    await editor.locator(".doc-btn").click();
    await expect(recoverMenu).toBeVisible();
    await recoverMenu.click();
    await expect(editor.getByRole("radio", { name: /Animated draft/ })).toBeVisible();
    await expect(editor.getByRole("button", { name: "Recover", exact: true })).toHaveAttribute("aria-disabled", "true");
    await expect(editor.getByRole("button", { name: "Discard…" })).toHaveAttribute("aria-disabled", "true");
    await page.evaluate(() => (window as DepartureWindow).finishDeparture!());
    await page.waitForFunction(() => !!(window as DepartureWindow).finishLockRelease);
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await page.waitForFunction(() => {
      const state = window as DepartureWindow;
      return state.sawHeldLock && state.sawReleasedAuthority;
    });
    const available = await editor.evaluate((host) => {
      const workspace = (host as unknown as { ws: { opts: { recovery: import("../../src/types.js").RecoveryProvider } } }).ws;
      return workspace.opts.recovery.list().some((entry) => entry.title === "Animated draft" && !entry.unavailable);
    });
    expect(available).toBe(false);
  } finally {
    await page.evaluate(() => {
      const state = window as DepartureWindow;
      state.finishDeparture?.();
      state.finishLockRelease?.();
    });
  }
  await editor.getByRole("button", { name: "Recover", exact: true }).click();
  await expect(page).toHaveTitle("• Animated draft · Pixiful");
  expect(comparableProject(await snapshot())).toEqual(comparableProject(expected));
  await editor.locator(".doc-btn").click();
  await expect(recoverMenu).toHaveCount(0);
});

test("a copied clean update pointer can explicitly recover while the first tab holds its backup", async ({ page, context }) => {
  await openApp(page);
  const drawing = new PixelDocument({ width: 16, height: 16, background: rgba(22, 91, 161) });
  const project = await (await projectToBlob(drawing)).text();
  const backup = await page.evaluate(async (project) => {
    const record = { docId: "clean-update", writeId: "clean-rev", title: "Clean backup", kind: "backup", seq: 1,
      needsFileSave: false, savedAt: Date.now(), reservedUntil: Date.now() + 120_000 };
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open("pixiful-recovery", 1);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction(["heads", "projects"], "readwrite");
        tx.objectStore("heads").add({ draft: record, owner: null, cleanThrough: -1 }, record.docId);
        tx.objectStore("projects").add(project, record.docId);
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onabort = () => { db.close(); reject(tx.error); };
      };
      request.onerror = () => reject(request.error);
    });
    sessionStorage.setItem("pixiful:recovery-update", JSON.stringify(record));
    return record;
  }, project);
  await page.reload();
  await expect(page).toHaveTitle("Clean backup · Pixiful");
  expect(await pixelAt(page, 4, 4)).toEqual([22, 91, 161, 255]);

  const duplicate = await context.newPage();
  await duplicate.goto("/healthz");
  await duplicate.evaluate((backup) => sessionStorage.setItem("pixiful:recovery-update", JSON.stringify(backup)), backup);
  await openApp(duplicate, { keepStorage: true });
  await expect(duplicate).toHaveTitle("Untitled · Pixiful");
  const editor = shadow(duplicate);
  await editor.locator(".doc-btn").click();
  await editor.getByRole("menuitem", { name: "Recover work…" }).click();
  await editor.getByRole("button", { name: "Open a copy", exact: true }).click();
  await expect(duplicate).toHaveTitle("• Clean backup · Pixiful");
  expect(await pixelAt(duplicate, 4, 4)).toEqual([22, 91, 161, 255]);
  expect(await recoveryDrafts(duplicate)).toHaveLength(2);

  // Simulate the first tab leaving before the cleanup timer and the handoff window expiring.
  await page.close();
  await duplicate.evaluate(async ({ docId }) => {
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open("pixiful-recovery", 1);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction("heads", "readwrite");
        const heads = tx.objectStore("heads");
        const get = heads.get(docId);
        get.onsuccess = () => {
          const head = get.result;
          heads.put({ ...head, draft: { ...head.draft, reservedUntil: Date.now() - 1000 } }, docId);
        };
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onabort = () => { db.close(); reject(tx.error); };
      };
      request.onerror = () => reject(request.error);
    });
    dispatchEvent(new Event("focus"));
  }, backup);
  // The closed tab releases its lock asynchronously. Each return to the app checks again.
  await expect.poll(async () => {
    await duplicate.evaluate(() => dispatchEvent(new Event("focus")));
    return (await recoveryDrafts(duplicate)).map((draft) => draft.docId);
  }).not.toContain(backup.docId);
  expect(await pixelAt(duplicate, 4, 4)).toEqual([22, 91, 161, 255]);
});

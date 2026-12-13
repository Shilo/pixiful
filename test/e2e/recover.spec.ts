/** Independent standalone drafts and the embedded recovery chooser contract. */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { rgba } from "../../src/core/color.js";
import { deserializeProject } from "../../src/core/project.js";
import { checkerTileColor, click, openApp, pixelAt, recoveryDrafts, shadow } from "./helpers.js";
import { encodePng } from "../live/node-codec.js";

async function drop(page: Page, title: string, width: number, red: number) {
  const data = new Uint8ClampedArray(width * 8 * 4);
  data.set([red, 37, 83, 255]);
  const png = encodePng({ width, height: 8, data });
  await page.evaluate(({ title, bytes }) => {
    const transfer = new DataTransfer();
    transfer.items.add(new File([new Uint8Array(bytes)], title + ".png", { type: "image/png" }));
    document.querySelector("pixiful-editor")!.shadowRoot!.querySelector(".stage canvas")!.dispatchEvent(
      new DragEvent("drop", { dataTransfer: transfer, bubbles: true, cancelable: true, composed: true }),
    );
  }, { title, bytes: [...new Uint8Array(await png.arrayBuffer())] });
}

async function chooser(page: Page) {
  const editor = shadow(page);
  await editor.locator(".doc-btn").click();
  await editor.getByRole("menuitem", { name: "Recover work…" }).click();
  return editor.getByRole("dialog", { name: "Recover work" });
}

async function firstDraft(page: Page) {
  await expect.poll(async () => (await recoveryDrafts(page)).length).toBe(1);
  return (await recoveryDrafts(page))[0]!;
}

async function seedLegacy(page: Page, records: unknown[]) {
  await page.evaluate(async (records) => new Promise<void>((resolve, reject) => {
    const request = indexedDB.open("pixel-editor", 2);
    request.onupgradeneeded = () => request.result.createObjectStore("autosave");
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction("autosave", "readwrite");
      records.forEach((record, index) => tx.objectStore("autosave").put(record, index ? "previous" : "current"));
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onabort = () => { db.close(); reject(tx.error); };
    };
  }), records);
}

test("three independently edited tabs remain recoverable with exact pixels", async ({ context, page }) => {
  test.setTimeout(60_000);
  const titles = ["Red", "Coral", "Rose"];
  const pages = [page, await context.newPage(), await context.newPage()];
  for (const p of pages) await openApp(p, { keepStorage: true });
  for (const [i, p] of pages.entries()) {
    await p.bringToFront();
    await drop(p, titles[i]!, 24 + i, 100 + i);
    await expect(p).toHaveTitle(new RegExp("• " + titles[i]));
    await p.evaluate(() => document.dispatchEvent(new Event("freeze")));
    await expect.poll(async () => (await recoveryDrafts(p)).length).toBe(i + 1);
  }
  for (const p of pages) await p.close();
  const returned = await context.newPage();
  await openApp(returned, { keepStorage: true });
  await expect(returned).toHaveTitle("Untitled · Pixiful");
  for (const [index, title] of titles.entries()) {
    const dialog = await chooser(returned);
    await dialog.getByRole("radio", { name: new RegExp(title) }).check();
    await dialog.getByRole("button", { name: "Recover", exact: true }).click();
    await expect(returned).toHaveTitle(new RegExp("• " + title));
    expect(await pixelAt(returned, 0, 0)).toEqual([100 + index, 37, 83, 255]);
  }
});

test("dirty replacement checkpoints the last stroke before debounce and reload restores the exact tab draft", async ({ page }) => {
  await openApp(page);
  await drop(page, "Outgoing", 24, 140);
  const old = await firstDraft(page);
  await holdDebounce(page);
  await click(page, 5, 5);
  const pixel = await pixelAt(page, 5, 5);
  expect(pixel[3]).toBe(255);
  await drop(page, "Incoming", 65, 240);
  await shadow(page).getByRole("button", { name: "Open as new drawing" }).click();
  await expect(page).toHaveTitle(/• Incoming/);
  expect((await recoveryDrafts(page)).find((draft) => draft.docId === old.docId)?.writeId).not.toBe(old.writeId);
  const dialog = await chooser(page);
  await dialog.getByRole("button", { name: "Recover", exact: true }).click();
  await expect(page).toHaveTitle(/• Outgoing/);
  expect(await pixelAt(page, 5, 5)).toEqual(pixel);
  await page.reload();
  await expect(page).toHaveTitle(/• Outgoing/);
  expect(await pixelAt(page, 5, 5)).toEqual(pixel);
});

async function holdDebounce(page: Page) {
  await page.evaluate(() => {
    const native = window.setTimeout;
    window.setTimeout = ((handler: TimerHandler, delay?: number, ...args: unknown[]) =>
      delay === 250 ? 0 : native(handler, delay, ...args)) as typeof native;
  });
}

for (const lockless of [false, true]) {
  test(`peer can open a copy and cannot discard an active ${lockless ? "lockless" : "locked"} draft`, async ({ page, context }) => {
    if (lockless) await page.addInitScript(() => Object.defineProperty(navigator, "locks", { value: undefined }));
    await openApp(page);
    await drop(page, "Live", 24, 138);
    const original = await firstDraft(page);
    expect(Boolean(original.copyOnly)).toBe(lockless);
    const peer = await context.newPage();
    await openApp(peer, { keepStorage: true });
    await expect(peer).toHaveTitle("Untitled · Pixiful");
    const dialog = await chooser(peer);
    await expect(dialog.getByRole("button", { name: "Discard…" })).toHaveAttribute("aria-disabled", "true");
    await dialog.getByRole("button", { name: "Open a copy" }).click();
    await expect(peer).toHaveTitle(/• Live/);
    const project = await shadow(peer).evaluate(async (host: import("../../src/element.js").PixelEditorElement) =>
      (await host.getProject()).text());
    const drawing = await deserializeProject(project);
    expect(drawing.composite(drawing.frames[0]!.id).get(0, 0)).toBe(rgba(138, 37, 83));
    expect((await recoveryDrafts(peer)).map(({ docId }) => docId)).toContain(original.docId);
    expect(await recoveryDrafts(peer)).toHaveLength(2);
    if (lockless) {
      await page.reload();
      await expect(page).toHaveTitle("Untitled · Pixiful");
      await expect(page.getByRole("alert").filter({ hasText: "couldn’t reopen" })).toBeVisible();
    }
  });
}

test("Undo back to clean retires the outdated draft and Redo saves the newer edit", async ({ page }) => {
  await openApp(page);
  await click(page, 7, 7);
  const original = await firstDraft(page);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(page).toHaveTitle("Untitled · Pixiful");
  await expect.poll(async () => (await recoveryDrafts(page)).length).toBe(0);
  await page.keyboard.press("ControlOrMeta+Shift+z");
  const newer = await firstDraft(page);
  expect((await pixelAt(page, 7, 7))[3]).toBe(255);
  expect(newer.docId).toBe(original.docId);
  expect(newer.seq).toBeGreaterThan(original.seq);
});

test("draft refresh reads only metadata and Recover retries a failed preview read", async ({ page }) => {
  await openApp(page);
  await drop(page, "Earlier drawing", 24, 138);
  await firstDraft(page);
  await shadow(page).evaluate((host: import("../../src/element.js").PixelEditorElement) => host.newDocument(32, 32));
  await page.evaluate(() => {
    const state = window as Window & { artworkReads?: number };
    state.artworkReads = 0;
    const get = IDBObjectStore.prototype.get;
    IDBObjectStore.prototype.get = function (key) {
      if (this.name === "projects" && state.artworkReads!++ === 0) throw new Error("Temporary preview read failure");
      return get.call(this, key);
    };
    window.dispatchEvent(new Event("focus"));
  });
  await shadow(page).locator(".doc-btn").click();
  const recover = shadow(page).getByRole("menuitem", { name: "Recover work…" });
  await expect(recover).toBeVisible();
  expect(await page.evaluate(() => (window as Window & { artworkReads?: number }).artworkReads)).toBe(0);
  await recover.click();
  const dialog = shadow(page).getByRole("dialog", { name: "Recover work" });
  await expect(dialog.getByText("Preview unavailable")).toBeVisible();
  await dialog.getByRole("button", { name: "Recover", exact: true }).click();
  await expect(page).toHaveTitle("• Earlier drawing · Pixiful");
});

test("a delayed first worker write cannot resurrect a saved drawing", async ({ page }) => {
  type ProbeWindow = Window & { recoveryGate: { resume?: () => void } };
  await page.addInitScript(() => {
    Object.defineProperty(window, "showSaveFilePicker", { value: undefined });
    const NativeWorker = window.Worker;
    const gate = { resume: undefined as (() => void) | undefined };
    Object.assign(window, { recoveryGate: gate });
    window.Worker = class extends NativeWorker {
      constructor(url: string | URL, opts?: WorkerOptions) {
        super(url, opts);
        if (opts?.name !== "pixiful-recovery") return;
        const send = this.postMessage.bind(this);
        this.postMessage = (message: { record?: unknown }) => {
          if (!message.record || gate.resume) send(message);
          else gate.resume = () => send(message);
        };
      }
    };
  });
  await openApp(page);
  await click(page, 4, 4);
  await page.waitForFunction(() => !!(window as unknown as ProbeWindow).recoveryGate.resume);
  const download = page.waitForEvent("download");
  await shadow(page).getByRole("button", { name: "Save project", exact: true }).click();
  expect(await (await download).failure()).toBeNull();
  await expect(page).toHaveTitle("Untitled · Pixiful");
  expect(await recoveryDrafts(page)).toEqual([]);
  await page.evaluate(() => (window as unknown as ProbeWindow).recoveryGate.resume!());
  await click(page, 6, 6);
  const next = await firstDraft(page);
  await page.reload();
  await expect(page).toHaveTitle("• Untitled · Pixiful");
  expect((await pixelAt(page, 6, 6))[3]).toBe(255);
  expect((await recoveryDrafts(page))[0]?.writeId).toBe(next.writeId);
});

test("two new tabs import distinct legacy bytes with identical metadata once", async ({ page, context }) => {
  await openApp(page);
  const project = () => page.locator("pixiful-editor").evaluate(async (el: import("../../src/element.js").PixelEditorElement) =>
    (await el.getProject()).text());
  const blank = await project();
  await click(page, 3, 3);
  const ink = await project();
  const info = { docId: "legacy-v2", seq: 4, title: "Legacy", savedAt: 100, needsFileSave: true };
  await seedLegacy(page, [{ ...info, project: blank }, { ...info, project: ink }]);
  const peers = await Promise.all([context.newPage(), context.newPage()]);
  await Promise.all(peers.map((target) => openApp(target, { keepStorage: true })));
  const imports = () => recoveryDrafts(page).then((items) => items.filter((draft) => draft.title === "Legacy"));
  await expect.poll(async () => (await imports()).length).toBe(2);
  const dialog = await chooser(peers[0]!);
  await expect(dialog.getByRole("radio", { name: /Legacy/ })).toHaveCount(2);
  await dialog.getByRole("radio", { name: /Legacy/ }).first().check();
  await dialog.getByRole("button", { name: "Discard…" }).click();
  await shadow(peers[0]!).getByRole("dialog", { name: "Discard draft?" })
    .getByRole("button", { name: "Discard draft", exact: true }).press("Enter");
  await expect.poll(async () => (await imports()).length).toBe(1);
  await seedLegacy(page, [{ ...info, project: blank }, { ...info, title: "New legacy revision", project: ink }]);
  await openApp(peers[1]!, { keepStorage: true });
  await expect.poll(async () => (await recoveryDrafts(page)).some((d) => d.title === "New legacy revision")).toBe(true);
  expect(await imports()).toHaveLength(1);
});

test("a corrupt legacy draft cannot replace the canvas and can still be discarded", async ({ page }) => {
  await openApp(page);
  await seedLegacy(page, [{ docId: "corrupt", seq: 2, title: "Corrupt", project: "not JSON", savedAt: 100, needsFileSave: true }]);
  await openApp(page, { keepStorage: true });
  await firstDraft(page);
  await click(page, 4, 4);
  const original = await pixelAt(page, 4, 4);
  const dialog = await chooser(page);
  await dialog.getByRole("button", { name: "Recover", exact: true }).click();
  await expect(dialog).toContainText("This recovery copy could not be read.");
  expect(await pixelAt(page, 4, 4)).toEqual(original);
  await dialog.getByRole("button", { name: "Discard…" }).click();
  await shadow(page).getByRole("dialog", { name: "Discard draft?" })
    .getByRole("button", { name: "Discard draft", exact: true }).press("Enter");
  await expect.poll(async () => (await recoveryDrafts(page)).some((draft) => draft.title === "Corrupt")).toBe(false);
});

for (const refuse of [false, true]) {
  test(`autosave commits on page hide with the recovery worker ${refuse ? "refused" : "available"}`, async ({ page }) => {
    if (refuse) await page.addInitScript(() => {
      const NativeWorker = window.Worker;
      window.Worker = class extends NativeWorker {
        constructor(url: string | URL, opts?: WorkerOptions) {
          if (opts?.name === "pixiful-recovery") throw new DOMException("Worker refused", "SecurityError");
          super(url, opts);
        }
      };
    });
    await openApp(page);
    await holdDebounce(page);
    await click(page, 6, 6);
    expect(await recoveryDrafts(page)).toEqual([]);
    await page.evaluate(() => dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true })));
    expect((await firstDraft(page)).needsFileSave).toBe(true);
  });
}

for (const rejectFollowUp of [false, true]) test(
  rejectFollowUp ? "a failed queued page-hide flush reports the error without retrying forever"
    : "a page hide during an in-flight autosave flushes newer pixels without another debounce",
  async ({ page }) => {
  type FlushProbe = { release?: () => void; requests: IDBTransactionDurability[] };
  type ProbeWindow = Window & { flushProbe: FlushProbe };
  await page.addInitScript((rejectFollowUp) => {
    const probe: FlushProbe = { requests: [] };
    (window as unknown as ProbeWindow).flushProbe = probe;
    const NativeWorker = window.Worker;
    window.Worker = class extends NativeWorker {
      constructor(url: string | URL, options?: WorkerOptions) {
        super(url, options);
        if (options?.name !== "pixiful-recovery") return;
        const send = this.postMessage.bind(this);
        this.postMessage = (message: { id: number; record?: unknown; durability?: IDBTransactionDurability }) => {
          if (message.record && message.durability) probe.requests.push(message.durability);
          if (rejectFollowUp && message.record && probe.requests.length === 2) {
            queueMicrotask(() => this.onmessage?.(new MessageEvent("message", {
              data: { id: message.id, ok: false, conflict: true, message: "Injected conflict" },
            })));
            return;
          }
          send(message);
        };
        this.addEventListener("message", (event) => {
          if (!event.data.draft || probe.release) return;
          event.stopImmediatePropagation();
          probe.release = () => this.onmessage?.(event);
        });
      }
    };
  }, rejectFollowUp);
  await openApp(page);
  await click(page, 3, 3);
  // The first real transaction has committed A, but the app still has an in-flight logical write.
  await page.waitForFunction(() => !!(window as unknown as ProbeWindow).flushProbe.release);
  const first = await firstDraft(page);
  await holdDebounce(page);
  await click(page, 8, 8);
  await page.evaluate(() => dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true })));
  expect(await recoveryDrafts(page)).toEqual([first]);
  await page.evaluate(() => (window as unknown as ProbeWindow).flushProbe.release!());
  if (rejectFollowUp) {
    await expect(page.getByRole("alert").filter({ hasText: "Another tab changed the recovery copy" })).toBeVisible();
    expect(await recoveryDrafts(page)).toEqual([first]);
    expect(await page.evaluate(() => (window as unknown as ProbeWindow).flushProbe.requests)).toEqual(["default", "strict"]);
    return;
  }
  await expect.poll(async () => (await recoveryDrafts(page))[0]?.seq).toBe(first.seq + 1);
  expect(await page.evaluate(() => (window as unknown as ProbeWindow).flushProbe.requests)).toEqual(["default", "strict"]);
  const project = await page.evaluate((docId) => new Promise<string>((resolve, reject) => {
    const open = indexedDB.open("pixiful-recovery");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction("projects");
      const read = tx.objectStore("projects").get(docId);
      tx.oncomplete = () => { db.close(); resolve(read.result); };
      tx.onabort = () => { db.close(); reject(tx.error); };
    };
  }), first.docId);
  const drawing = await deserializeProject(project);
  const pixels = drawing.composite(drawing.frames[0]!.id);
  expect(pixels.get(3, 3)).not.toBe(0);
  expect(pixels.get(8, 8)).not.toBe(0);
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
  const unchangedWrites = () => editor.evaluate((host: import("../../src/element.js").PixelEditorElement) => {
    const observer = new MutationObserver(() => {});
    observer.observe(host.shadowRoot!.querySelector(".doc-btn")!, {
      subtree: true, attributeFilter: ["hidden", "aria-description"],
    });
    host.refreshRecoveryAttention();
    const writes = observer.takeRecords().map(record => record.attributeName);
    observer.disconnect();
    return writes;
  });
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
  expect(await unchangedWrites()).toEqual([]);
  await editor.dispatchEvent("test-show-recovery");
  await expect(notice.getByRole("button", { name: "View recovery copies" })).toBeVisible();
  expect(await geometry()).toEqual(before);
  await editor.evaluate(async (host: import("../../src/element.js").PixelEditorElement) => (await host.getController()).fit());
  expect(await geometry()).toEqual(before);
  await expect(main).toHaveAccessibleDescription("Recoverable work is available.");
  expect(await unchangedWrites()).toEqual([]);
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
  await expect.poll(() => checkerTileColor(preview)).toBe("rgb(73, 73, 79)");
  await editor.evaluate((node) => node.setAttribute("theme", "light"));
  expect((await backdrop()).color).toBe("rgb(255, 255, 255)");
  await expect.poll(() => checkerTileColor(preview)).toBe("rgb(240, 240, 244)");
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

test("the recovery notice announces a revision once across launches and leaves live peers alone", async ({ page, context }) => {
  test.setTimeout(60_000);
  const notice = (p: Page) => shadow(p).locator(".recovery-notice").getByRole("button", { name: "View recovery copies" });
  const badge = (p: Page) => shadow(p).locator(".doc-btn .recovery-badge");
  await openApp(page);
  await drop(page, "Left", 24, 150);
  const left = await firstDraft(page);

  // A drawing still open in another tab is being edited there: no notice, no badge.
  const peer = await context.newPage();
  await openApp(peer, { keepStorage: true });
  await expect(peer).toHaveTitle("Untitled · Pixiful");
  await peer.waitForTimeout(500);
  await expect(notice(peer)).toBeHidden();
  await expect(badge(peer)).toBeHidden();
  await peer.close();

  await page.close({ runBeforeUnload: false });
  const returned = await context.newPage();
  await openApp(returned, { keepStorage: true });
  await expect(notice(returned)).toBeVisible();
  await expect(badge(returned)).toBeVisible();

  // Announced once: later launches keep the badge without repeating the notice.
  for (let launch = 0; launch < 2; launch++) {
    await returned.reload();
    await returned.waitForFunction(() => document.body.classList.contains("ready"));
    await expect(badge(returned)).toBeVisible();
    await expect(notice(returned)).toBeHidden();
  }

  // Viewing it clears the badge for good.
  const dialog = await chooser(returned);
  await expect(dialog.getByRole("radio", { name: /Left/ })).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(badge(returned)).toBeHidden();
  await returned.reload();
  await returned.waitForFunction(() => document.body.classList.contains("ready"));
  await returned.waitForTimeout(500);
  await expect(badge(returned)).toBeHidden();
  await expect(notice(returned)).toBeHidden();
  expect((await recoveryDrafts(returned)).map((draft) => draft.writeId)).toEqual([left.writeId]);
});

test("leftover update backups stay quiet unless they hold the only copy of unsaved work", async ({ page }) => {
  await openApp(page);
  await click(page, 4, 4);
  const source = await firstDraft(page);
  await page.evaluate(async ({ docId, writeId }) => {
    const editor = document.querySelector("pixiful-editor") as import("../../src/element.js").PixelEditorElement;
    const project = await (await editor.getProject()).text();
    const now = Date.now();
    const backup = (id: string, title: string, needsFileSave: boolean, reservedUntil: number, from?: object) =>
      ({ docId: id, writeId: id + "-revision", title, kind: "backup", seq: 1, needsFileSave, savedAt: now - 3000, reservedUntil, source: from });
    const backups = [
      backup("clean", "Clean", false, now - 1000),
      backup("copied", "Copied", true, now - 1000, { docId, writeId }),
      backup("only", "Only copy", true, now - 1000, { docId: "gone", writeId: "gone-revision" }),
      backup("reserved", "Reserved", false, now + 60_000),
    ];
    await new Promise<void>((resolve, reject) => {
      const open = indexedDB.open("pixiful-recovery", 1);
      open.onsuccess = () => {
        const db = open.result;
        const tx = db.transaction(["heads", "projects"], "readwrite");
        for (const draft of backups) {
          tx.objectStore("heads").add({ draft, owner: null, cleanThrough: -1 }, draft.docId);
          tx.objectStore("projects").add(project, draft.docId);
        }
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onabort = () => { db.close(); reject(tx.error); };
      };
      open.onerror = () => reject(open.error);
    });
  }, source);
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  // The backup its ordinary draft duplicates goes. The rest stay for an explicit choice.
  await expect.poll(async () => (await recoveryDrafts(page)).map((draft) => draft.docId).sort())
    .toEqual(["clean", "only", "reserved", source.docId].sort());
  const notice = shadow(page).locator(".recovery-notice");
  await expect(notice.getByRole("button", { name: "View recovery copies" })).toBeVisible();
  const dialog = await chooser(page);
  await expect(dialog.getByRole("radio")).toHaveCount(3);
  await dialog.getByRole("radio", { name: /Clean/ }).check();
  await expect(dialog.getByRole("button", { name: "Discard…" })).not.toHaveAttribute("aria-disabled", "true");
  await dialog.getByRole("radio", { name: /Reserved/ }).check();
  await expect(dialog.getByRole("button", { name: "Discard…" })).toHaveAttribute("aria-disabled", "true");
  await expect(dialog.getByText("This update backup is kept while its tab reloads. Try again in two minutes.")).toBeVisible();
});

test("a recovery notice for only clean leftovers never appears", async ({ page }) => {
  await openApp(page);
  await page.evaluate(async () => {
    const editor = document.querySelector("pixiful-editor") as import("../../src/element.js").PixelEditorElement;
    const project = await (await editor.getProject()).text();
    const draft = { docId: "clean", writeId: "clean-revision", title: "Clean", kind: "backup", seq: 1, needsFileSave: false,
      savedAt: Date.now() - 3000, reservedUntil: Date.now() - 1000 };
    await new Promise<void>((resolve, reject) => {
      const open = indexedDB.open("pixiful-recovery", 1);
      open.onsuccess = () => {
        const db = open.result;
        const tx = db.transaction(["heads", "projects"], "readwrite");
        tx.objectStore("heads").add({ draft, owner: null, cleanThrough: -1 }, draft.docId);
        tx.objectStore("projects").add(project, draft.docId);
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onabort = () => { db.close(); reject(tx.error); };
      };
      open.onerror = () => reject(open.error);
    });
  });
  for (let launch = 0; launch < 2; launch++) {
    await page.reload();
    await page.waitForFunction(() => document.body.classList.contains("ready"));
    await page.waitForTimeout(400);
    await expect(shadow(page).locator(".recovery-notice")).toBeHidden();
    await expect(shadow(page).locator(".doc-btn .recovery-badge")).toBeHidden();
  }
  expect((await recoveryDrafts(page)).map((draft) => draft.docId)).toEqual(["clean"]);
});

test("a recovery notice waits for a hidden tab to be seen, then is announced once", async ({ page, context }) => {
  await openApp(page);
  await drop(page, "Waiting", 24, 160);
  await firstDraft(page);
  await page.close({ runBeforeUnload: false });
  const returned = await context.newPage();
  await returned.addInitScript(() => {
    const state = window as unknown as { testHidden: boolean };
    state.testHidden = true;
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state.testHidden ? "hidden" : "visible" });
  });
  await openApp(returned, { keepStorage: true });
  const notice = shadow(returned).locator(".recovery-notice").getByRole("button", { name: "View recovery copies" });
  await returned.waitForTimeout(500);
  await expect(notice).toBeHidden();
  await expect(shadow(returned).locator(".doc-btn .recovery-badge")).toBeVisible();
  await returned.evaluate(() => {
    (window as unknown as { testHidden: boolean }).testHidden = false;
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(notice).toBeVisible();
  await returned.evaluate(() => { (window as unknown as { testHidden: boolean }).testHidden = false; });
  await returned.reload();
  await returned.waitForFunction(() => document.body.classList.contains("ready"));
  await returned.evaluate(() => {
    (window as unknown as { testHidden: boolean }).testHidden = false;
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await returned.waitForTimeout(500);
  await expect(shadow(returned).locator(".doc-btn .recovery-badge")).toBeVisible();
  await expect(notice).toBeHidden();
});

import { expect, test } from "@playwright/test";
import { click, openApp, pixelAt, recoveryDrafts, shadow } from "./helpers.js";
import { PixelDocument, projectToBlob } from "../../src/core/index.js";
import { decodeAseprite } from "../../src/io/aseprite/decode.js";

test("pending Save keeps an Undo-to-clean drawing mounted until the saved revision is acknowledged", async ({ page }) => {
  type SaveGate = { finish?: () => void; written?: string };
  await page.addInitScript(() => {
    const gate: SaveGate = {};
    Object.assign(window, { saveGate: gate, showSaveFilePicker: async () => ({
      name: "first.pixiful",
      createWritable: async () => ({
        write: async (project: Blob) => { gate.written = await project.text(); },
        close: () => new Promise<void>((resolve) => { gate.finish = resolve; }),
      }),
    }) });
  });
  await openApp(page);
  await click(page, 4, 4);
  await shadow(page).getByRole("button", { name: "Save project" }).click();
  const gate = () => page.evaluate(() => {
    const saved = (window as unknown as { saveGate: SaveGate }).saveGate;
    return { pending: !!saved.finish, written: saved.written };
  });
  await expect.poll(async () => (await gate()).pending).toBe(true);
  await shadow(page).getByRole("application").focus();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(page).toHaveTitle("Untitled · Pixiful");
  expect(await pixelAt(page, 4, 4)).toEqual([0, 0, 0, 0]);

  const editor = shadow(page);
  await editor.locator(".doc-btn").click();
  await editor.getByRole("menuitem", { name: "New…" }).click();
  const dialog = editor.getByRole("dialog");
  await dialog.getByRole("button", { name: "Create" }).click();
  await expect(dialog).toContainText("Wait for the current operation to finish.");
  await page.evaluate(() => (window as unknown as { saveGate: SaveGate }).saveGate.finish!());
  await expect(page).toHaveTitle("• Untitled · Pixiful");
  expect(JSON.parse((await gate()).written!).cels).toHaveLength(1);

  await dialog.getByRole("button", { name: "Create" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveTitle("Untitled · Pixiful");
  await expect.poll(async () => (await recoveryDrafts(page)).length).toBe(1);
  await editor.locator(".doc-btn").click();
  await editor.getByRole("menuitem", { name: "Recover work…" }).click();
  await editor.getByRole("button", { name: "Recover", exact: true }).click();
  await expect(page).toHaveTitle("• Untitled · Pixiful");
  expect(await pixelAt(page, 4, 4)).toEqual([0, 0, 0, 0]);
});

test("Save encodes only the chosen file from the revision at the picker gesture", async ({ page, browserName }) => {
  type SaveGate = {
    pick?: () => void;
    activated?: boolean;
    png: number;
    projects: number;
    written?: { bytes: number[]; png: number; projects: number };
  };
  await page.addInitScript(() => {
    const gate: SaveGate = { png: 0, projects: 0 };
    window.Blob = new Proxy(window.Blob, {
      construct(target, args) {
        const blob: Blob = Reflect.construct(target, args);
        if (blob.type === "image/png") gate.png++;
        if (blob.type === "application/json") gate.projects++;
        return blob;
      },
    });
    Object.assign(window, { saveGate: gate, showSaveFilePicker: async () => {
      gate.activated = navigator.userActivation?.isActive;
      await new Promise<void>((resolve) => { gate.pick = resolve; });
      return {
        // The drawing was created in Pixiful, but the picker chose Aseprite.
        name: "chosen.ase",
        createWritable: async () => ({
          write: async (blob: Blob) => {
            const { png, projects } = gate;
            gate.written = { bytes: [...new Uint8Array(await blob.arrayBuffer())], png, projects };
          },
          close: async () => {},
        }),
      };
    } });
  });
  await openApp(page);
  const editor = shadow(page);
  const draftSeq = async () => (await recoveryDrafts(page))[0]?.seq ?? 0;
  await click(page, 4, 4);
  await expect.poll(draftSeq).toBeGreaterThan(0);
  const originalSeq = await draftSeq();
  await page.evaluate(() => { (window as unknown as { saveGate: SaveGate }).saveGate.projects = 0; });
  await editor.getByRole("button", { name: "Save project" }).click();
  if (browserName === "chromium") {
    expect(await page.evaluate(() => (window as unknown as { saveGate: SaveGate }).saveGate.activated)).toBe(true);
  }

  await click(page, 7, 7);
  await expect.poll(draftSeq).toBeGreaterThan(originalSeq);
  await page.evaluate(() => (window as unknown as { saveGate: SaveGate }).saveGate.pick!());
  await expect(editor.locator(".save-btn")).toHaveAttribute("aria-busy", "false");

  const written = await page.evaluate(() => (window as unknown as { saveGate: SaveGate }).saveGate.written);
  expect(written).toBeDefined();
  expect(written!.png).toBe(0);
  expect(written!.projects).toBe(1); // Only the recovery write of the edit made with the picker open.
  const saved = await decodeAseprite(new Uint8Array(written!.bytes));
  const frame = saved.frames[0]!.id;
  expect(saved.compositePixel(frame, 4, 4) >>> 24).toBe(255);
  expect(saved.compositePixel(frame, 7, 7)).toBe(0);
  expect(await draftSeq()).toBeGreaterThan(originalSeq);
  await expect(page).toHaveTitle("• Untitled · Pixiful");
  await editor.getByRole("application").focus();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(page).toHaveTitle("Untitled · Pixiful");
});

test("leaving for a clean new drawing clears the outgoing tab pointer", async ({ page }) => {
  await openApp(page);
  await click(page, 4, 4);
  await expect.poll(async () => (await recoveryDrafts(page)).length).toBe(1);
  const editor = shadow(page);
  await editor.locator(".doc-btn").click();
  await editor.getByRole("menuitem", { name: "New…" }).click();
  await editor.getByRole("button", { name: "Create" }).click();
  await expect(page).toHaveTitle("Untitled · Pixiful");
  await page.reload();
  await expect(page).toHaveTitle("Untitled · Pixiful");
  expect(await pixelAt(page, 4, 4)).toEqual([0, 0, 0, 0]);
  expect(await recoveryDrafts(page)).toHaveLength(1);
});

test("a native launch queued during New survives the checkpoint dialog closing", async ({ page }) => {
  type LaunchGate = {
    launch?: (project: string) => void;
    release?: () => void;
    checkpoint: boolean;
  };
  await page.addInitScript(() => {
    const gate: LaunchGate = { checkpoint: false };
    Object.assign(window, { launchGate: gate });
    Object.defineProperty(window, "launchQueue", { value: { setConsumer: (consume: (launch: unknown) => void) => {
      gate.launch = (project) => consume({ files: [{ name: "Arrived.pixiful", getFile: () => new File([project], "Arrived.pixiful") }] });
    } } });
  });
  await openApp(page);
  const blank = await shadow(page).evaluate(async (editor: import("../../src/element.js").PixelEditorElement) =>
    (await editor.getProject()).text());
  await click(page, 4, 4);
  await expect.poll(async () => (await recoveryDrafts(page)).length).toBe(1);
  await page.evaluate(() => {
    const gate = (window as unknown as { launchGate: LaunchGate }).launchGate;
    const editor = document.querySelector("pixiful-editor") as import("../../src/element.js").PixelEditorElement;
    const project = editor.getProject.bind(editor);
    const native = window.setTimeout;
    window.setTimeout = ((fn: TimerHandler, delay?: number, ...args: unknown[]) =>
      delay === 250 ? 0 : native(fn, delay, ...args)) as typeof native;
    editor.getProject = async () => {
      gate.checkpoint = true;
      await new Promise<void>((resolve) => { gate.release = resolve; });
      return project();
    };
  });
  await click(page, 5, 5);
  const editor = shadow(page);
  await editor.locator(".doc-btn").click();
  await editor.getByRole("menuitem", { name: "New…" }).click();
  await editor.getByRole("button", { name: "Create" }).click();
  await page.waitForFunction(() => (window as unknown as { launchGate: LaunchGate }).launchGate.checkpoint);
  await page.evaluate((project) => {
    const gate = (window as unknown as { launchGate: LaunchGate }).launchGate;
    gate.launch!(project);
    gate.release!();
  }, blank);
  await expect(page).toHaveTitle("Arrived · Pixiful");
  expect(await recoveryDrafts(page)).toHaveLength(1);
});

test("an expired update pointer leaves its exact backup in the chooser", async ({ page }) => {
  await openApp(page);
  await click(page, 4, 4);
  await expect.poll(async () => (await recoveryDrafts(page)).length).toBe(1);
  await page.evaluate(async () => {
    const editor = document.querySelector("pixiful-editor") as import("../../src/element.js").PixelEditorElement;
    const project = await (await editor.getProject()).text();
    const backup = { docId: "expired-update", writeId: "expired-revision", title: "Older update", kind: "backup", seq: 1,
      needsFileSave: false, savedAt: Date.now() - 2000, reservedUntil: Date.now() - 1000 };
    await new Promise<void>((resolve, reject) => {
      const open = indexedDB.open("pixiful-recovery", 1);
      open.onsuccess = () => {
        const db = open.result;
        const tx = db.transaction(["heads", "projects"], "readwrite");
        tx.objectStore("heads").add({ draft: backup, owner: null, cleanThrough: -1 }, backup.docId);
        tx.objectStore("projects").add(project, backup.docId);
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onabort = () => { db.close(); reject(tx.error); };
      };
      open.onerror = () => reject(open.error);
    });
    sessionStorage.setItem("pixiful:recovery-update", JSON.stringify(backup));
  });
  await page.reload();
  await expect(page).toHaveTitle("Untitled · Pixiful");
  expect(await pixelAt(page, 4, 4)).toEqual([0, 0, 0, 0]);
  expect((await recoveryDrafts(page)).map((d) => d.docId)).toContain("expired-update");
});

test("a rejected checkpoint in guarded Open explains the failure and keeps the drawing", async ({ page }) => {
  await page.addInitScript(() => {
    const NativeWorker = window.Worker;
    window.Worker = class extends NativeWorker {
      constructor(url: string | URL, options?: WorkerOptions) {
        if (options?.name === "pixiful-recovery") throw new DOMException("Worker refused", "SecurityError");
        super(url, options);
      }
    };
  });
  await openApp(page);
  const project = await shadow(page).evaluate(async (editor: import("../../src/element.js").PixelEditorElement) =>
    (await editor.getProject()).text());
  await page.evaluate(() => {
    const set = window.setTimeout;
    window.setTimeout = ((fn: TimerHandler, delay?: number, ...args: unknown[]) =>
      delay === 250 ? 0 : set(fn, delay, ...args)) as typeof set;
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value, key) {
      if (this.name === "projects") throw new DOMException("Quota exceeded", "QuotaExceededError");
      return put.call(this, value, key);
    };
  });
  await click(page, 4, 4);
  const ink = await pixelAt(page, 4, 4);
  await shadow(page).locator(".stage canvas").evaluate((canvas, project) => {
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(new File([project], "Incoming.pixiful"));
    canvas.dispatchEvent(new DragEvent("drop", { dataTransfer, bubbles: true, composed: true, cancelable: true }));
  }, project);
  await shadow(page).getByRole("dialog", { name: "Open another drawing?" })
    .getByRole("button", { name: "Open file" }).click();
  await expect(shadow(page).locator(".notice").filter({ hasText: /Couldn’t keep a draft of this drawing/ })).toBeVisible();
  await expect(page).toHaveTitle("• Untitled · Pixiful");
  expect(await pixelAt(page, 4, 4)).toEqual(ink);
});

test("the latest standalone programmatic open survives busy checkpoint ordering", async ({ page }) => {
  type OpenGate = { entered: boolean; release?: () => void; first?: Promise<void>; second?: Promise<void> };
  const firstProject = await (await projectToBlob(new PixelDocument({ width: 29, height: 32 }))).text();
  const secondProject = await (await projectToBlob(new PixelDocument({ width: 31, height: 32 }))).text();
  await openApp(page);
  await click(page, 4, 4);
  await expect.poll(async () => (await recoveryDrafts(page)).length).toBe(1);
  await page.evaluate(() => {
    const editor = document.querySelector("pixiful-editor") as import("../../src/element.js").PixelEditorElement;
    const gate = { entered: false } as OpenGate;
    Object.assign(window, { openGate: gate });
    const native = window.setTimeout;
    window.setTimeout = ((fn: TimerHandler, delay?: number, ...args: unknown[]) =>
      delay === 250 ? 0 : native(fn, delay, ...args)) as typeof native;
    const capture = editor.getProject.bind(editor);
    editor.getProject = async () => {
      if (!gate.entered) {
        gate.entered = true;
        await new Promise<void>((resolve) => { gate.release = resolve; });
      }
      return capture();
    };
  });
  await click(page, 5, 5);
  await page.evaluate((project) => {
    const editor = document.querySelector("pixiful-editor") as import("../../src/element.js").PixelEditorElement;
    const gate = (window as unknown as { openGate: OpenGate }).openGate;
    gate.first = editor.loadProject(project).catch(() => {});
  }, firstProject);
  await page.waitForFunction(() => (window as unknown as { openGate: OpenGate }).openGate.entered);
  await page.evaluate(async (project) => {
    const editor = document.querySelector("pixiful-editor") as import("../../src/element.js").PixelEditorElement;
    const gate = (window as unknown as { openGate: OpenGate }).openGate;
    gate.second = editor.loadProject(project);
    await new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));
    gate.release!();
    await Promise.all([gate.first, gate.second]);
  }, secondProject);
  await expect(shadow(page).getByRole("application")).toHaveAttribute("aria-label", /31 by 32 pixels/);
  expect((await recoveryDrafts(page)).length).toBe(1);
});

test("an old-update reload announces the imported draft instead of silently replacing a peer drawing", async ({ page }) => {
  await openApp(page);
  await click(page, 4, 4);
  const project = await shadow(page).evaluate(async (editor: import("../../src/element.js").PixelEditorElement) =>
    (await editor.getProject()).text());
  await page.evaluate(async (project) => {
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open("pixel-editor", 2);
      request.onupgradeneeded = () => request.result.createObjectStore("autosave");
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction("autosave", "readwrite");
        tx.objectStore("autosave").put({ docId: "legacy-update", title: "Before update", project, seq: 1,
          savedAt: Date.now(), needsFileSave: true }, "current");
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onabort = () => { db.close(); reject(tx.error); };
      };
      request.onerror = () => reject(request.error);
    });
    sessionStorage.setItem("pixiful:update-reload", String(Date.now()));
  }, project);
  const returned = await page.context().newPage();
  await returned.goto("/healthz");
  await returned.evaluate(() => sessionStorage.setItem("pixiful:update-reload", String(Date.now())));
  await openApp(returned, { keepStorage: true });
  await expect(returned).toHaveTitle("Untitled · Pixiful");
  await expect(returned.getByRole("alert").filter({ hasText: "couldn’t reopen this tab’s drawing" })).toBeVisible();
  const editor = shadow(returned);
  await editor.locator(".doc-btn").click();
  await editor.getByRole("menuitem", { name: "Recover work…" }).click();
  await editor.getByRole("radio", { name: /Before update/ }).check();
  await editor.getByRole("button", { name: "Recover", exact: true }).click();
  await expect(returned).toHaveTitle("• Before update · Pixiful");
  expect((await pixelAt(returned, 4, 4))[3]).toBe(255);
});

interface LaunchFixture {
  request(name: string, hold?: boolean, broken?: boolean): void;
  release(name: string): void;
  done(name: string): Promise<void>;
  mounted: string[];
  writes: string[];
}

async function mockLaunches(page: import("@playwright/test").Page) {
  const project = await (await projectToBlob(new PixelDocument({ width: 24, height: 24 }))).text();
  await page.addInitScript((project) => {
    const state = { mounted: [], writes: [] } as unknown as LaunchFixture;
    const reads = new Map<string, () => void>();
    const completions = new Map<string, Promise<void> | void>();
    Object.assign(window, { lifecycleLaunches: state });
    Object.defineProperty(window, "launchQueue", { value: { setConsumer(consume: (params: unknown) => Promise<void> | void) {
      state.request = (name, hold, broken) => {
        const file = new File([broken ? "not a project" : project], name + ".pixiful");
        const read = hold ? new Promise<File>((resolve) => { reads.set(name, () => resolve(file)); }) : Promise.resolve(file);
        completions.set(name, consume({ files: [{ name: file.name, getFile: () => read,
          createWritable: () => Promise.resolve({ write: () => { state.writes.push(name); }, close: () => Promise.resolve() }),
        }] }));
      };
    } } });
    state.release = (name) => reads.get(name)?.();
    state.done = (name) => Promise.resolve(completions.get(name));
  }, project);
  await openApp(page);
  await shadow(page).evaluate((editor: import("../../src/element.js").PixelEditorElement) => {
    const state = (window as unknown as { lifecycleLaunches: LaunchFixture }).lifecycleLaunches;
    editor.addEventListener("documentchange", () => { state.mounted.push(editor.info!.title); });
  });
  const request = (name: string, hold = false) => page.evaluate(([name, hold]) =>
    (window as unknown as { lifecycleLaunches: LaunchFixture }).lifecycleLaunches.request(name, hold), [name, hold] as const);
  const release = (name: string) => page.evaluate((name) =>
    (window as unknown as { lifecycleLaunches: LaunchFixture }).lifecycleLaunches.release(name), name);
  const done = (name: string) => page.evaluate((name) =>
    (window as unknown as { lifecycleLaunches: LaunchFixture }).lifecycleLaunches.done(name), name);
  const seen = () => page.evaluate(() => {
    const { mounted, writes } = (window as unknown as { lifecycleLaunches: LaunchFixture }).lifecycleLaunches;
    return { mounted, writes };
  });
  return { request, release, done, seen };
}

async function showNew(page: import("@playwright/test").Page) {
  const editor = shadow(page);
  await editor.locator(".doc-btn").click();
  await editor.getByRole("menuitem", { name: "New…" }).click();
  return editor.getByRole("dialog");
}

test("a native file already reading is deferred through a newly opened dialog", async ({ page }) => {
  const native = await mockLaunches(page);
  await native.request("Deferred", true);
  const dialog = await showNew(page);
  await native.release("Deferred");
  await native.done("Deferred");
  await expect(dialog).toBeVisible();
  expect((await native.seen()).mounted).toEqual([]);
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(page).toHaveTitle("Deferred · Pixiful");
});

test("an older queued file cannot mount after a newer launch or take over Save", async ({ page }) => {
  const native = await mockLaunches(page);
  await native.request("First", true);
  const dialog = await showNew(page);
  await native.request("Queued", true);
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await native.request("Latest");
  await native.done("Latest");
  await native.release("First");
  await native.release("Queued");
  await native.done("First");
  await native.done("Queued");
  await expect(page).toHaveTitle("Latest · Pixiful");
  await click(page, 4, 4);
  await shadow(page).getByRole("button", { name: "Save project" }).click();
  await expect.poll(native.seen).toEqual({ mounted: ["Latest"], writes: ["Latest"] });
});

test("confirming a guarded Open takes precedence over a native file queued during its prompt", async ({ page }) => {
  const native = await mockLaunches(page);
  await click(page, 4, 4);
  const project = await (await projectToBlob(new PixelDocument({ width: 16, height: 16 }))).text();
  await shadow(page).locator(".stage canvas").evaluate((canvas, project) => {
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(new File([project], "Chosen.pixiful"));
    canvas.dispatchEvent(new DragEvent("drop", { dataTransfer, bubbles: true, composed: true, cancelable: true }));
  }, project);
  const dialog = shadow(page).getByRole("dialog", { name: "Open another drawing?" });
  await expect(dialog).toBeVisible();
  await native.request("Arrived");
  await dialog.getByRole("button", { name: "Open file" }).click();
  await expect(page).toHaveTitle("Arrived · Pixiful");
  expect((await native.seen()).mounted).toEqual(["Chosen", "Arrived"]);
});

test("a newer request during a clean checkpoint fences an unconfirmed native Open", async ({ page }) => {
  const native = await mockLaunches(page);
  await click(page, 4, 4);
  await expect.poll(async () => (await recoveryDrafts(page)).length).toBe(1);
  await page.evaluate(() => {
    const schedule = window.setTimeout;
    window.setTimeout = ((fn: TimerHandler, delay?: number, ...args: unknown[]) =>
      delay === 250 ? 0 : schedule(fn, delay, ...args)) as typeof schedule;
  });
  await shadow(page).getByRole("application").focus();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(page).toHaveTitle("Untitled · Pixiful");
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value, key) {
      if (this.name === "heads" && !value.draft && value.cleanThrough >= 1) {
        IDBObjectStore.prototype.put = put;
        (window as unknown as { lifecycleLaunches: LaunchFixture }).lifecycleLaunches.request("Broken", false, true);
      }
      return put.call(this, value, key);
    };
  });
  await native.request("Earlier");
  await native.done("Earlier");
  expect((await native.seen()).mounted).toEqual([]);
  await expect(page).toHaveTitle("Untitled · Pixiful");
  expect(await pixelAt(page, 4, 4)).toEqual([0, 0, 0, 0]);
});

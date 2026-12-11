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
  await editor.evaluate((host: import("../../src/element.js").PixelEditorElement) => host.newDocument(24, 24));
  await expect(page).toHaveTitle("Untitled · Pixiful");
  await editor.locator(".doc-btn").click();
  await editor.getByRole("menuitem", { name: "Recover work…" }).click();
  await editor.getByRole("button", { name: "Recover", exact: true }).click();
  await expect(page).toHaveTitle("• Animated draft · Pixiful");
  expect(comparableProject(await snapshot())).toEqual(comparableProject(expected));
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
  await expect.poll(async () => (await recoveryDrafts(duplicate)).map((draft) => draft.docId))
    .not.toContain(backup.docId);
  expect(await pixelAt(duplicate, 4, 4)).toEqual([22, 91, 161, 255]);
});

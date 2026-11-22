/**
 * Standalone app: the same <pixel-editor> a host app embeds, full-window,
 * with local autosave (IndexedDB) and file-based save.
 */
import { definePixelEditor, type PixelEditorElement, type SaveResult } from "../src/index.js";
import { clearAutosave, loadAutosave, storeAutosave } from "./autosave.js";

type SaveFileHandle = { createWritable(): Promise<{ write(b: Blob): Promise<void>; close(): Promise<void> }>; name: string };
type SavePicker = (opts: unknown) => Promise<SaveFileHandle>;

let fileHandle: SaveFileHandle | null = null;

async function saveToDisk(result: SaveResult): Promise<void> {
  const picker = (window as unknown as { showSaveFilePicker?: SavePicker }).showSaveFilePicker;
  const name = `${result.title.replace(/[\/:*?"<>|]+/g, "-") || "untitled"}.pxproj`;
  if (picker) {
    try {
      fileHandle ??= await picker({
        suggestedName: name,
        types: [{ description: "Pixel editor project", accept: { "application/json": [".pxproj"] } }],
      });
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") throw new Error("Save cancelled");
      throw e;
    }
    const w = await fileHandle.createWritable();
    await w.write(result.project);
    await w.close();
    return;
  }
  const url = URL.createObjectURL(result.project);
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

async function start(): Promise<void> {
  definePixelEditor();
  const el = document.createElement("pixel-editor") as PixelEditorElement;
  el.setAttribute("theme", "dark");
  const saved = await loadAutosave().catch(() => null);
  let timer = 0;
  el.options = {
    title: saved?.title ?? "Untitled",
    project: saved?.project,
    saveLabel: "Save",
    onSave: async (result) => {
      await saveToDisk(result);
      await clearAutosave().catch(() => {});
    },
    onChange: () => {
      clearTimeout(timer);
      timer = window.setTimeout(async () => {
        if (!el.dirty) return;
        try {
          await storeAutosave({ title: el.info?.title ?? "Untitled", project: await (await el.getProject()).text(), savedAt: Date.now() });
        } catch {
          /* storage full or unavailable: the work is still in memory */
        }
      }, 1200);
    },
  };
  // A file handle belongs to one document: never save document B over A's file.
  el.addEventListener("documentchange", () => {
    fileHandle = null;
  });
  document.body.prepend(el);
  await el.ready;
  document.body.classList.add("ready");
  el.focus();
  window.addEventListener("beforeunload", (e) => {
    if (el.dirty) e.preventDefault();
  });
}

void start();

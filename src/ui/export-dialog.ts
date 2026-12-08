/**
 * The Export dialog and the host image download it can hand off to.
 */
import type { PixelEditorOptions } from "../types.js";
import { spritesheet, sheetColumns, flattenFrame, PROJECT_EXTENSION } from "../core/index.js";
import { downloadBlob, copyImageToClipboard, sanitizeFilename, imageDownloadBasename } from "../io/browser.js";
import { ASEPRITE_EXTENSION } from "../io/formats.js";
import { alt, h } from "./dom.js";
import { selectBox } from "./host-chrome.js";
import { artworkCheckerSize, checkerStep, paintArtworkPreview } from "./transparency.js";
import { imageDownloadFormats, maxExportScale, defaultExportScale } from "./workspace-shared.js";
import * as Dialogs from "./dialogs.js";
import type { Workspace } from "./workspace.js";
import * as FileIO from "./file-io.js";

export function openHostImageDownload(ws: Workspace, provider: NonNullable<PixelEditorOptions["imageDownload"]>): void {
  if (ws.cancelHostImageDownload) return;
  const controller = new AbortController();
  const status = h("p", { class: "muted", role: "status" }, "Preparing image…");
  const preview = h("img", { class: "export-preview artwork-checker", alt: "Image to download", hidden: true });
  const scope = h("p", { hidden: true });
  const details = h("p", { class: "muted", hidden: true });
  const name = h("input", { type: "text", "aria-label": "File name" });
  const suffix = h("span", { class: "muted" });
  const nameRow = h("label", { class: "row host-image-name", hidden: true }, h("span", {}, "Name"), name, suffix);
  let url: string | undefined;
  let file: { blob: Blob; extension: string } | undefined;
  const dialog = Dialogs.dialog(ws, "Export",
    h("div", { class: "host-image-export" },
      scope, h("div", { class: "export-stage" }, status, preview), details, nameRow),
    [
      { label: "Cancel", run: () => {} },
      { label: "Download", primary: true, run: () => {
        if (!file || controller.signal.aborted) return false;
        downloadBlob(file.blob, `${imageDownloadBasename(name.value, file.extension)}.${file.extension}`);
      } },
    ], {
      focus: (dialog) => dialog.querySelector<HTMLElement>(".actions button"),
      onClose: () => {
        ws.cancelHostImageDownload = null;
        controller.abort();
        if (url) URL.revokeObjectURL(url);
      },
    });
  const download = dialog.querySelector<HTMLButtonElement>(".actions .primary")!;
  download.disabled = true;
  ws.cancelHostImageDownload = () => {
    controller.abort();
    dialog.close();
  };

  void (async () => {
    try {
      const { blob, filename, label } = await provider.prepare(controller.signal);
      if (controller.signal.aborted || !dialog.open) return;
      const format = imageDownloadFormats.get(blob.type);
      if (!format) throw new Error("Unsupported image format");
      url = URL.createObjectURL(blob);
      preview.src = url;
      await preview.decode();
      if (controller.signal.aborted || !dialog.open) return;
      const { naturalWidth: width, naturalHeight: height } = preview;
      const long = Math.max(width, height);
      const scale = long <= 168 ? Math.floor(168 / long) : 168 / long;
      preview.style.setProperty("--host-image-preview-width", `${Math.max(1, Math.round(width * scale))}px`);
      preview.style.setProperty("--host-image-preview-ratio", String(width / height));
      preview.style.setProperty("--pixiful-checker-size", artworkCheckerSize(width, height));
      file = { blob, extension: format.extension };
      name.value = imageDownloadBasename(filename.trim().replace(format.suffix, ""), format.extension);
      suffix.textContent = `.${format.extension}`;
      details.textContent = `${format.label} · ${width} × ${height} px`;
      scope.textContent = label ?? "";
      scope.hidden = !label;
      status.hidden = true;
      preview.hidden = false;
      details.hidden = false;
      nameRow.hidden = false;
      download.disabled = false;
    } catch {
      if (controller.signal.aborted || !dialog.open) return;
      if (url) URL.revokeObjectURL(url);
      url = undefined;
      status.textContent = "Could not prepare the image. Close Export and try again.";
    }
  })();
}

export function openExportDialog(ws: Workspace): void {
  if (ws.opts.imageDownload) return openHostImageDownload(ws, ws.opts.imageDownload);
  if (!ws.allowed("export")) return;
  const doc = ws.editor.doc;
  const multi = doc.frames.length > 1;
  const fmt = h("select", { "aria-label": "Format" },
    h("option", { value: "png" }, multi ? "Picture of this frame (PNG)" : "Picture (PNG)"),
    multi ? h("option", { value: "gif" }, "Animation (GIF)") : null,
    multi ? h("option", { value: "spritesheet" }, "All frames on one sheet (PNG)") : null,
    // Host documents belong to the host's own format.
    doc.host ? null : h("option", { value: "pixiful" }, `Pixiful project (${PROJECT_EXTENSION})`),
    doc.host ? null : h("option", { value: "aseprite" }, `Aseprite sprite (${ASEPRITE_EXTENSION})`),
  );
  const choices = fmt.options.length > 1;
  // A project or Aseprite file keeps the sprite at its own size, with every layer and frame.
  const isFile = () => fmt.value === "aseprite" || fmt.value === "pixiful";
  if (multi) fmt.value = "gif";
  // Scale: 1x, 2x, 4x, 8x or Custom (a number field appears only for Custom).
  // The first export starts at a size that looks sharp when opened elsewhere, not at a tiny 1× image.
  const startScale = (f: string) => ws.exportScale[f] ?? defaultExportScale(doc, f as "png" | "gif" | "spritesheet");
  const scale = { value: String(startScale(fmt.value)), max: "64" };
  let actionBtns: HTMLButtonElement[] = [];
  const scaleNum = h("input", { type: "number", min: 1, max: 64, value: scale.value, "aria-label": "Custom scale", style: "width:64px", hidden: true });
  let custom = ![1, 2, 4, 8].includes(Number(scale.value));
  const name = h("input", { type: "text", value: sanitizeFilename(ws.title), "aria-label": "File name", style: "flex:1" });
  const info = h("output", { class: "muted" });
  const presets = h("div", { class: "seg", role: "radiogroup", "aria-label": "Scale" });
  const sizeRow = h("div", { class: "row" }, h("span", {}, "Size"), presets, scaleNum);
  const infoRow = h("div", { class: "row" }, h("span", {}, ""), info);
  const upd = () => {
    sizeRow.hidden = infoRow.hidden = isFile();
    if (isFile()) {
      for (const b of actionBtns) b.disabled = false;
      return;
    }
    // Never offer a scale the browser could not allocate.
    const max = Math.max(1, Math.min(64, maxExportScale(doc, fmt.value as "png" | "gif" | "spritesheet")));
    scale.max = scaleNum.max = String(max);
    const typed = Number(scale.value);
    if (typed > max) scale.value = String(max);
    const s = Number(scale.value);
    // A clamped preset becomes the Custom value, so one control always shows the real scale.
    if (!custom && ![1, 2, 4, 8].includes(s)) custom = true;
    const over = custom && ws.root.activeElement === scaleNum && Number(scaleNum.value) > max;
    if (ws.root.activeElement !== scaleNum) scaleNum.value = String(s);
    scaleNum.setAttribute("aria-invalid", String(over));
    // While the typed value is out of range, nothing exports a different size.
    for (const b of actionBtns) b.disabled = over;
    scaleNum.hidden = !custom;
    for (const b of presets.querySelectorAll<HTMLButtonElement>("button[data-s]")) {
      if (b.dataset.s !== "custom") b.disabled = Number(b.dataset.s) > max;
    }
    ws.exportScale[fmt.value] = s;
    const sheet = fmt.value === "spritesheet";
    const cols = sheet ? sheetColumns(doc) : 1;
    const rows = sheet ? Math.ceil(doc.frames.length / cols) : 1;
    info.textContent = maxExportScale(doc, fmt.value as "png" | "gif" | "spritesheet") < 1
      ? "Too large to export as one image"
      : `${doc.width * s * cols} × ${doc.height * s * rows} px${s > 1 ? " · pixels stay sharp" : ""}${sheet && rows > 1 ? ` · ${cols} × ${rows} frames` : ""}${over ? ` · up to ${max}× for this image` : ""}`;
    for (const b of presets.querySelectorAll<HTMLButtonElement>("button")) b.setAttribute("aria-checked", String(b.dataset.s === "custom" ? custom : !custom && Number(b.dataset.s) === s));
  };
  for (const n of [1, 2, 4, 8]) presets.append(h("button", { type: "button", role: "radio", "data-s": n, onclick: () => { custom = false; scale.value = String(n); upd(); } }, `${n}×`));
  presets.append(h("button", { type: "button", role: "radio", "data-s": "custom", onclick: () => { custom = true; upd(); scaleNum.focus(); scaleNum.select(); } }, "Custom"));
  scaleNum.addEventListener("input", () => {
    const v = Math.round(Number(scaleNum.value));
    if (v >= 1) {
      scale.value = String(v);
      upd();
    }
  });
  // Leaving the field writes the clamped value back.
  scaleNum.addEventListener("blur", () => queueMicrotask(upd));
  fmt.addEventListener("change", () => {
    if (isFile()) return upd();
    scale.value = String(startScale(fmt.value));
    custom = ![1, 2, 4, 8].includes(Number(scale.value));
    upd();
  });
  upd();
  // What will be saved, shown large: this frame, the animation playing, or the whole sheet.
  const preview = h("canvas", { class: "export-preview artwork-checker", width: doc.width, height: doc.height, "aria-hidden": "true" });
  let previewTimer = 0;
  const cell = checkerStep(doc.width, doc.height);
  const show = (buf: ReturnType<typeof flattenFrame>) => {
    paintArtworkPreview(preview, new ImageData(buf.bytes(), buf.width, buf.height), buf.width, buf.height, cell);
    // Whole-number enlargement up to about 168 px, so preview pixels are all the same size.
    const long = Math.max(buf.width, buf.height);
    const k = long <= 168 ? Math.floor(168 / long) : 168 / long;
    preview.style.width = `${Math.max(1, Math.round(buf.width * k))}px`;
    preview.style.aspectRatio = `${buf.width} / ${buf.height}`;
  };
  const paintPreview = () => {
    clearTimeout(previewTimer);
    const format = (isFile() ? (multi ? "gif" : "png") : fmt.value) as "png" | "gif" | "spritesheet";
    if (maxExportScale(doc, format) < 1) return;
    if (format === "spritesheet") return show(spritesheet(doc, { scale: 1 }).image);
    if (format === "gif" && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      let i = 0;
      const step = () => {
        const f = doc.frames[i++ % doc.frames.length]!;
        show(flattenFrame(doc, f.id, 1));
        previewTimer = window.setTimeout(step, f.duration);
      };
      return step();
    }
    show(flattenFrame(doc, format === "gif" ? doc.frames[0]!.id : ws.editor.activeFrameId, 1));
  };
  paintPreview();
  fmt.addEventListener("change", paintPreview);
  const exportDialog = Dialogs.dialog(ws,
    "Export",
    h("div", { style: "display:grid;gap:10px" },
      h("div", { class: "export-stage" }, preview),
      choices ? h("div", { class: "row" }, h("span", {}, "Save as"), selectBox(fmt)) : null,
      sizeRow,
      infoRow,
      h("div", { class: "row" }, h("span", {}, "Name"), name)),
    [
      { label: "Cancel", run: () => {} },
      { label: multi ? "Copy this frame" : "Copy image", run: async () => {
        const ok = await copyImageToClipboard(flattenFrame(doc, ws.editor.activeFrameId, Number(scale.value)));
        ws.notify(ok ? "Image copied" : "Could not copy the image. Use Download.", ok ? "info" : "error");
      } },
      { label: "Download", primary: true, run: async () => {
        if (fmt.value === "pixiful") return downloadBlob(await FileIO.projectBlob(ws), `${sanitizeFilename(name.value)}${PROJECT_EXTENSION}`);
        if (isFile()) {
          const blob = await FileIO.exportImage(ws, { format: "aseprite" });
          return downloadBlob(blob, `${sanitizeFilename(name.value)}${ASEPRITE_EXTENSION}`);
        }
        const format = fmt.value as "png" | "gif" | "spritesheet";
        const controller = new AbortController();
        ws.exportAbort = controller;
        const slow = setTimeout(() => ws.notify(`Encoding ${format === "gif" ? "GIF" : "image"}…`), 250);
        let blob: Blob;
        try {
          blob = await FileIO.exportImage(ws, { format, scale: Number(scale.value), signal: controller.signal });
        } finally {
          clearTimeout(slow);
          ws.exportAbort = null;
        }
        controller.signal.throwIfAborted();
        const ext = format === "gif" ? "gif" : "png";
        downloadBlob(blob, `${sanitizeFilename(name.value)}${format === "spritesheet" ? "-sheet" : ""}.${ext}`);
      } },
    ],
  );
  exportDialog.addEventListener("close", () => clearTimeout(previewTimer));
  actionBtns = [...exportDialog.querySelectorAll<HTMLButtonElement>(".actions button")].slice(1);
}

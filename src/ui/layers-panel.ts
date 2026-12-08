/**
 * The Layers panel: keyed layer rows, opacity, renaming and the layer menu.
 */
import { formatPercent } from "svelte-whisper";
import { PixelDocument, type Layer } from "../core/index.js";
import { clear, h, setAttr, setProp, setText, setTip, tip, toggleClass } from "./dom.js";
import { icon } from "./icons.js";
import type { MenuItem } from "./menu.js";
import { LAYERS_PANEL } from "./panels.js";
import { KeyedList, type KeyedRow } from "./keyed.js";
import { Part } from "./render-plan.js";
import * as Dialogs from "./dialogs.js";
import * as Popovers from "./popovers.js";
import type { Workspace } from "./workspace.js";
import * as Thumbnails from "./thumbnails.js";
import * as Zen from "./zen.js";

export function queueLayerReveal(ws: Workspace): void {
  if (!ws.drawerOpen || ws.layerRevealFrame) return;
  ws.layerRevealFrame = requestAnimationFrame(() => {
    ws.layerRevealFrame = 0;
    const { layerList } = ws.els;
    const row = layerList.querySelector(".layer.selected");
    if (!row || !layerList.clientHeight) return;
    // Scroll only this list. scrollIntoView can also move the host page or dialog.
    const listBounds = layerList.getBoundingClientRect();
    // A launcher popover scales while it opens. Scroll offsets use layout pixels.
    const scale = listBounds.height / layerList.offsetHeight;
    if (!scale) return;
    const top = listBounds.top + layerList.clientTop * scale;
    const bottom = top + layerList.clientHeight * scale;
    const bounds = row.getBoundingClientRect();
    if (bounds.top < top && bounds.bottom > bottom) return;
    if (bounds.top < top) layerList.scrollTop += (bounds.top - top) / scale;
    else if (bounds.bottom > bottom) layerList.scrollTop += (bounds.bottom - bottom) / scale;
  });
}

export function renderLayers(ws: Workspace): void {
  const ed = ws.editor;
  const doc = ed.doc;
  const e = ws.els;
  const structural = doc.can("layers");
  const editable = doc.can("layerProperties");
  const rename = canRenameLayers(ws);
  // Every row is built from these: a change rebuilds them all (the document event clears the key).
  const key = JSON.stringify([doc.width, doc.height, structural, editable, rename]);
  let rows = ws.layerRows;
  if (key !== ws.lastLayersKey || !rows) {
    ws.lastLayersKey = key;
    // Keep keyboard focus on the same control across the rebuild.
    const focused = ws.root.activeElement as HTMLElement | null;
    const refocus = focused && e.layerList.contains(focused) ? focused.dataset.key : undefined;
    queueMicrotask(() => {
      if (refocus) (e.layerList.querySelector(`[data-key="${refocus}"]`) as HTMLElement | null)?.focus();
    });
    rows?.reset();
    clear(e.layerList);
    rows = ws.layerRows = new KeyedList(e.layerList, (layer) => layer.id, (layer) => layerRow(ws, layer.id, structural, editable, rename));
    ws.lastLayerPropertiesKey = "";
  }
  const propertiesKey = JSON.stringify(doc.layers);
  if (propertiesKey !== ws.lastLayerPropertiesKey) {
    ws.lastLayerPropertiesKey = propertiesKey;
    const created = rows.update([...doc.layers].reverse());
    // A new row's thumbnail is blank: paint it. Rows that stay keep theirs.
    for (const id of created) ws.staleLayerThumbs.ids.add(id);
    if (created.length) Thumbnails.queueThumbs(ws);
  }
  const selected = e.layerList.querySelector(".layer.selected");
  const target = e.layerList.querySelector(`.layer[data-id="${CSS.escape(ed.activeLayerId)}"]`);
  if (selected !== target) {
    selected?.classList.remove("selected");
    selected?.querySelector(".layer-select")?.removeAttribute("aria-current");
    target?.classList.add("selected");
    target?.querySelector(".layer-select")?.setAttribute("aria-current", "true");
  }
  if (ws.lastActiveLayerId !== ed.activeLayerId) {
    ws.lastActiveLayerId = ed.activeLayerId;
    queueLayerReveal(ws);
  }
  setProp(e.layerActions, "hidden", !structural && !editable);
  if (e.layerActions.hidden && ws.popoverAnchor === e.layerActions) {
    const menuFocused = ws.popover?.contains(ws.root.activeElement);
    Popovers.closePopover(ws);
    if (menuFocused) target?.querySelector<HTMLElement>(".layer-select")?.focus({ preventScroll: true });
  }
  // Opacity of the active layer: mounted once, updated in place so a
  // keyboard or pointer adjustment never loses focus mid-gesture.
  setProp(e.layerProps, "hidden", !editable);
  if (!editable) return;
  const layer = ed.activeLayer;
  if (!ws.opacityRange) {
    const range = h("input", { id: "layer-opacity", type: "range", min: 0, max: 100, "aria-label": ws.l("layers.opacity.slider") });
    const out = h("output", { for: range.id, "aria-hidden": "true" });
    let editing: string | null = null;
    const begin = () => (editing ??= ws.editor.activeLayerId);
    range.addEventListener("pointerdown", begin);
    range.addEventListener("focus", begin);
    range.addEventListener("blur", () => {
      editing = null;
      // Renders skip the value while it has focus: show the active layer's opacity now.
      ws.queueRender(Part.layers);
    });
    range.addEventListener("input", () => {
      begin();
      updateOpacityReadout(ws, range, out);
    });
    range.addEventListener("change", () => {
      const id = editing ?? ws.editor.activeLayerId;
      ws.attempt(() => setLayerOpacity(ws, ws.editor.doc, id, range.value));
      if (ws.root.activeElement !== range) editing = null;
    });
    e.layerProps.append(h("label", { class: "muted", for: range.id }, ws.l("layers.opacity.label")), out, range);
    ws.opacityRange = range;
    ws.opacityOut = out;
  }
  if (ws.root.activeElement !== ws.opacityRange) setProp(ws.opacityRange, "value", String(Math.round(layer.opacity * 100)));
  updateOpacityReadout(ws, ws.opacityRange, ws.opacityOut!);
}

/** One layer row: select (with thumbnail and name), visibility and lock. */
export function layerRow(ws: Workspace, layerId: string, structural: boolean, editable: boolean, rename: boolean): KeyedRow<Layer> {
  const ed = ws.editor;
  const doc = ed.doc;
  const e = ws.els;
  const thumb = h("canvas", { class: "thumb artwork-checker", width: Math.min(doc.width, 64), height: Math.min(doc.height, 64), "data-layer": layerId });
  const name = h("span", { class: "name" });
  const caption = h("span", { class: "sub" });
  const text = h("span", { class: "text" }, name, caption);
  const select = h("button", {
    type: "button",
    class: "layer-select",
    "data-key": `${layerId}:select`,
  }, h("span", { class: "thumb-box" }, thumb), text);
  const eye = editable ? h("button", {
    type: "button",
    class: "icon",
    "data-key": `${layerId}:eye`,
    onclick: (ev: Event) => {
      ev.stopPropagation();
      toggleLayerVisible(ws, layerId);
    },
  }) : null;
  const lock = editable ? h("button", {
    type: "button",
    class: "icon",
    "data-key": `${layerId}:lock`,
    onclick: (ev: Event) => {
      ev.stopPropagation();
      toggleLayerLocked(ws, layerId);
    },
  }) : null;
  const li = h("li", { class: "layer", draggable: String(structural), "data-id": layerId }, select, eye, lock);
  li.addEventListener("click", () => ed.setActiveLayer(layerId));
  select.addEventListener("keydown", (ev) => {
    const idx = doc.layerIndex(layerId);
    if (ev.key === "ArrowUp" || ev.key === "ArrowDown") {
      ev.preventDefault();
      ev.stopPropagation();
      const delta = ev.key === "ArrowUp" ? 1 : -1;
      if (ev.altKey && structural) ws.attempt(() => doc.moveLayer(layerId, idx + delta));
      else {
        const next = doc.layers[idx + delta];
        if (next) ed.setActiveLayer(next.id);
      }
      queueMicrotask(() => (e.layerList.querySelector(".layer.selected .layer-select") as HTMLElement | null)?.focus());
    } else if (rename && (ev.key === "F2" || ev.key === "Enter")) {
      ev.preventDefault();
      ev.stopPropagation();
      renameLayer(ws, name, layerId);
    }
  });
  if (rename) {
    const startRename = () => {
      if (!name.firstElementChild) renameLayer(ws, name, layerId);
    };
    text.addEventListener("dblclick", startRename);
    // Touch-generated clicks are reported as mouse clicks in WebKit, and
    // some engines never send dblclick for touch. Count completed taps.
    let touchPress = false;
    let lastTap: { time: number; x: number; y: number } | undefined;
    text.addEventListener("pointerdown", (ev) => {
      touchPress = ev.pointerType === "touch" && ev.isPrimary;
    });
    text.addEventListener("pointercancel", () => {
      touchPress = false;
      lastTap = undefined;
    });
    text.addEventListener("click", (ev) => {
      const tap = touchPress && ev.detail > 0 && !name.firstElementChild;
      touchPress = false;
      const previous = lastTap;
      lastTap = tap ? { time: ev.timeStamp, x: ev.clientX, y: ev.clientY } : undefined;
      if (lastTap && previous && lastTap.time - previous.time <= 350
          && Math.hypot(lastTap.x - previous.x, lastTap.y - previous.y) <= 24) {
        lastTap = undefined;
        startRename();
      }
    });
  }
  li.addEventListener("dragstart", (ev) => {
    ev.dataTransfer?.setData("text/x-layer", layerId);
    if (ev.dataTransfer) ev.dataTransfer.effectAllowed = "move";
  });
  li.addEventListener("dragover", (ev) => {
    if ([...(ev.dataTransfer?.types ?? [])].includes("text/x-layer")) ev.preventDefault();
  });
  li.addEventListener("drop", (ev) => {
    const id = ev.dataTransfer?.getData("text/x-layer");
    if (!structural || !id) return;
    ev.preventDefault();
    ev.stopPropagation();
    ws.attempt(() => doc.moveLayer(id, doc.layerIndex(layerId)));
  });
  return {
    node: li,
    update: (current) => {
      const { name: title, visible, locked, alphaLocked, opacity } = current;
      toggleClass(li, "hidden-layer", !visible);
      if (!name.firstElementChild) setText(name, title);
      const selectDetails = rename && structural ? ws.t("layers.row.renameAndReorder") : rename ? ws.t("layers.row.rename") : structural ? ws.t("layers.row.reorder") : "";
      setTip(select, tip(title, undefined, selectDetails));
      const state = locked && !visible ? ws.t("layers.row.lockedAndHidden") : locked ? ws.t("layers.row.locked") : visible ? "" : ws.t("layers.row.hidden");
      const sub = state || (alphaLocked ? ws.t("layers.row.alphaLocked") : opacity < 1 ? percentText(ws, Math.round(opacity * 100)) : "");
      setText(caption, sub);
      const eyeLabel = ws.t(visible ? "layers.row.hideNamed" : "layers.row.showNamed", { name: title });
      if (eye && eye.getAttribute("aria-label") !== eyeLabel) {
        eye.setAttribute("aria-label", eyeLabel);
        setTip(eye, ws.t(visible ? "layers.row.hide" : "layers.row.show"));
        eye.innerHTML = icon(visible ? "eye" : "eyeOff");
      }
      const lockLabel = ws.t(locked ? "layers.row.unlockNamed" : "layers.row.lockNamed", { name: title });
      if (lock && lock.getAttribute("aria-label") !== lockLabel) {
        lock.setAttribute("aria-label", lockLabel);
        lock.setAttribute("aria-pressed", String(locked));
        setTip(lock, locked ? ws.t("layers.row.unlock") : tip(ws.t("layers.row.lock"), undefined, ws.t("layers.row.lockAbout")));
        lock.innerHTML = icon(locked ? "lock" : "unlock");
      }
    },
  };
}

/** A whole percent (0 to 100) as the editor's language writes it: "50%". */
export function percentText(ws: Workspace, percent: number | string): string {
  return formatPercent(Number(percent) / 100, 0, ws.locale);
}

export function updateOpacityReadout(ws: Workspace, range: HTMLInputElement, out: HTMLOutputElement): void {
  const percent = percentText(ws, range.value);
  setProp(out, "value", percent);
  setAttr(range, "aria-valuetext", percent);
}

export function canRenameLayers(ws: Workspace): boolean {
  return ws.hostChrome?.renameLayers !== false && ws.editor.doc.can("layerProperties");
}

export function setLayerOpacity(ws: Workspace, doc: PixelDocument, id: string, value: string): void {
  doc.updateLayer(id, { opacity: Number(value) / 100 }, "Layer opacity");
}

export function renameLayer(ws: Workspace, nameEl: HTMLElement, id: string): void {
  const doc = ws.editor.doc;
  const layer = doc.layer(id);
  if (!layer) return;
  const input = h("input", { type: "text", value: layer.name, "aria-label": ws.l("layers.name"), maxlength: 64 });
  clear(nameEl);
  nameEl.append(input);
  input.focus();
  input.select();
  let done = false;
  const finish = (commit: boolean) => {
    if (done) return;
    done = true;
    const v = input.value.trim();
    const focus = ws.root.activeElement === input;
    if (commit && v && v !== layer.name) ws.attempt(() => doc.updateLayer(id, { name: v }, "Rename layer"));
    nameEl.textContent = layer.name;
    if (focus) nameEl.closest<HTMLElement>(".layer-select")?.focus();
  };
  input.addEventListener("keydown", (ev) => {
    ev.stopPropagation();
    if (ev.key === "Enter") finish(true);
    if (ev.key === "Escape") {
      ev.preventDefault(); // consumed: a host dialog stays open
      finish(false);
    }
  });
  input.addEventListener("blur", () => finish(true));
}

export function layersPanelItems(ws: Workspace, overflowOnly = false): MenuItem[] {
  const ed = ws.editor;
  const doc = ed.doc;
  const idx = doc.layerIndex(ed.activeLayerId);
  const structural = doc.can("layers");
  const editable = doc.can("layerProperties");
  const groups: MenuItem[][] = [
    [
      ...ws.panelActions.newLayer.items(overflowOnly),
      ...(structural ? [{ label: ws.t("layers.menu.duplicate"), icon: "duplicate" as const, run: () => ws.duplicateLayer() }] : []),
    ],
    [
      ...(canRenameLayers(ws) ? [{ label: ws.t("layers.menu.rename"), icon: "pencil" as const, run: () => renameActiveLayerFromMenu(ws) }] : []),
      ...(editable ? [{ label: ws.t("layers.menu.opacity"), icon: "sliders" as const, run: () => openOpacityDialog(ws) }] : []),
    ],
    editable ? [
      // Each row has these as buttons, so its own menu leaves them out.
      ...(!overflowOnly ? [
        { label: ws.t("layers.menu.hide"), icon: "eyeOff" as const, checkbox: () => !ed.activeLayer.visible, run: () => toggleLayerVisible(ws, ed.activeLayerId) },
        { label: ws.t("layers.menu.lock"), icon: "lock" as const, checkbox: () => !!ed.activeLayer.locked, run: () => toggleLayerLocked(ws, ed.activeLayerId) },
      ] : []),
      { label: ws.t("layers.menu.alphaLock"), icon: "transparency", checkbox: () => !!ed.activeLayer.alphaLocked, closeOnSelect: true, run: () => {
        const l = ed.activeLayer;
        doc.updateLayer(l.id, { alphaLocked: !l.alphaLocked }, l.alphaLocked ? "Allow drawing on empty pixels" : "Draw only on existing pixels");
        ws.announce(ws.t(doc.layer(l.id)?.alphaLocked ? "layers.alphaLockOn" : "layers.alphaLockOff"));
      } },
    ] : [],
    structural ? [
      { label: ws.t("layers.menu.moveUp"), icon: "up" as const, disabled: idx >= doc.layers.length - 1, run: () => doc.moveLayer(ed.activeLayerId, idx + 1) },
      { label: ws.t("layers.menu.moveDown"), icon: "down" as const, disabled: idx <= 0, run: () => doc.moveLayer(ed.activeLayerId, idx - 1) },
    ] : [],
    structural ? [
      { label: ws.t("layers.menu.merge"), icon: "merge" as const, disabled: idx <= 0, run: () => doc.mergeDown(ed.activeLayerId) },
      { label: ws.t("layers.menu.delete"), icon: "trash" as const, disabled: doc.layers.length <= 1, run: () => { doc.removeLayer(ed.activeLayerId); } },
    ] : [],
  ];
  return groups.filter((group) => group.length).flatMap((group, index) => index ? ["sep" as const, ...group] : group);
}

export function toggleLayerVisible(ws: Workspace, layerId: string): void {
  const { doc } = ws.editor;
  const current = doc.layer(layerId);
  if (current) doc.updateLayer(current.id, { visible: !current.visible }, current.visible ? "Hide layer" : "Show layer");
}

export function toggleLayerLocked(ws: Workspace, layerId: string): void {
  const { doc } = ws.editor;
  const current = doc.layer(layerId);
  if (current) doc.updateLayer(current.id, { locked: !current.locked }, current.locked ? "Unlock layer" : "Lock layer");
}

export function openLayerMenu(ws: Workspace, anchor: HTMLElement): void {
  const items = layersPanelItems(ws, true);
  if (items.length) Popovers.menu(ws, anchor, items);
}

export function renameActiveLayerFromMenu(ws: Workspace): void {
  const { doc, activeLayerId } = ws.editor;
  if (!ws.drawerOpen && !ws.zenMode) ws.setPanelEnabled(LAYERS_PANEL.id, true, false);
  // Panel layout runs in a microtask and may replace the visible drawer with a launcher.
  queueMicrotask(() => {
    if (ws.destroyed || ws.editor.doc !== doc || !canRenameLayers(ws)) return;
    const layer = doc.layer(activeLayerId);
    if (!layer) return;
    const name = ws.els.layerList.querySelector<HTMLElement>(".layer.selected .name");
    if (ws.editor.activeLayerId === activeLayerId && name?.getClientRects().length && !Zen.zenConcealed(ws, name)) {
      renameLayer(ws, name, activeLayerId);
      return;
    }
    const input = h("input", { type: "text", value: layer.name, "aria-label": ws.l("layers.name"), maxlength: 64 });
    Dialogs.dialog(ws, ws.l("layers.rename.title"), input, [
      { label: ws.l("layers.cancel"), run: () => {} },
      { label: ws.l("layers.rename.confirm"), primary: true, run: () => {
        const value = input.value.trim();
        if (ws.editor.doc !== doc || !canRenameLayers(ws) || !doc.layer(activeLayerId)) return;
        if (value && value !== layer.name) doc.updateLayer(activeLayerId, { name: value }, "Rename layer");
      } },
    ]);
    input.focus({ preventScroll: true });
    input.select();
  });
}

export function openOpacityDialog(ws: Workspace): void {
  const doc = ws.editor.doc;
  const l = doc.layer(ws.editor.activeLayerId);
  if (!l) return;
  const v = String(Math.round(l.opacity * 100));
  const range = h("input", { type: "range", min: 0, max: 100, value: v, "aria-label": ws.l("layers.opacity.slider") });
  // The value in the language of the moment: a function, so h() writes it again when the language changes.
  const out = h("output", { class: "muted" }, () => percentText(ws, range.value));
  range.addEventListener("input", () => (out.textContent = percentText(ws, range.value)));
  Dialogs.dialog(ws, ws.l("layers.opacity.title"), h("div", { class: "row" }, h("span", {}, l.name), range, out), [
    { label: ws.l("layers.cancel"), run: () => {} },
    { label: ws.l("layers.opacity.set"), primary: true, run: () => setLayerOpacity(ws, doc, l.id, range.value) },
  ]);
}

export function fitLayerPanelOnce(ws: Workspace): void {
  const { drawer, layerList } = ws.els;
  if (!ws.drawerOpen || ws.drawerInitialFit || !layerList.firstElementChild || !drawer.offsetWidth) return;
  drawer.dataset.measuringLayers = "";
  const preferredWidth = parseFloat(getComputedStyle(drawer).width);
  let rowWidth = 0;
  for (const row of layerList.children) rowWidth = Math.max(rowWidth, parseFloat(getComputedStyle(row).width));
  const listStyle = getComputedStyle(layerList);
  const chrome = preferredWidth - parseFloat(listStyle.width)
    + (layerList.offsetWidth - layerList.clientWidth)
    + parseFloat(listStyle.paddingLeft) + parseFloat(listStyle.paddingRight);
  delete drawer.dataset.measuringLayers;
  const fitWidth = Math.min(preferredWidth, Math.ceil(rowWidth + chrome));
  drawer.style.setProperty("--pixiful-panel-fit-w", `${fitWidth}px`);
  ws.drawerInitialFit = true;
}

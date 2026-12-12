/**
 * Keyboard shortcuts: the workspace's keydown routing.
 */
import { alt, h, shift } from "./dom.js";
import { EditRefusedError } from "../index.js";
import { TOOLS } from "./workspace-shared.js";
import * as LazyDialogs from "./lazy-dialogs.js";
import * as Popovers from "./popovers.js";
import * as FileIO from "./file-io.js";
import type { Workspace } from "./workspace.js";
import * as Status from "./status.js";
import * as FramesPanel from "./frames-panel.js";
import * as Zen from "./zen.js";
import * as AiTool from "./ai-tool.js";

function useKeyboardCursor(ws: Workspace): void {
  if (ws.kbdCursor) return;
  ws.kbdCursor = true;
  ws.els.canvas.addEventListener("pointermove", () => (ws.kbdCursor = false), { once: true });
}

export function onKey(ws: Workspace, ev: KeyboardEvent): void {
  ws.lastPressed = null; // the keyboard is in use: a later dialog returns focus to the focused control
  const t = ev.composedPath()[0] as HTMLElement | undefined;
  if (t?.hasAttribute("data-host-select")) {
    // Keep arrow keys and typeahead native. Save still belongs to the editor
    // while a persistent host selector has focus.
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "s") {
      ev.preventDefault();
      ev.stopPropagation();
      void FileIO.save(ws);
    }
    return;
  }
  if (t && (t.tagName === "INPUT" || t.tagName === "SELECT" || t.tagName === "TEXTAREA" || t.isContentEditable)) {
    if (ev.key === "Escape") {
      // Leaving a field is the editor's use of this Escape: it never also closes a host dialog.
      ev.preventDefault();
      ev.stopPropagation();
      t.blur();
    }
    return;
  }
  // Space and Enter belong to the focused control (buttons, menu items,
  // options); only the canvas turns them into editor shortcuts.
  if ((ev.key === " " || ev.key === "Enter") && t && t !== ws.els.canvas && t.closest("button, [role=menuitem], [role=option], [role=radio], a")) return;
  const ed = ws.editor;
  const k = ev.key.length === 1 ? ev.key.toLowerCase() : ev.key;
  const cmd = ev.ctrlKey || ev.metaKey;
  const handled = (fn: () => void) => {
    ev.preventDefault();
    ev.stopPropagation();
    try {
      fn();
    } catch (err) {
      if (!(err instanceof EditRefusedError)) ws.notify(ws.say(err), "error");
    }
  };
  if (ws.popover && ev.key === "Escape") return handled(() => Popovers.dismissTransient(ws));
  // The active host tool may claim keys first (Escape cancels its gesture).
  if (ws.hostController?.handleKey(ev)) return handled(() => {});
  if (ws.aiOn && !cmd && ws.aiTool.surface?.key(ev)) return handled(() => {});
  if (cmd) {
    if (k === "z" && !ev.shiftKey) return handled(() => ws.undoAnnounced());
    if ((k === "z" && ev.shiftKey) || k === "y") return handled(() => ws.redoAnnounced());
    if (k === "s") return handled(() => void FileIO.save(ws));
    if (k === "e" && ev.shiftKey) return handled(() => LazyDialogs.openExportDialog(ws));
    if (k === "o") return handled(() => void FileIO.openFromPicker(ws));
    if (k === "n" && ev.altKey) return handled(() => LazyDialogs.openNewDialog(ws));
    if (k === "a") return handled(() => ed.selectAll());
    if (k === "d") return handled(() => ed.deselect());
    if (k === "c") return handled(() => void FileIO.copy(ws));
    if (k === "x") return handled(() => void FileIO.cut(ws));
    if (k === "0") return handled(() => ws.viewport.fit());
    if (k === "'") return handled(() => Status.toggleGrid(ws));
    // Ctrl+V falls through to the paste event so system images arrive.
    return;
  }
  if (ev.altKey && k === "n") return handled(() => ed.addFrame(!!ev.shiftKey));
  if (ev.shiftKey && k === "i") return handled(() => ed.invertSelection());
  if (ev.shiftKey && k === "s") return handled(() => ed.updateSettings({ mirrorX: !ed.settings.mirrorX }));
  if (ev.shiftKey && k === "n") return handled(() => ed.addLayer());
  if (ev.key === "Alt" && !ev.repeat) {
    if (["pencil", "eraser", "fill", "shape"].includes(ed.tool)) return handled(() => ed.holdTool("picker"));
    return;
  }
  if (ev.key === " " && !ev.repeat) return handled(() => ed.holdTool("hand"));
  if (ev.key === " ") return handled(() => {});
  const tool = TOOLS.find((x) => x.key.toLowerCase() === k);
  if (tool && !ev.shiftKey && !ev.altKey) return handled(() => AiTool.pickTool(ws, tool.id));
  const hostTool = ws.hostTools.find((x) => x.key?.toLowerCase() === k);
  if (hostTool && !ev.shiftKey && !ev.altKey) return handled(() => ws.callHost(() => hostTool.select()));
  // P opens Generate while it shows (Use AI off frees P).
  if (k === "p" && AiTool.aiKey(ws) && AiTool.aiVisible(ws) && !ev.shiftKey && !ev.altKey) return handled(() => AiTool.openAi(ws, true));
  if (ev.shiftKey && k === "u") return handled(() => {
    ed.setTool("shape");
    ed.updateSettings({ shapeKind: ed.settings.shapeKind === "ellipse" ? "rect" : "ellipse" });
  });
  if (k === "l") return handled(() => {
    ed.setTool("shape");
    ed.updateSettings({ shapeKind: "line" });
  });
  if (k === "w") return handled(() => {
    ed.setTool("select");
    ed.updateSettings({ selectMode: "wand" });
  });
  if (k === "h") return handled(() => ed.setTool("hand"));
  if (k === "x") return handled(() => ed.swapColors());
  if (k === "[" || k === "]") {
    return handled(() => {
      const d = k === "]" ? 1 : -1;
      if (ed.tool === "eraser") ed.updateSettings({ eraserSize: ed.settings.eraserSize + d });
      else ed.updateSettings({ size: ed.settings.size + d });
    });
  }
  if (k === "+" || k === "=" || k === "-" || k === "_") return handled(() => {
    ws.viewport.zoomStep(k === "+" || k === "=" ? 1 : -1);
    if (!ws.kbdCursor) ws.viewport.refreshPointerHover();
    Status.announceZoom(ws);
  });
  if (k === "0") return handled(() => (ws.viewport.fit(), Status.announceZoom(ws)));
  if (k === "1") return handled(() => (ws.viewport.actualSize(), Status.announceZoom(ws)));
  if (k === ",") return handled(() => ed.stepFrame(-1));
  if (k === ".") return handled(() => ed.stepFrame(1));
  // Keyboard crosshair: arrows move it over the canvas, Enter applies the tool.
  // The keyboard crosshair drives built-in tools only: never while a host tool owns the canvas or during playback.
  const paintTool = ed.hostTool === null && !ed.playing && ["pencil", "eraser", "fill", "picker", "shape", "select"].includes(ed.tool);
  // Rectangle shapes and selections take two Enter presses: anchor, then finish.
  const twoStep = ed.tool === "shape" || (ed.tool === "select" && ed.settings.selectMode === "rect");
  const onCanvas = ws.root.activeElement === ws.els.canvas;
  if (ev.key === "Enter" && onCanvas && paintTool && !ws.kbdCursor && !ed.floating) {
    // The first Enter shows the crosshair (at the center) rather than doing nothing.
    return handled(() => {
      const x = ed.doc.width >> 1;
      const y = ed.doc.height >> 1;
      useKeyboardCursor(ws);
      ed.setHover({ x, y });
      ws.announce(ws.t("keys.crosshair", { x, y }));
    });
  }
  if (ev.key === "Enter" && onCanvas && paintTool && ws.kbdCursor && ed.hover && !ed.floating) {
    return handled(() => {
      const h = ed.hover!;
      const p = { x: h.x + 0.5, y: h.y + 0.5, button: 0, shift: ev.shiftKey, alt: false, ctrl: false };
      let refused = false;
      const off = ed.events.on("refused", () => { refused = true; });
      try {
        if (twoStep) {
          if (!ed.stroking) ed.pointerDown(p); // first endpoint
          else ed.pointerUp(p); // second endpoint
        } else {
          ed.pointerDown(p);
          ed.pointerUp(p);
        }
      } finally {
        off();
      }
      if (refused || (ed.tool === "shape" && ed.paintRejected)) return;
      ws.announce(twoStep && ed.stroking ? ws.t("keys.start", { x: h.x, y: h.y })
        : ed.tool === "select" ? (ed.selection ? ws.t("keys.selected", { width: ed.selection.bounds?.w ?? "", height: ed.selection.bounds?.h ?? "" }) : ws.t("keys.nothingSelected"))
        : ws.t("keys.applied", { x: h.x, y: h.y }));
    });
  }
  if (ev.key === "Enter") {
    if (ed.floating) return handled(() => void ed.placeFloating());
    if (ed.doc.frames.length > 1) return handled(() => FramesPanel.togglePlay(ws));
    return;
  }
  if (ev.key === "Escape") {
    if (ed.stroking) return handled(() => ed.cancelStroke());
    if (ed.floating) return handled(() => ed.cancelFloating());
    if (ed.selection) return handled(() => ed.deselect());
    if (ws.zen.peek.size) return handled(() => Zen.closeZenPeek(ws));
    if (ws.zenMode) return handled(() => ws.setZenMode(false));
    return;
  }
  if (ev.key === "Delete" || ev.key === "Backspace") return handled(() => ed.deleteSelection());
  if (ev.key.startsWith("Arrow") && onCanvas && paintTool && (!ed.selection || (twoStep && ed.stroking))) {
    return handled(() => {
      const step = ev.shiftKey ? 8 : 1;
      const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[ev.key as "ArrowLeft"]!;
      const doc = ed.doc;
      const cur = ws.kbdCursor && ed.hover ? ed.hover : { x: Math.floor(doc.width / 2), y: Math.floor(doc.height / 2) };
      const x = Math.max(0, Math.min(doc.width - 1, cur.x + (ws.kbdCursor ? d[0]! : 0)));
      const y = Math.max(0, Math.min(doc.height - 1, cur.y + (ws.kbdCursor ? d[1]! : 0)));
      useKeyboardCursor(ws);
      ed.setHover({ x, y });
      if (ed.stroking && twoStep) ed.pointerMove({ x: x + 0.5, y: y + 0.5, button: 0, shift: ev.shiftKey, alt: false, ctrl: false });
      if (ed.tool !== "shape" || !ed.paintRejected) ws.announce(`${x}, ${y}`);
    });
  }
  if (ev.key.startsWith("Arrow") && (ed.selection || ed.tool === "move")) {
    const step = ev.shiftKey ? 8 : 1;
    const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[ev.key as "ArrowLeft"]!;
    return handled(() => ed.nudge(d[0]!, d[1]!));
  }
  // Focus mode hides all chrome. (Not on Tab: that would trap keyboard users.)
  if (k === "f" && !ev.shiftKey && !ev.altKey && ws.app.dataset.chrome !== "none") return handled(() => ws.setZenMode(!ws.zenMode));
  if (k === "o" && !ev.shiftKey && !ev.altKey && !ws.viewport.hasDisplay) return handled(() => ed.setOnionSkin(!ed.onionSkin));
  if (ev.key === "?" || (ev.shiftKey && k === "/")) return handled(() => LazyDialogs.openShortcuts(ws));
}

/**
 * The Animate panel: keyed frame tiles, playback, frame menu and frame timing.
 */
import { keyed } from "../index.js";
import { clear, h, setAttr, setProp, setText, toggleClass } from "./dom.js";
import { icon } from "./icons.js";
import type { MenuItem } from "./menu.js";
import { KeyedList, type KeyedRow } from "./keyed.js";
import type { FrameTile } from "./workspace-shared.js";
import * as Dialogs from "./dialogs.js";
import * as Popovers from "./popovers.js";
import type { Workspace } from "./workspace.js";
import * as Thumbnails from "./thumbnails.js";

export function presentTimeline(ws: Workspace, open: boolean): void {
  const hasContext = !ws.els.timelineControls.hidden;
  setProp(ws.els.frames, "hidden", !open && !hasContext);
  toggleClass(ws.els.frames, "context-only", !open && hasContext);
}

export function revealFrame(ws: Workspace, tile = ws.els.frameList.querySelector<HTMLElement>(".frame-current")): void {
  const list = ws.els.frameList;
  if (!tile || !list.clientWidth) return;
  const track = list.getBoundingClientRect();
  const frame = tile.getBoundingClientRect();
  if (frame.left < track.left || frame.right > track.right + 1) {
    list.scrollLeft += (frame.left + frame.right - track.left - track.right) / 2;
  }
}

export function renderFrames(ws: Workspace): void {
  const ed = ws.editor;
  const doc = ed.doc;
  const e = ws.els;
  // With host clips the filmstrip shows the active clip's positions in order: a repeated source frame
  // has a tile per position, and each tile edits that source frame. With clips but none active, none.
  const clipped = ed.clips !== null;
  const clip = ed.activeClip;
  // Long host clips can repeat thousands of positions. Resolve both numbers in
  // the accessible name once per frame, using the current order on every render.
  const positions = clip?.occurrences ?? [];
  const numbers = positions.length >= 64 && doc.frames.length <= positions.length * 4
    ? new Map<string, { frame: number; first: number }>()
    : null;
  if (numbers) {
    doc.frames.forEach(({ id }, i) => {
      if (!numbers.has(id)) numbers.set(id, { frame: i + 1, first: -1 });
    });
  }
  const tiles: FrameTile[] = clipped
    ? positions.flatMap((o, i, all): FrameTile[] => {
        const entry = numbers?.get(o.frameId);
        if (numbers ? !entry : !doc.frame(o.frameId)) return [];
        if (entry && entry.first < 0) entry.first = i;
        const first = entry?.first ?? all.findIndex((x) => x.frameId === o.frameId);
        const label = o.label ?? String(i + 1);
        // One sentence for each form, so another language orders its parts its own way.
        const name = ws.t(o.label ? (first < i ? "frames.clipTileLabeledRepeat" : "frames.clipTileLabeled") : first < i ? "frames.clipTileRepeat" : "frames.clipTile", {
          clip: clip!.name, position: i + 1, total: all.length, label: o.label, frame: entry?.frame ?? doc.frameIndex(o.frameId) + 1, first: first + 1,
        });
        return [{ id: o.frameId, occ: i, label, name, repeat: first < i }];
      })
    : doc.frames.map((f, i) => ({ id: f.id, occ: null, label: String(i + 1), name: ws.t("frames.tile", { number: i + 1 }), repeat: false }));
  const isCurrent = (t: { id: string; occ: number | null }) => (t.occ !== null ? t.occ === ed.activeOccurrence : t.id === ed.activeFrameId);
  const noClip = clipped && !clip;
  setProp(e.clipName, "hidden", !clipped || !e.timelineControls.hidden);
  setText(e.clipName, clipped ? (clip?.name ?? ws.t("frames.noClip")) : "");
  setAttr(e.frameList, "aria-label", clipped ? (clip ? ws.t("frames.clipFrames", { clip: clip.name }) : ws.t("frames.noClip")) : ws.t("frames.list"));
  // Previous and Next are panel actions: their own sync (every render) disables them for "No clip".
  setProp(e.playBtn, "disabled", noClip);
  const active = doc.frame(ed.activeFrameId);
  if (active && ws.root.activeElement !== e.frameDuration) setProp(e.frameDuration, "value", String(active.duration));
  // Every tile is built from these: a change rebuilds them all (the document event clears the key).
  const key = JSON.stringify([clipped, doc.width, doc.height, doc.can("frames")]);
  const hadFocus = !!ws.root.activeElement && e.frameList.contains(ws.root.activeElement);
  let list = ws.frameTiles;
  if (key !== ws.lastFramesKey || !list) {
    ws.lastFramesKey = key;
    ws.lastTilesKey = "";
    list?.reset();
    clear(e.frameList);
    list = ws.frameTiles = new KeyedList(e.frameList, (t) => `${t.occ ?? ""}:${t.id}`, (t) => frameTile(ws, t, isCurrent(t)));
  }
  const tilesKey = JSON.stringify(tiles);
  const moved = tilesKey !== ws.lastTilesKey;
  if (moved) {
    ws.lastTilesKey = tilesKey;
    const created = new Set(list.update(tiles));
    // A new tile's thumbnail is blank: paint it. Tiles that stay keep theirs.
    for (const t of tiles) if (created.has(`${t.occ ?? ""}:${t.id}`)) ws.staleFrameThumbs.ids.add(t.id);
    if (created.size) Thumbnails.queueThumbs(ws);
  }
  // The selection: patch tiles in place.
  for (const t of e.frameList.querySelectorAll<HTMLElement>(".frame")) {
    const on = isCurrent({ id: t.dataset.id!, occ: t.dataset.occ !== undefined ? Number(t.dataset.occ) : null });
    if (t.classList.contains("frame-current") === on) continue;
    t.classList.toggle("frame-current", on);
    t.setAttribute("aria-selected", String(on));
    t.tabIndex = on ? 0 : -1;
    if (on) {
      revealFrame(ws, t);
      if (e.frameList.contains(ws.root.activeElement)) t.focus({ preventScroll: true });
    }
  }
  if (!moved) return;
  revealFrame(ws);
  // The focused tile went with its frame: focus stays in the strip, on the current tile.
  if (hadFocus && !e.frameList.contains(ws.root.activeElement)) e.frameList.querySelector<HTMLElement>(".frame-current")?.focus();
}

/** One filmstrip tile: a frame, or a position of the active clip. */
export function frameTile(ws: Workspace, tile: FrameTile, current: boolean): KeyedRow<FrameTile> {
  const ed = ws.editor;
  const doc = ed.doc;
  const c = h("canvas", { class: "artwork-checker", width: Math.min(doc.width, 64), height: Math.min(doc.height, 64), "data-frame": tile.id });
  const label = h("span", {}, tile.label);
  const btn = h(
    "button",
    {
      type: "button",
      class: `frame${current ? " frame-current" : ""}${tile.repeat ? " frame-repeat" : ""}`,
      role: "option",
      "aria-selected": String(current),
      tabindex: current ? 0 : -1,
      "aria-label": tile.name,
      "data-id": tile.id,
      ...(tile.occ !== null ? { "data-occ": String(tile.occ) } : {}),
      onclick: () => (tile.occ !== null ? ed.selectOccurrence(tile.occ) : ed.setActiveFrame(tile.id)),
      draggable: String(tile.occ === null && doc.can("frames")),
    },
    c,
    h("span", { class: "num" }, label),
  );
  let index = 0;
  // Reordering is for the document's own frames; a clip's order is the host's.
  if (tile.occ === null && doc.can("frames")) {
    btn.addEventListener("dragstart", (ev) => ev.dataTransfer?.setData("text/x-frame", tile.id));
    btn.addEventListener("dragover", (ev) => {
      if ([...(ev.dataTransfer?.types ?? [])].includes("text/x-frame")) ev.preventDefault();
    });
    btn.addEventListener("drop", (ev) => {
      const id = ev.dataTransfer?.getData("text/x-frame");
      if (id) ws.attempt(() => doc.moveFrame(id, index));
    });
  }
  return {
    node: btn,
    update: (next, i) => {
      index = i;
      setAttr(btn, "aria-label", next.name);
      setText(label, next.label);
      toggleClass(btn, "frame-repeat", next.repeat);
    },
  };
}

export function togglePlay(ws: Workspace): void {
  if (ws.playing) return stopPlay(ws);
  const ed = ws.editor;
  // The document's frames, or the active host clip's positions (nothing with clips but none active).
  let seq = ed.playSequence();
  if (seq.length < 2) return;
  ed.commitFloating();
  ws.els.playBtn.innerHTML = icon("pause");
  ws.els.playBtn.setAttribute("aria-label", ws.t("frames.pause"));
  // Deadline-based: each step is due at a cumulative time; overdue steps are skipped so playback keeps
  // real time even when a frame paints slowly. The cursor is a position in the sequence, so a frame a
  // clip repeats plays at each of its positions.
  let i = ed.playStart(seq);
  ed.setPlayFrame(seq[i]!.frameId, seq[i]!.occurrence);
  let due = performance.now() + seq[i]!.duration;
  const tick = () => {
    seq = ed.playSequence();
    if (seq.length < 2) return stopPlay(ws);
    if (i >= seq.length) i = 0;
    const now = performance.now();
    let guard = 0;
    while (now >= due && guard++ < seq.length * 4) {
      i = (i + 1) % seq.length;
      due += seq[i]!.duration;
    }
    if (guard >= seq.length * 4) due = now + seq[i]!.duration;
    ed.setPlayFrame(seq[i]!.frameId, seq[i]!.occurrence);
    ws.playing = window.setTimeout(tick, Math.max(4, due - performance.now()));
  };
  ws.playing = window.setTimeout(tick, Math.max(4, due - performance.now()));
  ws.viewport.setPlaying(true);
  ws.announce(ws.t("frames.playing"));
}

/** Stops playback. `keepShown` (standalone only) leaves the timeline on the frame that was showing. */
export function stopPlay(ws: Workspace, keepShown = true): void {
  if (!ws.playing) return;
  clearTimeout(ws.playing);
  ws.playing = 0;
  const ed = ws.editor;
  const shown = ed.playFrameId;
  ed.setPlayFrame(null);
  // Standalone: the timeline stays on the frame playback stopped at. Host
  // sessions keep the edit target where it was (pause reviews, then restores).
  if (keepShown && shown && !ed.doc.host) ed.setActiveFrame(shown);
  ws.viewport.setPlaying(false);
  ws.announce(ws.t("frames.stopped"));
  ws.els.playBtn.innerHTML = icon("play");
  ws.els.playBtn.setAttribute("aria-label", ws.t("frames.play"));
}

export function animatePanelItems(ws: Workspace, overflowOnly = false): MenuItem[] {
  const ed = ws.editor;
  const doc = ed.doc;
  const { previousFrame, nextFrame, onion, newFrame, duplicateFrame, deleteFrame } = ws.panelActions;
  const groups: MenuItem[][] = [
    [
      ...(!overflowOnly ? [{
        label: ws.t(ed.playing ? "frames.menu.pause" : "frames.menu.play"), icon: ed.playing ? "pause" as const : "play" as const,
        disabled: !ed.playing && ed.playSequence().length < 2, run: () => togglePlay(ws),
      }] : []),
      ...previousFrame.items(overflowOnly), ...nextFrame.items(overflowOnly),
    ],
    onion.items(overflowOnly),
    [
      ...(!overflowOnly ? newFrame.items() : []), ...duplicateFrame.items(overflowOnly),
      ...(doc.can("timing") && (!overflowOnly || !ws.els.frameDuration.getClientRects().length)
        ? [{ label: ws.t("frames.menu.duration"), icon: "duration" as const, run: () => openDurationDialog(ws) }] : []),
    ],
    doc.can("frames") ? [
      { label: ws.t("frames.menu.earlier"), icon: "prev" as const, disabled: doc.frameIndex(ed.activeFrameId) <= 0, run: () => doc.moveFrame(ed.activeFrameId, doc.frameIndex(ed.activeFrameId) - 1) },
      { label: ws.t("frames.menu.later"), icon: "next" as const, disabled: doc.frameIndex(ed.activeFrameId) >= doc.frames.length - 1, run: () => doc.moveFrame(ed.activeFrameId, doc.frameIndex(ed.activeFrameId) + 1) },
    ] : [],
    deleteFrame.items(overflowOnly),
  ];
  return groups.filter((group) => group.length).flatMap((group, index) => index ? ["sep" as const, ...group] : group);
}

export function frameMenuItems(ws: Workspace): MenuItem[] {
  return animatePanelItems(ws, true);
}

export function frameMenuLabels(ws: Workspace, items = frameMenuItems(ws)): string {
  return items.map((item) => typeof item === "string" ? item : "label" in item ? item.label : item.note).join("|");
}

export function openFrameMenu(ws: Workspace, anchor: HTMLElement): void {
  const items = frameMenuItems(ws);
  if (!items.length) return;
  ws.openFrameMenuLabels = frameMenuLabels(ws, items);
  Popovers.menu(ws, anchor, items, "above");
}

export function openDurationDialog(ws: Workspace): void {
  const f = ws.editor.doc.frame(ws.editor.activeFrameId);
  if (!f) return;
  const input = h("input", { type: "number", min: 10, max: 10000, step: 10, value: f.duration, "aria-label": ws.l("frames.duration.field") });
  Dialogs.dialog(ws, ws.l("frames.duration.title"), h("div", { class: "row" }, h("span", {}, ws.l("frames.duration.label")), input, h("span", { class: "muted" }, "ms")), [
    { label: ws.l("frames.cancel"), run: () => {} },
    { label: ws.l("frames.duration.set"), primary: true, run: () => setFrameDuration(ws, f.id, input.value) },
  ]);
}

export function setFrameDuration(ws: Workspace, id: string, value: string): void {
  const ms = Number(value);
  if (!Number.isFinite(ms) || ms < 10 || ms > 10000) throw keyed(new Error("Enter a duration from 10 to 10000 ms."), "frames.duration.range", { min: 10, max: 10000 });
  ws.editor.doc.setFrameDuration(id, ms);
}

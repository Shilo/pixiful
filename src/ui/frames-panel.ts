/**
 * The Animate panel: keyed frame tiles, playback, frame menu and frame timing.
 */
import { keyed } from "../index.js";
import type { PixelDocument } from "../core/index.js";
import type { ClipOccurrence } from "../editor/editor.js";
import { h, setAttr, setProp, setText, toggleClass } from "./dom.js";
import { icon } from "./icons.js";
import type { MenuItem } from "./menu.js";
import { KeyedList, type KeyedRow } from "./keyed.js";
import * as Dialogs from "./dialogs.js";
import * as Popovers from "./popovers.js";
import type { Workspace } from "./workspace.js";
import * as Thumbnails from "./thumbnails.js";

export function presentTimeline(ws: Workspace, open: boolean): void {
  const hasContext = !ws.els.timelineControls.hidden;
  setProp(ws.els.frames, "hidden", !open && !hasContext);
  toggleClass(ws.els.frames, "context-only", !open && hasContext);
}

export function revealFrame(ws: Workspace, tile = ws.filmstrip?.current): void {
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
  const clipped = ed.clips !== null;
  const clip = ed.activeClip;
  const noClip = clipped && !clip;
  setProp(e.clipName, "hidden", !clipped || !e.timelineControls.hidden);
  setText(e.clipName, clipped ? (clip?.name ?? ws.t("frames.noClip")) : "");
  setAttr(e.frameList, "aria-label", clipped ? (clip ? ws.t("frames.clipFrames", { clip: clip.name }) : ws.t("frames.noClip")) : ws.t("frames.list"));
  // Previous and Next are panel actions: their own sync (every render) disables them for "No clip".
  setProp(e.playBtn, "disabled", noClip);
  const active = doc.frame(ed.activeFrameId);
  if (active && ws.root.activeElement !== e.frameDuration) setProp(e.frameDuration, "value", String(active.duration));
  (ws.filmstrip ??= new Filmstrip(ws)).render();
}

interface Tile {
  id: string;
  occ: number | null;
  label: string;
  repeat: boolean;
  frame: number;
  first: number;
  customLabel?: string;
}

const tileKey = (id: string, occurrence: number | null) => `${occurrence ?? ""}:${id}`;

function samePositions(a: readonly ClipOccurrence[] | null, b: readonly ClipOccurrence[] | null): boolean {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  // Timing and alternate artwork do not change a tile's source, label or key.
  for (let i = 0; i < a.length; i++) {
    const old = a[i];
    const next = b[i];
    if (old?.frameId !== next?.frameId || old?.label !== next?.label) return false;
  }
  return true;
}

/** Rows and labels have separate inputs. Stepping only changes the current row. */
export class Filmstrip {
  current: HTMLElement | null = null;
  private playing: HTMLElement | null = null;
  private tabStop: HTMLElement | null = null;
  private readonly rows: KeyedList<Tile>;
  private doc: PixelDocument | null = null;
  private width = 0;
  private height = 0;
  private editable = false;
  private clipped = false;
  private framesDirty = true;
  private frameIds: string[] = [];
  private positions: readonly ClipOccurrence[] | null = null;
  private tiles: Tile[] = [];
  private name: string | undefined;
  private locale: string | null = null;

  constructor(private readonly ws: Workspace) {
    this.rows = new KeyedList(ws.els.frameList, (t) => tileKey(t.id, t.occ), (t) => {
      ws.staleFrameThumbs.ids.add(t.id);
      return frameTile(ws, t);
    });
    ws.els.frameList.addEventListener("keydown", (ev) => this.moveFocus(ev));
  }

  invalidateFrames(): void {
    this.framesDirty = true;
  }

  invalidateNames(): void {
    this.locale = null;
  }

  render(): void {
    const { ws } = this;
    const ed = ws.editor;
    const { doc, activeClip } = ed;
    const list = ws.els.frameList;
    const hadFocus = list.contains(ws.root.activeElement);
    const clipped = ed.clips !== null;
    const editable = doc.can("frames");
    const reset = doc !== this.doc || doc.width !== this.width || doc.height !== this.height ||
      editable !== this.editable || clipped !== this.clipped;
    if (reset) {
      this.doc = doc;
      this.width = doc.width;
      this.height = doc.height;
      this.editable = editable;
      this.clipped = clipped;
      this.rows.reset();
    }
    const framesChanged = (reset || this.framesDirty) &&
      (doc.frames.length !== this.frameIds.length || doc.frames.some((frame, i) => frame.id !== this.frameIds[i]));
    if (framesChanged) this.frameIds = doc.frames.map((frame) => frame.id);
    this.framesDirty = false;
    const positions = activeClip?.occurrences ?? null;
    const changed = reset || framesChanged || !samePositions(positions, this.positions);
    this.positions = positions;
    if (changed) {
      this.tiles = this.buildTiles();
      if (this.rows.update(this.tiles).length) Thumbnails.queueThumbs(ws);
    }
    const name = activeClip?.name;
    const namesChanged = changed || name !== this.name || ws.locale !== this.locale;
    if (namesChanged) {
      this.name = name;
      this.locale = ws.locale;
      // Rows are already in order. A rename or locale change only touches their accessible names.
      let node = list.firstElementChild;
      for (const tile of this.tiles) {
        setAttr(node!, "aria-label", this.tileName(tile));
        node = node!.nextElementSibling;
      }
    }

    const next = this.findTile(ed.activeFrameId, ed.activeOccurrence);
    const selectionChanged = this.current !== next;
    if (selectionChanged) {
      if (this.current) {
        toggleClass(this.current, "frame-current", false);
        setAttr(this.current, "aria-selected", "false");
      }
      this.current = next;
      if (next) {
        toggleClass(next, "frame-current", true);
        setAttr(next, "aria-selected", "true");
      }
      this.setTabStop(next);
    } else if (changed && !list.contains(this.tabStop)) this.setTabStop(next);
    if (changed) this.syncPlayback(ed.displayFrameId);
    if (selectionChanged || namesChanged) revealFrame(ws, next);
    // Keep the roving focus when its row survives. When it leaves or the selection moves, follow selection.
    if (hadFocus) {
      if (!list.contains(ws.root.activeElement)) next?.focus();
      else if (selectionChanged) next?.focus({ preventScroll: true });
    }
  }

  syncPlayback(id: string): void {
    const ed = this.ws.editor;
    const next = ed.playing ? this.findTile(id, ed.playOccurrence) : null;
    if (next === this.playing) return;
    if (this.playing) toggleClass(this.playing, "frame-playing", false);
    this.playing = next;
    if (next) toggleClass(next, "frame-playing", true);
  }

  private findTile(id: string, occurrence: number | null): HTMLElement | null {
    if (!this.clipped) return this.rows.get(tileKey(id, null));
    const position = occurrence === null ? undefined : this.positions?.[occurrence];
    return position ? this.rows.get(tileKey(position.frameId, occurrence)) : null;
  }

  private setTabStop(next: HTMLElement | null): void {
    if (this.tabStop === next) return;
    if (this.tabStop) setProp(this.tabStop, "tabIndex", -1);
    this.tabStop = next;
    if (next) setProp(next, "tabIndex", 0);
  }

  private moveFocus(ev: KeyboardEvent): void {
    const list = this.ws.els.frameList;
    const focused = this.ws.root.activeElement;
    if (focused?.parentElement !== list) return;
    let next: Element | null;
    switch (ev.key) {
      case "ArrowLeft": case "ArrowUp": next = focused.previousElementSibling; break;
      case "ArrowRight": case "ArrowDown": next = focused.nextElementSibling; break;
      case "Home": next = list.firstElementChild; break;
      case "End": next = list.lastElementChild; break;
      default: return;
    }
    ev.preventDefault();
    ev.stopPropagation();
    const target = (next ?? focused) as HTMLElement;
    this.setTabStop(target);
    target.focus();
  }

  private buildTiles(): Tile[] {
    const { frameIds, positions } = this;
    if (!this.clipped) return frameIds.map((id, i) => ({ id, occ: null, label: String(i + 1), repeat: false, frame: i + 1, first: 0 }));
    if (!positions) return []; // Clips set, none active.
    // Long clips can repeat thousands of positions. Resolve both numbers once per source frame.
    const numbers = positions.length >= 64 && frameIds.length <= positions.length * 4
      ? new Map(frameIds.map((id, i) => [id, i + 1]))
      : null;
    const firsts = new Map<string, number>();
    const tiles: Tile[] = [];
    positions.forEach(({ frameId: id, label }, i) => {
      const frame = numbers ? numbers.get(id) : frameIds.indexOf(id) + 1;
      if (!frame) return;
      const position = i + 1;
      const first = firsts.get(id) ?? position;
      if (first === position) firsts.set(id, first);
      tiles.push({ id, occ: i, label: label ?? String(position), repeat: first < position, frame, first, customLabel: label });
    });
    return tiles;
  }

  private tileName(tile: Tile): string {
    const t = this.ws.t;
    if (tile.occ === null) return t("frames.tile", { number: tile.frame });
    // One sentence for each form, so another language orders its parts its own way.
    const key = tile.customLabel
      ? tile.repeat ? "frames.clipTileLabeledRepeat" : "frames.clipTileLabeled"
      : tile.repeat ? "frames.clipTileRepeat" : "frames.clipTile";
    return t(key, {
      clip: this.name, position: tile.occ + 1, total: this.positions!.length,
      label: tile.customLabel, frame: tile.frame, first: tile.first,
    });
  }
}

/** One filmstrip tile: a frame, or a position of the active clip. */
function frameTile(ws: Workspace, tile: Tile): KeyedRow<Tile> {
  const ed = ws.editor;
  const doc = ed.doc;
  const c = h("canvas", { class: "artwork-checker", width: Math.min(doc.width, 64), height: Math.min(doc.height, 64), "data-frame": tile.id });
  const label = h("span", {}, tile.label);
  const btn = h(
    "button",
    {
      type: "button",
      class: "frame",
      role: "option",
      "aria-selected": "false",
      tabindex: -1,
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

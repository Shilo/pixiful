/**
 * Synthetic host fixture for the controller probe: two animation frames and a
 * standing reference frame; a protected body-like context layer between a
 * movable back/front pair with different native bounds and offsets. All pixels
 * are generated here.
 */
import { Editor } from "../../src/editor/editor.js";
import { PixelDocument } from "../../src/core/index.js";
import { HostController, type ControllerHost } from "../../src/host/controller.js";
import type { Viewport } from "../../src/ui/viewport.js";
import type { HostToolEntry } from "../../src/ui/workspace.js";
import type { HostEditorEvent, HostSessionInput } from "../../src/host/types.js";
import { fixedStructure } from "../../src/core/session.js";

export const W = 20;
export const H = 14;

/** Straight RGBA helpers. */
export const SHADE = [51, 102, 204, 255] as const; // the source shade the display recolours
export const VARIANT = [204, 51, 102, 255] as const; // its recoloured variant
export const BODY = [120, 90, 60, 255] as const;
export const HALF = [10, 200, 30, 128] as const; // translucent

export function rgbaBlock(w: number, h: number, fill: (x: number, y: number) => readonly number[] | null): Uint8ClampedArray {
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = fill(x, y);
    if (c) out.set(c, (y * w + x) * 4);
  }
  return out;
}

/** Back part: 5×5 at (2, 5), a translucent row; identical in both walk frames (distinct cels). Rows 0 and 4 are empty. */
export const backData = () => rgbaBlock(5, 5, (x, y) => (x === 4 ? null : y === 1 ? HALF : y === 2 || y === 3 ? SHADE : null));
/** Front part: 4×6 at (13, 3) with an opaque pixel on its native right edge (x = 3). Rows 0 and 5 are empty. */
export const frontData = () => rgbaBlock(4, 6, (x, y) => (x === 3 && y === 2 ? [255, 255, 255, 255] : x === 1 && y >= 1 && y <= 4 ? SHADE : null));
/** Body context: 7×10 at (6, 2). */
export const bodyData = () => rgbaBlock(7, 10, (x, y) => (x > 0 && x < 6 ? BODY : null));

export function sessionInput(extra: Partial<HostSessionInput> = {}): HostSessionInput {
  return {
    width: W,
    height: H,
    title: "Probe",
    layers: [{ key: "back", name: "Back part" }, { key: "body", name: "Body" }, { key: "front", name: "Front part" }],
    frames: [{ key: "walk-1", duration: 120 }, { key: "walk-2", duration: 120 }, { key: "standing" }],
    cels: [
      { layer: "back", frame: "walk-1", x: 2, y: 5, width: 5, height: 5, data: backData() },
      { layer: "back", frame: "walk-2", x: 2, y: 5, width: 5, height: 5, data: backData() },
      { layer: "body", frame: "walk-1", x: 6, y: 2, width: 7, height: 10, data: bodyData() },
      { layer: "body", frame: "walk-2", x: 6, y: 2, width: 7, height: 10, data: bodyData() },
      { layer: "body", frame: "standing", x: 6, y: 2, width: 7, height: 10, data: bodyData() },
      { layer: "front", frame: "walk-1", x: 13, y: 3, width: 4, height: 6, data: frontData() },
      { layer: "front", frame: "walk-2", x: 13, y: 3, width: 4, height: 6, data: frontData() },
    ],
    drafts: { guides: [{ id: "hip", name: "Hip", x: 9.5, y: 7.5 }, { id: "hand", name: "Hand", x: 14.25, y: 5 }] },
    target: { layer: "front", frame: "walk-1" },
    ...extra,
  };
}

/** Viewport stand-in for DOM-free tests (zoom 8, no pan). */
export class FakeViewport {
  constructor(private readonly editor: Editor) {}
  zoom = 8;
  dpr = 1;
  panX = 0;
  panY = 0;
  onViewChange: (() => void) | null = null;
  onHostError: ((e: unknown) => void) | null = null;
  displayed: unknown = null;
  interaction: unknown = null;
  gestureActive = false;
  cancelled: string[] = [];
  get cssZoom() {
    return this.zoom / this.dpr;
  }
  toDoc(x: number, y: number) {
    return { x: (x - this.panX) / this.zoom, y: (y - this.panY) / this.zoom };
  }
  toClient(x: number, y: number) {
    return { x: this.panX + x * this.zoom, y: this.panY + y * this.zoom };
  }
  getView() {
    return { zoom: this.zoom, panX: this.panX, panY: this.panY, dpr: this.dpr, userAdjusted: true };
  }
  setView(v: { zoom: number; panX: number; panY: number }) {
    this.zoom = v.zoom;
    this.panX = v.panX;
    this.panY = v.panY;
  }
  fit() {
    this.zoom = 8;
    this.panX = this.panY = 0;
  }
  setDisplay(d: unknown) {
    this.displayed = d;
  }
  cancelRasterGesture() {
    this.editor.cancelStroke();
  }
  invalidate() {}
  request() {}
  addOverlay() {
    return () => {};
  }
  setInteraction(b: unknown) {
    this.interaction = b;
  }
  cancelHostGesture(reason: string) {
    if (this.gestureActive) this.cancelled.push(reason);
    this.gestureActive = false;
  }
}

export function harness() {
  const editor = new Editor(new PixelDocument({ width: 8, height: 8 }));
  const viewport = new FakeViewport(editor);
  let playing = false;
  /** Playback position (the workspace's timer is replaced by `advance()`). */
  let cursor = 0;
  const hostTools: { entries: HostToolEntry[] } = { entries: [] };
  const host: ControllerHost = {
    editor,
    viewport: viewport as unknown as Viewport,
    adoptDocument: (doc) => editor.setDocument(doc),
    setTool: (t) => {
      if (!editor.setTool(t as never)) throw new Error("refused");
    },
    undoAnnounced: () => editor.undo(),
    redoAnnounced: () => editor.redo(),
    togglePlay: () => {
      const seq = editor.playSequence();
      if (seq.length < 2) return;
      playing = true;
      cursor = editor.playStart(seq);
      editor.setPlayFrame(seq[cursor]!.frameId, seq[cursor]!.occurrence);
    },
    stopPlay: () => {
      playing = false;
      editor.setPlayFrame(null);
    },
    get isPlaying() {
      return playing;
    },
    historyOptions: () => ({ maxBytes: 64 * 1024 * 1024 }),
    announce: () => {},
    setHostSaveControl: () => {},
    setHostSaveState: () => {},
    setHostTools: (t) => void (hostTools.entries = t),
    setHostChrome: () => {},
    reservedKey: (k) => "abcdefghilmnosuvwxyz".includes(k.toLowerCase()),
  };
  const ctl = new HostController(host);
  const events: HostEditorEvent[] = [];
  ctl.subscribe((e) => events.push(e));
  /** One playback step, as the workspace's timer takes it. */
  const advance = () => {
    const seq = editor.playSequence();
    if (!playing || !seq.length) return;
    cursor = (cursor + 1) % seq.length;
    editor.setPlayFrame(seq[cursor]!.frameId, seq[cursor]!.occurrence);
  };
  return { editor, viewport, ctl, events, hostTools, advance, flush: () => new Promise<void>((r) => setTimeout(r, 0)) };
}

/** Policy for the fixture: fixed structure, body and the standing frame are display-only context, front/back move together. */
export function probePolicy(ids: { readonly layers: Readonly<Record<string, string>>; readonly frames: Readonly<Record<string, string>> }) {
  const front = ids.layers.front!;
  const back = ids.layers.back!;
  return fixedStructure({
    tools: ["pencil", "eraser", "picker", "move"],
    writable: (a) => (a.layerId === ids.layers.body ? "The body is reference context." : a.frameId === ids.frames.standing ? "The standing reference is protected." : true),
    moveGroup: (a) => (a.layerId === front || a.layerId === back ? [{ layerId: front, frameId: a.frameId }, { layerId: back, frameId: a.frameId }] : []),
  });
}

/** Simple generic compositor: source layers over each other, SHADE recoloured to VARIANT, one front pixel occluded by the body colour. */
export function composeDisplay(ctl: HostController, frameId: string): Uint8ClampedArray {
  const st = ctl.getState();
  const out = new Uint8ClampedArray(st.width * st.height * 4);
  for (const l of st.layers) {
    const cel = ctl.readCel({ layerId: l.id, frameId });
    if (!cel) continue;
    for (let y = 0; y < cel.height; y++) for (let x = 0; x < cel.width; x++) {
      const i = (y * cel.width + x) * 4;
      if (cel.data[i + 3] === 0) continue;
      const o = ((cel.y + y) * st.width + cel.x + x) * 4;
      let px = [...cel.data.subarray(i, i + 4)];
      if (px.join() === SHADE.join()) px = [...VARIANT];
      out.set(px, o);
    }
  }
  // Occlusion: the body covers the front part's pixel at document (14, 7).
  out.set(BODY, (7 * st.width + 14) * 4);
  return out;
}

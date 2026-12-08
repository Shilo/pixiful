/**
 * Pointer, wheel and pinch input on the top `.stage canvas`, plus the host interaction lifecycle.
 * Turns events into document coordinates through the façade's `toDoc` and routes them to the
 * editor, the view model or the bound host interaction. Draws nothing.
 */
import type { Editor, PointerInput } from "../../editor/editor.js";
import { nearestLevel, type ViewModel } from "./view-model.js";

/** A pointer sample in both coordinate spaces (see the host API types for the public shape). */
export interface ViewportSample {
  documentX: number;
  documentY: number;
  clientX: number;
  clientY: number;
  pointerId: number;
  pointerType: string;
  button: number;
  buttons: number;
  pressure: number;
  shiftKey: boolean;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  timeStamp: number;
}

export interface ViewportGesture {
  update(samples: readonly ViewportSample[]): void;
  commit(sample: ViewportSample): void;
  cancel(reason: string): void;
}

/** A host interaction bound to the viewport (the controller supplies `begin`/`hover` wrappers). */
export interface ViewportInteractionBinding {
  begin(sample: ViewportSample): ViewportGesture | undefined;
  hover?(sample: ViewportSample | null): void;
  cursor?: string;
}

/** What the input router needs from the `Viewport` façade. */
export interface InputOwner {
  readonly canvas: HTMLCanvasElement;
  readonly view: ViewModel;
  request(): void;
  /** Reports a view change to listeners (`onViewChange`). */
  reportView(): void;
  fit(): void;
  setZoom(z: number, ax?: number, ay?: number): void;
  zoomStep(dir: 1 | -1, ax?: number, ay?: number): void;
  panBy(dx: number, dy: number): void;
  /** `rect`: the canvas's client rect, when the caller has already read it. */
  toDoc(clientX: number, clientY: number, rect?: DOMRectReadOnly): { x: number; y: number };
  readonly onMultiTap: ((fingers: number) => void) | null;
  readonly onPlaybackTap: (() => void) | null;
  /** Asked on each primary press (mouse, pen or touch): true makes it inert. Panning and pinch still work. */
  readonly inertInput: (() => boolean) | null;
  readonly onHostError: ((err: unknown) => void) | null;
}

interface PendingTap {
  id: number;
  input: PointerInput;
  tool: "fill" | "picker";
  layerId: string;
  frameId: string;
}

export class ViewportInput {
  private pointers = new Map<number, { x: number; y: number; type: string; t: number; x0: number; y0: number }>();
  private hoverClient: { x: number; y: number } | null = null;
  /** True while a pen's eraser end (or eraser button) drives a temporary Eraser. */
  private penEraser = false;
  private panning: { x: number; y: number; px: number; py: number; middle: boolean; moved: boolean } | null = null;
  private middleClick: { x: number; y: number; time: number } | null = null;
  private pinch: { dist: number; zoom: number; cx: number; cy: number; sx: number; sy: number; active: boolean } | null = null;
  /**
   * A touch gesture with two or more fingers that has not moved yet: when every
   * finger lifts quickly it was a tap (two fingers undo, three redo, four toggle zen mode).
   */
  private multiTap: { fingers: number; start: number; moved: boolean } | null = null;
  private drawingPointer: number | null = null;
  /** Pointer type of the stroke in progress (a pen owns the canvas until it lifts). */
  private drawingType = "";
  /** A one-finger Fill or Eyedropper tap waits for pointer-up, so a second finger can still claim a pinch. */
  private pendingTap: PendingTap | null = null;
  private interaction: ViewportInteractionBinding | null = null;
  private hostGesture: { pointerId: number; gesture: ViewportGesture } | null = null;
  private pinchAccum = 0;
  private disposers: Array<() => void> = [];

  constructor(private readonly owner: InputOwner, private readonly editor: Editor) {
    this.bind();
  }

  /** Ends raster input before a host display or target change, including a deferred touch tap. */
  cancelRasterGesture(): void {
    this.pendingTap = null;
    this.drawingPointer = null;
    this.drawingType = "";
    this.editor.cancelStroke();
    if (this.penEraser) {
      this.penEraser = false;
      this.editor.releaseTool();
    }
  }

  /** Binds (or with null, unbinds) the active host interaction; any gesture in progress is cancelled. */
  setInteraction(binding: ViewportInteractionBinding | null, reason = "tool-change"): void {
    this.cancelHostGesture(reason);
    if (this.interaction?.hover) this.safe(() => this.interaction!.hover!(null));
    this.interaction = binding;
    this.owner.request();
  }

  get interactionCursor(): string | null {
    return this.interaction?.cursor ?? null;
  }

  get gestureActive(): boolean {
    return this.hostGesture !== null;
  }

  /** True while a pointer gesture is under way: a stroke, a host gesture, a pan or a pinch. */
  get busy(): boolean {
    return this.drawingPointer !== null || this.hostGesture !== null || this.panning !== null || this.pinch !== null;
  }

  /** Called once input is no longer `busy` after a pointer ends (the façade's deferred swaps). */
  onIdle: (() => void) | null = null;

  /**
   * Receives the document cell the pointer is predicted to reach by the next frame
   * (PointerEvent.getPredictedEvents), or null: the brush cursor and footprint preview only.
   * Painted pixels and `editor.hover` always use the real events.
   */
  onPredict: ((cell: { x: number; y: number } | null) => void) | null = null;
  private predicted: { x: number; y: number } | null = null;

  /**
   * Runs after the stroke's own work on every move, so it is kept short: only a brush cursor shows
   * the prediction (other tools skip the browser call), only the last predicted event is read, and
   * a prediction of the hovered cell counts as none.
   */
  private predict(e: PointerEvent | null): void {
    let next: { x: number; y: number } | null = null;
    const ed = this.editor;
    const last = e?.getPredictedEvents && e.pointerType !== "touch" && ed.brushCursor ? e.getPredictedEvents().at(-1) : null;
    if (last) {
      const p = this.toDoc(last.clientX, last.clientY);
      const h = ed.hover;
      next = { x: Math.floor(p.x), y: Math.floor(p.y) };
      if (h && next.x === h.x && next.y === h.y) next = null;
    }
    // Every prediction is passed on (it is dated: the cursor settles once they stop), clears once.
    if (!next && !this.predicted) return;
    this.predicted = next;
    this.onPredict?.(next);
  }

  /** Ends a host gesture in progress with `cancel(reason)`, exactly once. */
  cancelHostGesture(reason: string): void {
    const g = this.hostGesture;
    if (!g) return;
    this.hostGesture = null;
    try {
      const c = this.owner.canvas;
      if (c.hasPointerCapture?.(g.pointerId)) c.releasePointerCapture(g.pointerId);
    } catch {
      /* the pointer may already be gone */
    }
    this.safe(() => g.gesture.cancel(reason));
    this.owner.request();
  }

  clearMiddleClick(): void {
    this.middleClick = null;
  }

  /** A new document drops a deferred touch tap. */
  clearPendingTap(): void {
    this.pendingTap = null;
  }

  /** Reprojects the stationary pointer after a keyboard zoom changes the view. */
  refreshPointerHover(): void {
    const pointer = this.hoverClient;
    // A prediction was made under the old view: the cursor goes back to the real position.
    this.predict(null);
    if (pointer) this.editor.setHover(this.toDoc(pointer.x, pointer.y));
  }

  invalidatePendingTap(): void {
    const tap = this.pendingTap;
    if (!tap) return;
    const ed = this.editor;
    if (ed.playing || ed.stroking || ed.hostTool !== null || ed.tool !== tap.tool ||
        ed.activeLayerId !== tap.layerId || ed.activeFrameId !== tap.frameId) this.pendingTap = null;
  }

  destroy(): void {
    this.cancelHostGesture("teardown");
    this.interaction = null;
    for (const d of this.disposers) d();
    this.disposers = [];
  }

  private safe(fn: () => void): void {
    try {
      fn();
    } catch (err) {
      this.owner.onHostError?.(err);
    }
  }

  private sample(e: PointerEvent): ViewportSample {
    const p = this.toDoc(e.clientX, e.clientY);
    return {
      documentX: p.x,
      documentY: p.y,
      clientX: e.clientX,
      clientY: e.clientY,
      pointerId: e.pointerId,
      pointerType: e.pointerType,
      button: e.button,
      buttons: e.buttons,
      pressure: e.pressure,
      shiftKey: e.shiftKey,
      altKey: e.altKey,
      ctrlKey: e.ctrlKey,
      metaKey: e.metaKey,
      timeStamp: e.timeStamp,
    };
  }

  private input(e: PointerEvent | MouseEvent): PointerInput {
    const p = this.toDoc(e.clientX, e.clientY);
    return { x: p.x, y: p.y, button: e.button === 2 ? 2 : 0, shift: e.shiftKey, alt: e.altKey, ctrl: e.ctrlKey || e.metaKey };
  }

  /**
   * The canvas's client rect, read once per event handled here: a move converts each coalesced
   * sample, the prediction and the hover, and a read after the handler's own DOM writes (the
   * status coordinates) would force a layout. Outside a handler every call reads afresh.
   */
  private rect: DOMRectReadOnly | null = null;
  private handling = false;

  private canvasRect(): DOMRectReadOnly {
    if (!this.handling) return this.owner.canvas.getBoundingClientRect();
    return (this.rect ??= this.owner.canvas.getBoundingClientRect());
  }

  private toDoc(clientX: number, clientY: number): { x: number; y: number } {
    return this.owner.toDoc(clientX, clientY, this.canvasRect());
  }

  private bind(): void {
    const owner = this.owner;
    const view = owner.view;
    const c = owner.canvas;
    const on = <K extends keyof HTMLElementEventMap>(t: K, fn: (e: HTMLElementEventMap[K]) => void, opts?: AddEventListenerOptions) => {
      const listener = (e: Event) => {
        const outer = this.handling;
        this.handling = true;
        this.rect = null;
        try {
          fn(e as HTMLElementEventMap[K]);
        } finally {
          this.handling = outer;
          this.rect = null;
        }
      };
      c.addEventListener(t, listener, opts);
      this.disposers.push(() => c.removeEventListener(t, listener, opts));
    };

    on("contextmenu", (e) => e.preventDefault());
    on("auxclick", (e) => { if (e.button === 1) e.preventDefault(); });

    on("pointerdown", (e) => {
      c.focus({ preventScroll: true });
      if (e.button !== 1) this.middleClick = null;
      // Palm rejection: while a pen is drawing, touch contacts are ignored.
      if (e.pointerType === "touch" && this.drawingType === "pen") return;
      if (e.pointerType === "pen") {
        // A pen landing takes over from any resting palm or finger, including a host gesture.
        if (this.hostGesture && this.hostGesture.pointerId !== e.pointerId) this.cancelHostGesture("second-pointer");
        if (this.drawingPointer !== null && this.drawingType === "touch") this.editor.cancelStroke();
        if (this.drawingType === "touch") this.drawingPointer = null;
        this.pointers.clear();
        this.pinch = null;
        this.multiTap = null;
        this.pendingTap = null;
      }
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType, t: e.timeStamp, x0: e.clientX, y0: e.clientY });
      c.setPointerCapture(e.pointerId);
      const touches = [...this.pointers.values()].filter((q) => q.type === "touch");
      if (this.pointers.size > 1) this.pendingTap = null;
      if (e.pointerType === "touch" && touches.length === 2 && this.pointers.size === 2) {
        // Second finger: abandon any stroke or one-finger pan and start pinch-zoom (only ever from two touches).
        this.panning = null;
        this.cancelHostGesture("pinch");
        if (this.drawingPointer !== null) {
          this.editor.cancelStroke();
          this.drawingPointer = null;
        }
        const a = touches[0]!;
        const b = touches[1]!;
        const r = this.canvasRect();
        const cx = ((a.x + b.x) / 2 - r.left) * view.dpr;
        const cy = ((a.y + b.y) / 2 - r.top) * view.dpr;
        this.pinch = { dist: Math.hypot(a.x - b.x, a.y - b.y), zoom: view.zoom, cx, cy, sx: cx, sy: cy, active: false };
        // A tap is two fingers landing together. A second finger that joins a stroke already
        // under way only cancels that stroke (it must never also undo the one before it).
        const first = touches.find((q) => q !== this.pointers.get(e.pointerId)) ?? a;
        const together = e.timeStamp - first.t < 180 && Math.hypot(first.x - first.x0, first.y - first.y0) < 10;
        this.multiTap = together ? { fingers: 2, start: first.t, moved: false } : null;
        return;
      }
      if (this.pointers.size > 1) {
        // A third finger joins a two-finger tap (three fingers redo).
        if (e.pointerType === "touch" && this.multiTap && touches.length === this.pointers.size) this.multiTap.fingers = Math.max(this.multiTap.fingers, touches.length);
        // Never start a stroke or pan while more than one pointer is down; a second pointer ends a host gesture.
        this.cancelHostGesture("second-pointer");
        return;
      }
      if (e.button === 1 || this.editor.tool === "hand") {
        e.preventDefault();
        this.panning = { x: e.clientX, y: e.clientY, px: view.originX, py: view.originY, middle: e.button === 1, moved: false };
        return;
      }
      // A held canvas (AI results waiting) ignores primary input; the contact stays tracked so a pinch still works.
      if (owner.inertInput?.()) return;
      // During playback a touch pauses; it never paints or starts a host gesture.
      if (this.editor.playing) {
        this.pointers.delete(e.pointerId);
        owner.onPlaybackTap?.();
        return;
      }
      if (this.interaction && this.editor.hostTool !== null) {
        // The host tool owns primary input; a declined pointer stays inert (never falls through to Pencil).
        if (e.button !== 0) return;
        const binding = this.interaction;
        const ed = this.editor;
        const context = (): string => `${ed.doc.sessionId}|${ed.activeLayerId}/${ed.activeFrameId}|${ed.playing}`;
        const before = context();
        let gesture: ViewportGesture | undefined;
        this.safe(() => (gesture = binding.begin(this.sample(e)) ?? undefined));
        const claimed = gesture as ViewportGesture | undefined;
        if (claimed && (this.interaction !== binding || ed.hostTool === null)) {
          // The tool was removed or replaced inside begin(): the gesture ends here, once.
          this.safe(() => claimed.cancel("tool-change"));
        } else if (claimed && context() !== before) {
          // The document, target or playback changed inside begin(): the gesture belongs to the old context.
          this.safe(() => claimed.cancel(ed.doc.sessionId !== before.split("|")[0] ? "document" : ed.playing ? "playback" : "target-change"));
        } else if (claimed) this.hostGesture = { pointerId: e.pointerId, gesture: claimed };
        // A declined contact stays tracked (inert), so a second finger can still start a pinch.
        owner.request();
        return;
      }
      // A pen's eraser end (button 5 / buttons bit 32) erases for this stroke only.
      const eraserEnd = e.pointerType === "pen" && (e.button === 5 || (e.buttons & 32) !== 0);
      if (e.button !== 0 && e.button !== 2 && !eraserEnd) return;
      if (eraserEnd && this.editor.tool !== "eraser") {
        this.penEraser = this.editor.holdTool("eraser");
      }
      const ed = this.editor;
      if (e.pointerType === "touch" && (ed.tool === "fill" || ed.tool === "picker")) {
        this.pendingTap = { id: e.pointerId, input: this.input(e), tool: ed.tool, layerId: ed.activeLayerId, frameId: ed.activeFrameId };
        return;
      }
      this.drawingPointer = e.pointerId;
      this.drawingType = e.pointerType;
      try {
        this.editor.pointerDown(this.input(e));
      } catch (err) {
        this.drawingPointer = null;
        this.drawingType = "";
        if (this.penEraser) {
          // The stroke never started: the pen's temporary eraser goes back too.
          this.penEraser = false;
          this.editor.releaseTool();
        }
        this.editor.events.emit("notice", { message: err instanceof Error ? err.message : String(err), tone: "error" });
      }
    });

    on("pointermove", (e) => {
      this.hoverClient = e.pointerType === "touch" ? null : { x: e.clientX, y: e.clientY };
      // Pans, pinches and host gestures show no brush cursor: no prediction either.
      if (this.pinch || this.panning || this.hostGesture || (this.interaction && this.editor.hostTool !== null)) this.predict(null);
      const tracked = this.pointers.get(e.pointerId);
      if (tracked) {
        tracked.x = e.clientX;
        tracked.y = e.clientY;
      }
      if (this.pinch && this.pointers.size >= 2) {
        const [a, b] = [...this.pointers.values()].filter((q) => q.type === "touch");
        if (!a || !b) return;
        const r = this.canvasRect();
        const cx = ((a.x + b.x) / 2 - r.left) * view.dpr;
        const cy = ((a.y + b.y) / 2 - r.top) * view.dpr;
        if (!this.pinch.active) {
          // Resting fingers wobble: the view moves only once the gesture clearly has (so a tap stays a tap).
          const slop = 8 * view.dpr;
          const spread = Math.abs(Math.hypot(a.x - b.x, a.y - b.y) - this.pinch.dist) * view.dpr;
          if (Math.hypot(cx - this.pinch.sx, cy - this.pinch.sy) < slop && spread < slop) return;
          this.pinch.active = true;
          if (this.multiTap) this.multiTap.moved = true;
          this.pinch.cx = cx;
          this.pinch.cy = cy;
        }
        owner.panBy(cx - this.pinch.cx, cy - this.pinch.cy);
        this.pinch.cx = cx;
        this.pinch.cy = cy;
        // A two-finger pan keeps the scale (a fit may sit between levels) until the fingers spread or close.
        const ratio = Math.hypot(a.x - b.x, a.y - b.y) / this.pinch.dist;
        let target = Math.abs(Math.log(ratio)) < 0.05 ? this.pinch.zoom : nearestLevel(this.pinch.zoom * ratio);
        // Snapping from a fit between levels never zooms against the fingers.
        if ((ratio < 1 && target > this.pinch.zoom) || (ratio > 1 && target < this.pinch.zoom)) target = this.pinch.zoom;
        if (target !== view.zoom) owner.setZoom(target, cx, cy);
        return;
      }
      if (this.panning) {
        const pan = this.panning;
        if (pan.middle && !pan.moved && Math.hypot(e.clientX - pan.x, e.clientY - pan.y) < 1) return;
        pan.moved = true;
        this.middleClick = null;
        view.panTo(pan.px + (e.clientX - pan.x) * view.dpr, pan.py + (e.clientY - pan.y) * view.dpr);
        return;
      }
      if (this.hostGesture && this.hostGesture.pointerId === e.pointerId) {
        const g = this.hostGesture.gesture;
        const events = typeof e.getCoalescedEvents === "function" ? e.getCoalescedEvents() : [];
        const samples = (events.length ? events : [e]).map((ce) => this.sample(ce));
        this.safe(() => g.update(samples));
        owner.request();
        return;
      }
      if (this.interaction && this.editor.hostTool !== null && !this.hostGesture) {
        const binding = this.interaction;
        if (binding.hover) this.safe(() => binding.hover!(this.sample(e)));
        this.editor.setHover(this.toDoc(e.clientX, e.clientY));
        return;
      }
      if (this.drawingPointer === e.pointerId) {
        // Coalesced events keep fast strokes gap-free and accurate.
        const events = typeof e.getCoalescedEvents === "function" ? e.getCoalescedEvents() : [];
        for (const ce of events.length ? events : [e]) this.editor.pointerMove(this.input(ce));
        this.predict(e);
      } else if (this.drawingPointer === null) {
        this.editor.setHover(this.toDoc(e.clientX, e.clientY));
        this.predict(e);
      } else {
        this.editor.setHover(this.toDoc(e.clientX, e.clientY));
      }
    });

    const end = (e: PointerEvent, cancel: boolean, reason = "pointercancel") => {
      const hg = this.hostGesture;
      if (hg && hg.pointerId === e.pointerId) {
        this.pointers.delete(e.pointerId);
        this.hostGesture = null; // exactly one terminal callback
        if (cancel) this.safe(() => hg.gesture.cancel(reason));
        else this.safe(() => hg.gesture.commit(this.sample(e)));
        owner.request();
        return;
      }
      if (!this.pointers.has(e.pointerId) && this.drawingPointer !== e.pointerId) return; // an ignored contact
      this.pointers.delete(e.pointerId);
      this.invalidatePendingTap();
      const tap = this.pendingTap;
      if (tap && tap.id === e.pointerId) {
        this.pendingTap = null;
        if (!cancel) {
          try {
            this.editor.pointerDown(tap.input);
            this.editor.pointerUp(tap.input);
          } catch (err) {
            this.editor.events.emit("notice", { message: err instanceof Error ? err.message : String(err), tone: "error" });
          }
        }
      }
      if (this.pointers.size < 2) this.pinch = null;
      const tapGesture = this.multiTap;
      if (tapGesture && this.pointers.size === 0) {
        this.multiTap = null;
        if (!cancel && !tapGesture.moved && e.timeStamp - tapGesture.start < 400) owner.onMultiTap?.(tapGesture.fingers);
      } else if (tapGesture && cancel) this.multiTap = null;
      if (this.panning && this.pointers.size === 0) {
        const pan = this.panning;
        this.panning = null;
        const click = pan.middle && !pan.moved && !cancel &&
          Math.hypot(e.clientX - pan.x, e.clientY - pan.y) < 1;
        const previous = this.middleClick;
        this.middleClick = click ? { x: e.clientX, y: e.clientY, time: e.timeStamp } : null;
        if (click && previous && e.timeStamp - previous.time <= 400 &&
            Math.hypot(e.clientX - previous.x, e.clientY - previous.y) < 6) {
          this.middleClick = null;
          owner.fit();
        } else owner.reportView();
      }
      if (this.drawingPointer === e.pointerId) {
        this.drawingPointer = null;
        this.drawingType = "";
        if (cancel) this.editor.cancelStroke();
        else this.editor.pointerUp(this.input(e));
        if (this.penEraser) {
          this.penEraser = false;
          this.editor.releaseTool();
        }
      }
    };
    const ended = (e: PointerEvent, cancel: boolean, reason?: string) => {
      end(e, cancel, reason);
      // The cursor rests where the pointer really is once it stops.
      this.predict(null);
      if (!this.busy) this.onIdle?.();
    };
    on("pointerup", (e) => ended(e, false));
    on("pointercancel", (e) => ended(e, true));
    on("lostpointercapture", (e) => {
      // Any contact still tracked here ended without a pointerup (after a normal pointerup it is already gone).
      // Left in place, it would count as a finger that is down and block the next stroke.
      if (this.drawingPointer === e.pointerId || this.hostGesture?.pointerId === e.pointerId || this.pointers.has(e.pointerId)) ended(e, true, "capture-lost");
    });
    on("pointerleave", () => {
      this.hoverClient = null;
      this.predict(null);
      if (this.drawingPointer === null) this.editor.setHover(null);
      if (!this.hostGesture && this.interaction?.hover) {
        const binding = this.interaction;
        this.safe(() => binding.hover!(null));
      }
    });

    on(
      "wheel",
      (e) => {
        e.preventDefault();
        // A Safari pinch already zooms through its gesture events (should a ctrl+wheel come too).
        if (e.ctrlKey && this.gestureZoom !== null) return;
        this.middleClick = null;
        const r = this.canvasRect();
        const ax = (e.clientX - r.left) * view.dpr;
        const ay = (e.clientY - r.top) * view.dpr;
        const lineMode = e.deltaMode === 1;
        const looksLikeMouseWheel = lineMode || (e.deltaX === 0 && Math.abs(e.deltaY) >= 50 && Number.isInteger(e.deltaY));
        if (e.ctrlKey && !lineMode && !looksLikeMouseWheel) {
          // Trackpad pinch: accumulate and step through crisp levels.
          this.pinchAccum += -e.deltaY;
          if (Math.abs(this.pinchAccum) > 12) {
            owner.zoomStep(this.pinchAccum > 0 ? 1 : -1, ax, ay);
            this.pinchAccum = 0;
          }
        } else if (looksLikeMouseWheel || e.ctrlKey) {
          owner.zoomStep(e.deltaY < 0 ? 1 : -1, ax, ay);
        } else {
          // Trackpad two-finger scroll pans.
          owner.panBy(-(e.shiftKey ? e.deltaY : e.deltaX) * view.dpr, -(e.shiftKey ? 0 : e.deltaY) * view.dpr);
        }
        this.predict(null);
        this.editor.setHover(this.toDoc(e.clientX, e.clientY));
      },
      { passive: false },
    );

    // Safari reports a trackpad pinch as gesture events, not as ctrl+wheel, and zooms the page
    // unless they are prevented. A touch pinch also sends them (iOS, iPadOS), but its fingers are
    // tracked as pointers and zoom above, so a gesture with pointers down only blocks page zoom.
    type Gesture = UIEvent & { scale: number; clientX?: number; clientY?: number };
    const gesture = (type: string, fn: (e: Gesture) => void) =>
      on(type as "wheel", (e) => {
        e.preventDefault();
        fn(e as unknown as Gesture);
      });
    gesture("gesturestart", () => (this.gestureZoom = this.pointers.size ? null : view.zoom));
    gesture("gesturechange", (e) => {
      const from = this.gestureZoom;
      if (from === null || !(e.scale > 0)) return;
      let target = nearestLevel(from * e.scale);
      // Snapping from a fit between levels never zooms against the fingers.
      if ((e.scale < 1 && target > from) || (e.scale > 1 && target < from)) target = from;
      if (target === view.zoom) return;
      const r = this.canvasRect();
      const at = Number.isFinite(e.clientX) && Number.isFinite(e.clientY);
      owner.setZoom(target, at ? (e.clientX! - r.left) * view.dpr : undefined, at ? (e.clientY! - r.top) * view.dpr : undefined);
      this.predict(null);
    });
    gesture("gestureend", () => (this.gestureZoom = null));
  }

  /** The zoom when a Safari trackpad pinch began (null: none, or a touch pinch the pointers handle). */
  private gestureZoom: number | null = null;
}

// @ts-check
/**
 * Generic host example for the host controller and viewport extension API.
 * Plain JavaScript (type-checked with JSDoc), shared by the bundled TypeScript
 * example and the no-build static page.
 *
 * The host owns: a short toolbar, frame and layer pickers, a "Guides" tool
 * (named, draggable markers stored as host draft records, so they share the
 * editor's Undo), a preview presentation, playback, Undo/Redo and Save.
 * Every pixel is synthetic.
 */
import { createPixelEditor, EditRefusedError } from "@pixeldoll/editor";

/** @typedef {import("@pixeldoll/editor").HostEditorController} HostEditorController */
/** @typedef {import("@pixeldoll/editor").HostEditorState} HostEditorState */
/** @typedef {import("@pixeldoll/editor").HostSessionInput} HostSessionInput */
/** @typedef {import("@pixeldoll/editor").HostCelInput} HostCelInput */
/** @typedef {import("@pixeldoll/editor").ViewportInteraction} ViewportInteraction */
/** @typedef {import("@pixeldoll/editor").GestureContext} GestureContext */
/** @typedef {{ id: string; name: string; x: number; y: number }} Guide */

const STORAGE_KEY = "host-controller-example";
const SIZE = 32;
const SHIRT = [51, 102, 204, 255];
const TEAM = [46, 158, 107, 255];
const SKIN = [224, 160, 112, 255];
const SHADOW = [20, 30, 60, 110]; // translucent
const LAYERS = [
  { key: "back-arm", name: "Back arm" },
  { key: "body", name: "Body (reference)" },
  { key: "front-arm", name: "Front arm" },
];
const FRAMES = [
  { key: "walk-1", name: "Walk 1", duration: 140 },
  { key: "walk-2", name: "Walk 2", duration: 140 },
  { key: "walk-3", name: "Walk 3", duration: 140 },
  { key: "walk-4", name: "Walk 4", duration: 140 },
  { key: "standing", name: "Standing reference", duration: 400 },
];
/** @type {Guide[]} */
const DEFAULT_GUIDES = [
  { id: "shoulder", name: "Shoulder", x: 16, y: 10.5 },
  { id: "hip", name: "Hip", x: 16, y: 18.25 },
  { id: "hand", name: "Hand", x: 21.5, y: 19 },
  { id: "hand-back", name: "Back hand", x: 21.75, y: 19.25 },
];

/** @param {number} w @param {number} h @param {(x: number, y: number) => number[] | null} fill */
function block(w, h, fill) {
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = fill(x, y);
    if (c) out.set(c, (y * w + x) * 4);
  }
  return out;
}

/** Synthetic session: arms swing per frame inside fixed native boxes; the body is reference context. */
function syntheticSession() {
  /** @type {HostCelInput[]} */
  const cels = [];
  FRAMES.forEach((f, i) => {
    const swing = f.key === "standing" ? 0 : [0, 1, 2, 1][i] ?? 0;
    cels.push({ layer: "body", frame: f.key, x: 12, y: 4, width: 8, height: 24, data: block(8, 24, (x, y) => (y < 6 ? (x > 1 && x < 6 ? SKIN : null) : y < 16 ? (x > 0 && x < 7 ? SHIRT : null) : x === 1 || x === 2 || x === 5 || x === 6 ? SHIRT : null)) });
    cels.push({ layer: "back-arm", frame: f.key, x: 7, y: 9, width: 6, height: 13, data: block(6, 13, (x, y) => (x === 3 - (swing >> 1) && y > 1 && y < 10 ? SHIRT : x === 4 && y > 2 && y < 9 ? SHADOW : null)) });
    cels.push({ layer: "front-arm", frame: f.key, x: 19, y: 9, width: 6, height: 13, data: block(6, 13, (x, y) => (x === 1 + swing && y > 1 && y < 10 ? SHIRT : x === 1 + swing && y === 10 ? SKIN : null)) });
  });
  /** @type {HostSessionInput} */
  const input = {
    width: SIZE,
    height: SIZE,
    title: "Walker",
    layers: LAYERS,
    frames: FRAMES.map(({ key, duration }) => ({ key, duration })),
    cels,
    drafts: { guides: DEFAULT_GUIDES },
    target: { layer: "front-arm", frame: "walk-4" },
  };
  return input;
}

/** @param {Uint8ClampedArray} bytes */
function toBase64(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
/** @param {string} b64 */
function fromBase64(b64) {
  const s = atob(b64);
  const out = new Uint8ClampedArray(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

/** The saved draft from this browser, as a session description (or null). */
function savedSession() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw);
    const input = syntheticSession();
    input.cels = saved.cels.map((/** @type {any} */ c) => ({ ...c, data: fromBase64(c.data) }));
    input.drafts = saved.drafts;
    return input;
  } catch {
    return null;
  }
}

/**
 * Starts the example in `root` (a document or element containing the host markup).
 * @param {ParentNode} root
 */
export async function startHostExample(root) {
  /** @template {Element} T @param {string} sel @returns {T} */
  const $ = (sel) => /** @type {T} */ (root.querySelector(sel));
  /** @type {HTMLElement} */
  const status = $("#status");
  const say = (/** @type {string} */ text) => (status.textContent = text);

  const editor = await createPixelEditor($("#editor"), { chrome: "none", theme: "dark", title: "Walker" });
  const ctl = await editor.getController();
  const ids = ctl.load(savedSession() ?? syntheticSession());
  const A = (/** @type {string} */ layer, /** @type {string} */ frame) => ({ layerId: ids.layers[layer] ?? "", frameId: ids.frames[frame] ?? "" });
  const keyOfFrame = (/** @type {string} */ id) => Object.keys(ids.frames).find((k) => ids.frames[k] === id) ?? "";
  const keyOfLayer = (/** @type {string} */ id) => Object.keys(ids.layers).find((k) => ids.layers[k] === id) ?? "";

  ctl.setPolicy({
    // Layers, frames, timing, canvas size and the document are fixed; pixels follow `writable`.
    preset: "fixed-structure",
    tools: ["pencil", "eraser", "picker", "move"],
    writable: (a) => (a.layerId === ids.layers.body ? "The body is reference context. Pick an arm layer to draw." : a.frameId === ids.frames.standing ? "The standing reference pixels are protected; adjust guides instead." : true),
    // Both arms of a frame move together, as one Undo step.
    moveGroup: (a) => (a.layerId === ids.layers["body"] ? [] : [A("back-arm", keyOfFrame(a.frameId)), A("front-arm", keyOfFrame(a.frameId))]),
  });

  // ---------------------------------------------------------------- guides (host draft records)

  /** @returns {Guide[]} */
  const guides = () => /** @type {Guide[]} */ (ctl.getDraft("guides") ?? []);
  let selected = "hip";
  let guidesVisible = true;
  /** @type {{ id: string; x: number; y: number } | null} */
  let preview = null;
  /** @type {string | null} */
  let hovered = null;
  const snap = (/** @type {number} */ v) => Math.round(v * 4) / 4;

  /**
   * One reversible host edit per completed guide change. A drag passes the token from when it
   * began, so it is refused if anything changed the document meanwhile.
   * @param {string} id @param {number} x @param {number} y
   * @param {import("@pixeldoll/editor").SnapshotToken} [expected]
   */
  const setGuide = (id, x, y, expected) => {
    const g = guides().find((q) => q.id === id);
    if (!g) return;
    const nx = Math.max(0, Math.min(SIZE, snap(x)));
    const ny = Math.max(0, Math.min(SIZE, snap(y)));
    if (nx === g.x && ny === g.y) return;
    const r = ctl.execute({ type: "draft", label: `Move guide ${g.name}`, set: { guides: guides().map((q) => (q.id === id ? { ...q, x: nx, y: ny } : q)) } }, expected);
    if (!r.ok) say(r.reason.message);
  };

  /** Guides under a document point, nearest first; the hit radius is screen-space (14 CSS px). */
  const hitTest = (/** @type {{ x: number; y: number }} */ p, /** @type {number} */ zoom) => {
    const radius = 14 / zoom;
    return guides()
      .map((g) => ({ g, d: Math.hypot(g.x - p.x, g.y - p.y) }))
      .filter((h) => h.d <= radius)
      .sort((a, b) => a.d - b.d)
      .map((h) => h.g);
  };

  /** @type {ViewportInteraction} */
  const guideTool = {
    label: "Guides",
    cursor: "pointer",
    begin(sample, ctx) {
      const hits = hitTest(sample.document, ctx.zoom);
      if (!hits.length) return; // empty taps are inert
      // Overlapping guides: keep the selected one if it is under the pointer.
      const g = hits.find((h) => h.id === selected) ?? hits[0];
      if (!g) return;
      selected = g.id;
      renderInspector();
      const start = sample.document;
      const origin = { x: g.x, y: g.y };
      const startToken = ctl.getState().token; // the drag commits only onto the state it began from
      return {
        update(samples) {
          const s = samples[samples.length - 1];
          if (!s) return;
          preview = { id: g.id, x: snap(origin.x + s.document.x - start.x), y: snap(origin.y + s.document.y - start.y) };
          ctl.invalidateOverlays();
        },
        commit(s) {
          preview = null;
          setGuide(g.id, origin.x + s.document.x - start.x, origin.y + s.document.y - start.y, startToken);
          ctl.invalidateOverlays();
        },
        cancel(reason) {
          preview = null;
          ctl.invalidateOverlays();
          say(`Guide move cancelled (${reason}).`);
        },
      };
    },
    hover(sample, ctx) {
      const next = sample ? (hitTest(sample.document, ctx.zoom)[0]?.id ?? null) : null;
      if (next !== hovered) {
        hovered = next;
        ctl.invalidateOverlays();
      }
    },
    keydown(ev) {
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[ev.key];
      if (!d) return false;
      nudgeSelected(d[0] ?? 0, d[1] ?? 0, ev.shiftKey ? 1 : 0.25);
      return true;
    },
  };

  const nudgeSelected = (/** @type {number} */ dx, /** @type {number} */ dy, step = 0.25) => {
    const g = guides().find((q) => q.id === selected);
    if (g) setGuide(g.id, g.x + dx * step, g.y + dy * step);
  };

  ctl.addOverlay({
    render(o) {
      if (!guidesVisible) return;
      const { ctx, dpr } = o;
      ctx.font = `600 ${Math.round(11 * dpr)}px system-ui, sans-serif`;
      ctx.textBaseline = "middle";
      for (const g of guides()) {
        const pos = preview && preview.id === g.id ? preview : g;
        const p = o.documentToCanvas(pos);
        const r = (g.id === selected ? 7 : 5) * dpr;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r + 1.5 * dpr, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(0,0,0,0.75)";
        ctx.fill();
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fillStyle = g.id === selected ? "#ffd60a" : g.id === hovered ? "#ffffff" : "#64d2ff";
        ctx.fill();
        const label = g.name;
        const tw = ctx.measureText(label).width + 8 * dpr;
        const lx = p.x + r + 4 * dpr;
        ctx.fillStyle = "rgba(0,0,0,0.72)";
        ctx.fillRect(lx, p.y - 8 * dpr, tw, 16 * dpr);
        ctx.fillStyle = "#ffffff";
        ctx.fillText(label, lx + 4 * dpr, p.y);
      }
    },
  });

  // ---------------------------------------------------------------- preview presentation

  /** Simple generic compositor: visible layers over each other, shirt recoloured to the team colour. */
  const preview_ = {
    readOnlyMessage: "Preview is read-only. Switch to Source artwork to draw.",
    /** @param {string} frameId */
    render(frameId) {
      const st = ctl.getState();
      const out = new Uint8ClampedArray(st.width * st.height * 4);
      for (const l of st.layers) {
        if (!l.visible) continue;
        const cel = ctl.readCel({ layerId: l.id, frameId });
        if (!cel || cel.status !== "content") continue;
        for (let y = 0; y < cel.height; y++) for (let x = 0; x < cel.width; x++) {
          const i = (y * cel.width + x) * 4;
          const a = (cel.data[i + 3] ?? 0) / 255;
          if (!a) continue;
          const src = cel.data[i] === SHIRT[0] && cel.data[i + 1] === SHIRT[1] && cel.data[i + 2] === SHIRT[2] ? TEAM : [cel.data[i] ?? 0, cel.data[i + 1] ?? 0, cel.data[i + 2] ?? 0];
          const o = ((cel.y + y) * st.width + cel.x + x) * 4;
          const da = (out[o + 3] ?? 0) / 255;
          const oa = a + da * (1 - a);
          for (let c = 0; c < 3; c++) out[o + c] = Math.round(((src[c] ?? 0) * a + (out[o + c] ?? 0) * da * (1 - a)) / oa);
          out[o + 3] = Math.round(oa * 255);
        }
      }
      return { width: st.width, height: st.height, data: out };
    },
  };

  // ---------------------------------------------------------------- host UI

  /** @type {HTMLSelectElement} */
  const frameSel = $("#frame");
  /** @type {HTMLSelectElement} */
  const layerSel = $("#layer");
  for (const f of FRAMES) frameSel.append(new Option(f.name, f.key));
  for (const l of [...LAYERS].reverse()) layerSel.append(new Option(l.name, l.key));
  frameSel.addEventListener("change", () => ctl.setTarget(A(layerSel.value, frameSel.value)));
  layerSel.addEventListener("change", () => ctl.setTarget(A(layerSel.value, frameSel.value)));

  const toolButtons = /** @type {HTMLButtonElement[]} */ ([...root.querySelectorAll("[data-tool]")]);
  for (const b of toolButtons) {
    b.addEventListener("click", () => {
      const t = b.dataset.tool ?? "";
      if (t === "guides") ctl.setInteraction(guideTool);
      else {
        try {
          ctl.setTool(/** @type {any} */ (t));
        } catch (e) {
          if (e instanceof EditRefusedError) say(e.message);
          else throw e;
        }
      }
      render();
    });
  }

  /** @type {HTMLInputElement} */
  const showGuides = $("#show-guides");
  showGuides.addEventListener("change", () => {
    guidesVisible = showGuides.checked;
    ctl.invalidateOverlays();
  });

  /** @type {HTMLButtonElement} */
  const viewBtn = $("#presentation");
  viewBtn.addEventListener("click", () => {
    const showing = ctl.getState().presentation === "display";
    ctl.setDisplay(showing ? null : preview_);
    render();
  });

  /** @type {HTMLButtonElement} */
  const playBtn = $("#play");
  playBtn.addEventListener("click", () => (ctl.getState().playing ? ctl.pause() : ctl.play()));
  /** @type {HTMLButtonElement} */
  const undoBtn = $("#undo");
  /** @type {HTMLButtonElement} */
  const redoBtn = $("#redo");
  undoBtn.addEventListener("click", () => ctl.undo());
  redoBtn.addEventListener("click", () => ctl.redo());

  // Standing reference: park the frame/layer/view, visit the reference with the Guides tool, come back.
  /** @type {HTMLButtonElement} */
  const refBtn = $("#reference");
  /** @type {import("@pixeldoll/editor").ParkedView | null} */
  let parked = null;
  refBtn.addEventListener("click", () => {
    if (parked) {
      ctl.restoreView(parked);
      parked = null;
      ctl.setInteraction(null);
    } else {
      parked = ctl.saveView();
      ctl.setTarget(A("body", "standing"));
      ctl.setInteraction(guideTool);
    }
    render();
  });

  // Inspector: named selection and numeric entry invoke the same draft operation as dragging.
  /** @type {HTMLElement} */
  const list = $("#guide-list");
  /** @type {HTMLInputElement} */
  const gx = $("#guide-x");
  /** @type {HTMLInputElement} */
  const gy = $("#guide-y");
  const renderInspector = () => {
    list.replaceChildren(...guides().map((g) => {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = g.name;
      b.setAttribute("aria-pressed", String(g.id === selected));
      b.addEventListener("click", () => {
        selected = g.id;
        renderInspector();
        ctl.invalidateOverlays();
      });
      return b;
    }));
    const g = guides().find((q) => q.id === selected);
    $("#guide-name").textContent = g ? g.name : "None";
    if (g && root.ownerDocument?.activeElement !== gx) gx.value = String(g.x);
    if (g && root.ownerDocument?.activeElement !== gy) gy.value = String(g.y);
  };
  const fromInputs = () => setGuide(selected, Number(gx.value), Number(gy.value));
  gx.addEventListener("change", fromInputs);
  gy.addEventListener("change", fromInputs);
  for (const b of /** @type {HTMLButtonElement[]} */ ([...root.querySelectorAll("[data-nudge]")])) {
    b.addEventListener("click", () => {
      const [dx, dy] = (b.dataset.nudge ?? "0,0").split(",").map(Number);
      nudgeSelected(dx ?? 0, dy ?? 0);
    });
  }

  // Save: capture synchronously, persist asynchronously, acknowledge exactly what was captured.
  /** @type {HTMLButtonElement} */
  const saveBtn = $("#save");
  let saves = 0;
  /** Capture order of the newest save already written to storage: an older, slower save never overwrites it. */
  let written = 0;
  const save = async () => {
    const snap = ctl.capture();
    const n = ++saves;
    say("Saving…");
    try {
      await new Promise((r) => setTimeout(r, Number(saveBtn.dataset.delay ?? 150)));
      if (saveBtn.dataset.fail === "true") throw new Error("Storage is unavailable");
      // The durable write itself is ordered (in a real app, check the stored baseline inside the storage transaction).
      if (n < written) {
        say(`Save ${n} finished after a newer one; nothing changed.`);
        render();
        return;
      }
      written = n;
      const payload = {
        version: 1,
        cels: snap.cels.filter((c) => c.status !== "unallocated").map((c) => ({ layer: c.layerKey, frame: c.frameKey, x: c.x, y: c.y, width: c.width, height: c.height, data: toBase64(c.data) })),
        drafts: snap.drafts,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
      const ack = ctl.acknowledgeSaved(snap.token);
      if (ack.status === "saved") say(`Saved to this browser's local storage (save ${n})${ack.dirty ? "; newer changes are not saved yet" : ""}.`);
      else say(`Save ${n} finished after a newer one; nothing changed.`);
    } catch (e) {
      say(`Could not save: ${e instanceof Error ? e.message : String(e)}. Your work is still here.`);
    }
    render();
  };
  saveBtn.addEventListener("click", () => void save());
  /** @type {HTMLButtonElement} */
  const resetBtn = $("#reset");
  resetBtn.addEventListener("click", () => {
    localStorage.removeItem(STORAGE_KEY);
    location.reload();
  });

  function render() {
    const st = ctl.getState();
    frameSel.value = keyOfFrame(st.target.frameId);
    layerSel.value = keyOfLayer(st.target.layerId);
    for (const b of toolButtons) {
      const t = b.dataset.tool;
      b.setAttribute("aria-pressed", String(t === "guides" ? st.hostTool === "Guides" : st.hostTool === null && st.tool === t));
    }
    viewBtn.textContent = st.presentation === "display" ? "Show source artwork" : "Show preview";
    viewBtn.setAttribute("aria-pressed", String(st.presentation === "display"));
    playBtn.textContent = st.playing ? "Pause" : "Play";
    undoBtn.disabled = !st.canUndo;
    redoBtn.disabled = !st.canRedo;
    undoBtn.title = st.undoLabel ? `Undo ${st.undoLabel}` : "Undo";
    redoBtn.title = st.redoLabel ? `Redo ${st.redoLabel}` : "Redo";
    refBtn.textContent = parked ? "Back to frame" : "Edit standing reference";
    $("#scope").textContent = `${frameName(st.displayFrameId)}${st.playing ? " (playing)" : ""} · editing ${layerName(st.target.layerId)} in ${frameName(st.target.frameId)}${st.dirty ? " · unsaved" : ""}`;
    renderInspector();
  }
  const frameName = (/** @type {string} */ id) => FRAMES.find((f) => f.key === keyOfFrame(id))?.name ?? id;
  const layerName = (/** @type {string} */ id) => LAYERS.find((l) => l.key === keyOfLayer(id))?.name ?? id;

  ctl.subscribe((e) => {
    if (e.type === "refused") say(e.reason.message);
    if (e.type === "save-requested") void save(); // Ctrl/⌘+S inside the editor
    if (e.type === "commit") say(`${e.origin === "undo" ? "Undid" : e.origin === "redo" ? "Redid" : "Done:"} ${e.label}`);
    if (e.type !== "preview" && e.type !== "view") render();
  });
  render();
  say("Ready");
  return { editor, ctl, ids };
}

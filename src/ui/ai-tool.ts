/**
 * The Generate (AI) tool's hook-up in the workspace: whether AI is offered, the P shortcut, switching
 * to and from Generate, and the lazy import() of the AI surface (src/ui/ai/*) with the host it gets.
 * The surface's own code loads on first use; this module stays small and in the editor chunk.
 */
import type { ToolId } from "../editor/editor.js";
import type { AiEditorOption } from "../ai/types.js";
import type { AiSurface } from "./ai/ai-surface.js";
import { describeTip, follow, h, tip } from "./dom.js";
import { loadAiWords } from "./i18n.js";
import { icon } from "./icons.js";
import { Toast } from "./toast.js";
import { checkerStep, paintChecker } from "./transparency.js";
import { decodeImage, encodePng } from "../io/browser.js";
import { place as placeFree } from "./fit.js";
import { LAYERS_PANEL } from "./panels.js";
import { partsForChange } from "./render-plan.js";
import { AI_TOOL } from "./workspace-shared.js";
import * as Popovers from "./popovers.js";
import * as Layout from "./layout.js";
import { dialog } from "./dialogs.js";
import type { Workspace } from "./workspace.js";

/** The Generate tool's state in a workspace (ux-decision §4, §11). */
export class AiToolState {
  surface: AiSurface | null = null;
  loading: Promise<AiSurface> | null = null;
  /** The Generate tool is active (the editor's tool is then Select, in Box mode unless W chose Same color). */
  on = false;
  /** What the surface was last told by activate(). */
  was = false;
  /** The Generate tool is in the rail (with `ai`, unless Use AI is off on this device). */
  shown = false;
  /** Use AI is off on this device (saved): only Main › AI turns it back on; a host or key check never does. */
  off = false;
  /** The tool before Generate, for when it ends. */
  from: ToolId = "pencil";
  /** Layers AI's Keep added: they don't open the layers panel by themselves. */
  readonly quietLayers = new Set<string>();
}

/** The `ai` option; `ai: false` is the same as no option. */
export function aiOption(ws: Workspace): AiEditorOption | undefined {
  return (ws.opts as { ai?: AiEditorOption | false }).ai || undefined;
}

/**
 * The `ai` option is given and, in its object form, still lists a provider: a providers()
 * function may later return [] (or throw), which turns AI off. Re-read on every render.
 */
export function aiAvailable(ws: Workspace): boolean {
  const ai = aiOption(ws);
  if (!ai) return false;
  // The loader form: no providers, a load function.
  if (!ai.providers) return typeof ai.load === "function";
  try {
    return (typeof ai.providers === "function" ? ai.providers() : ai.providers).length > 0;
  } catch {
    return false;
  }
}

/** Some listed provider takes a key, so AI providers has something to set up (the loader form: yes until AI loads). */
export function aiKeyProviders(ws: Workspace): boolean {
  const ai = aiOption(ws);
  if (!ai?.providers) return !!ai && (ws.aiTool.surface?.keyed() ?? true);
  try {
    return (typeof ai.providers === "function" ? ai.providers() : ai.providers).some((d) => d.auth === "key");
  } catch {
    return false;
  }
}

/** The Generate tool is in the rail and its popover: shown, and a provider still listed (re-read on every render). */
export function aiVisible(ws: Workspace): boolean {
  return ws.aiTool.shown && aiAvailable(ws);
}

/** P while Generate shows, unless a host tool claims it (the host wins; ux-decision §4.2). */
export function aiKey(ws: Workspace): string | undefined {
  return ws.hostTools.some((t) => t.key?.toLowerCase() === "p") ? undefined : AI_TOOL.key;
}

const OFF_KEY = "pixiful-ai-off";

/** Use AI is saved per device; storage that is blocked or full keeps the choice for this page only. */
function saveOff(off: boolean): void {
  try {
    if (off) localStorage.setItem(OFF_KEY, "1");
    else localStorage.removeItem(OFF_KEY);
  } catch {
    /* kept for this page */
  }
}

/** With `ai`, the Generate tool shows from the start unless Use AI was turned off on this device. No provider code loads here. */
export function initAi(ws: Workspace): void {
  const st = ws.aiTool;
  try {
    st.off = !!aiOption(ws) && localStorage.getItem(OFF_KEY) === "1";
  } catch {
    st.off = false;
  }
  st.shown = !st.off;
}

/** Main › AI › Use AI: off hides the Generate tool and frees P on this device until it is turned on again. */
export function setUseAi(ws: Workspace, use: boolean): void {
  const st = ws.aiTool;
  if (st.off === !use) return;
  st.off = !use;
  saveOff(!use);
  if (!use) st.surface?.hidden();
  showAi(ws, use, false);
  if (use) return ws.notify(ws.t("menu.ai.on"));
  // One sentence with the menu path inside it, wherever the language puts it.
  const [before = "", after = ""] = ws.t("menu.ai.off", { path: "\n" }).split("\n");
  ws.notify([before, { path: [ws.t("menu.ai.path.mainMenu"), ws.t("menu.ai.path.ai"), ws.t("menu.ai.path.useAi")] }, after]);
}

/** Shows or hides the Generate tool; `select` also makes it the current tool. While Use AI is off, nothing shows it. */
function showAi(ws: Workspace, on: boolean, select: boolean): void {
  if (ws.destroyed) return;
  const st = ws.aiTool;
  if (on && st.off) return;
  st.shown = on;
  if (select) setAi(ws);
  else if (!on && st.on) {
    // Hidden: back to the tool used before Generate, not the Select it runs on.
    st.on = false;
    ws.editor.setTool(st.from);
  }
  ws.render();
  queueMicrotask(() => ws.layoutChrome());
}

function setAi(ws: Workspace): void {
  const st = ws.aiTool;
  if (!st.on) st.from = ws.editor.tool;
  st.on = ws.editor.setTool("select");
  ws.editor.updateSettings({ selectMode: "rect" });
  ws.queueRender();
}

/** The current tool, Generate included (it runs on top of Select). */
export function isTool(ws: Workspace, id: ToolId): boolean {
  return id === AI_TOOL.id ? ws.aiTool.on : !ws.aiTool.on && ws.editor.tool === id;
}

/** Chooses a tool from the rail, the tools popover or its letter: Generate opens AI, any other ends it. */
export function pickTool(ws: Workspace, id: ToolId): void {
  if (id === AI_TOOL.id) return openAi(ws);
  // setTool schedules the parts it changes. Leaving Generate also changes the rail and
  // options when the editor is already on Select and emits no event.
  if (ws.aiTool.on) {
    ws.aiTool.on = false;
    ws.queueRender(partsForChange("tool"));
  }
  ws.editor.setTool(id);
}

/**
 * Ends Generate once another tool is current; a held tool (Space, Alt) returns to it. Same color (W) keeps it:
 * a click then selects a color area, which Generate changes through its mask like a box. Tells the surface.
 */
export function syncAiTool(ws: Workspace): void {
  const st = ws.aiTool;
  const ed = ws.editor;
  if (st.on && !ed.isHolding && (ed.tool !== "select" || ed.hostTool !== null)) st.on = false;
  if (st.on !== st.was) st.surface?.activate(st.was = st.on);
}

/** Starts loading the surface's code, so the Generate tool opens without a wait. */
export function preloadAi(ws: Workspace): void {
  if (!aiVisible(ws) || ws.aiTool.surface) return;
  void import("./ai/ai-surface.js").catch(() => {});
  void loadAiWords(ws.i18n, ws.locale).catch(() => {});
}

/** Main › AI › AI providers: the key dialog, whether or not the tool shows. */
export function openProviders(ws: Workspace): void {
  void loadAi(ws).then((ai) => ai?.setup(undefined, "providers"));
}

/**
 * Main › AI › Generate…, P and the rail button: the Generate tool, its bar saying what is missing while no
 * provider is ready. The menu row also turns Use AI back on. P (`keyboard`) also focuses its field.
 */
export function openAi(ws: Workspace, keyboard = false): void {
  const st = ws.aiTool;
  if (st.off) setUseAi(ws, true);
  setAi(ws);
  void loadAi(ws).then((ai) => {
    if (!ai) return;
    st.was = !st.on; // activate() and the bar follow on the next render
    ws.lastOptionsKey = "";
    if (keyboard) ai.focus();
    ws.render();
  });
}

/** The surface, loaded once; a failed download is reported and tried again the next time. */
function loadAi(ws: Workspace): Promise<AiSurface | null> {
  const st = ws.aiTool;
  // An explicit host: the surface sees only these, and a rename here fails to compile.
  // The tool's words come with its code, in the language of the moment: neither ships inside the editor.
  st.loading ??= Promise.all([import("./ai/ai-surface.js"), loadAiWords(ws.i18n, ws.locale)]).then(([{ createAiSurface }]) => st.surface = createAiSurface({
    editor: ws.editor, viewport: ws.viewport, root: ws.root, app: ws.app, stage: ws.els.stage, feedback: ws.els.feedback, option: aiOption(ws)!,
    notify: (m, t) => ws.notify(m, t), announce: (m) => ws.announce(m),
    t: ws.t, l: ws.l, say: (v) => ws.say(v), field: (d, n) => ws.field(d, n), historyLabel: (label) => ws.historyLabel(label), locale: () => ws.locale, relocalizers: ws.relocalizers,
    dialog: (t, b, a, o) => dialog(ws, t, b, a, o), popover: (a, c, w) => Popovers.openPopover(ws, a, c, w), closePopover: () => Popovers.closePopover(ws),
    describe: (s) => s.querySelectorAll<HTMLElement>("[data-tip]").forEach(describeTip), render: () => { ws.lastOptionsKey = ""; ws.queueRender(); },
    layout: () => ws.layoutChrome(), beforeRefit: (f) => void (ws.beforeRefit = f), chromeFrame: () => ws.requestChromeFrame(), layoutFeedback: () => Layout.layoutFeedback(ws), crosshair: () => ws.kbdCursor,
    rail: () => ws.els.rail.querySelector<HTMLElement>(`[data-tool="${AI_TOOL.id}"]`), setShown: (on, select) => showAi(ws, on, select),
    quietLayer: (id) => void st.quietLayers.add(id), showLayers: () => ws.setPanelEnabled(LAYERS_PANEL.id, true), placeFree,
    kit: { h, follow, tip, icon, Toast, checkerStep, paintChecker, encodePng, decodeImage },
  }));
  return st.loading.then((ai) => {
    if (!ws.destroyed) return ai;
    ai.destroy();
    return null;
  }, (e) => {
    st.loading = null;
    ws.notify(ws.say(e), "error");
    return null;
  });
}

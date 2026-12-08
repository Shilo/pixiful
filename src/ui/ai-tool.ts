/**
 * The Generate (AI) tool's hook-up in the workspace: whether AI is offered, the P shortcut, switching
 * to and from Generate, and the lazy import() of the AI surface (src/ui/ai/*) with the host it gets.
 * The surface's own code loads on first use; this module stays small and in the editor chunk.
 */
import type { ToolId } from "../editor/editor.js";
import type { AiEditorOption } from "../ai/types.js";
import type { AiSurface } from "./ai/ai-surface.js";
import { describeTip, h, tip } from "./dom.js";
import { icon } from "./icons.js";
import { Toast } from "./toast.js";
import { checkerStep, paintChecker } from "./transparency.js";
import { decodeImage, encodePngExact } from "../io/browser.js";
import { place as placeFree } from "./fit.js";
import { LAYERS_PANEL } from "./panels.js";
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
  /** The Generate tool is in the rail: AI is ready (a host provider, a saved key, or setup succeeded). */
  shown = false;
  /** The tool before Generate, for Turn off AI. */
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

/** P, unless a host tool claims it (the host wins; ux-decision §4.2). */
export function aiKey(ws: Workspace): string | undefined {
  return ws.hostTools.some((t) => t.key?.toLowerCase() === "p") ? undefined : AI_TOOL.key;
}

/**
 * Shown at start only on the option's `ready` hint (either form); otherwise Main menu › Generate with AI
 * shows it once it finds a usable provider. Nothing is resolved or read from storage here.
 */
export function initAi(ws: Workspace): void {
  ws.aiTool.shown = !!aiOption(ws)?.ready;
}

/** Shows or hides the Generate tool; `select` also makes it the current tool. */
function showAi(ws: Workspace, on: boolean, select: boolean): void {
  if (ws.destroyed) return;
  const st = ws.aiTool;
  st.shown = on;
  if (select) setAi(ws);
  else if (!on && st.on) {
    // Turned off: back to the tool used before Generate, not the Select it runs on.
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
  ws.aiTool.on = false;
  ws.editor.setTool(id);
  ws.queueRender();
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

/** Starts loading the surface's code, so setup opens without a wait (the Main menu offers it). */
export function preloadAi(ws: Workspace): void {
  if (aiAvailable(ws) && !ws.aiTool.shown) void import("./ai/ai-surface.js").catch(() => {});
}

/** Main menu › Generate with AI…, P and the rail button: the Generate tool when AI is ready, else setup. P (`keyboard`) also focuses its field. */
export function openAi(ws: Workspace, keyboard = false): void {
  const st = ws.aiTool;
  if (st.shown) setAi(ws);
  // An explicit host: the surface sees only these, and a rename here fails to compile.
  st.loading ??= import("./ai/ai-surface.js").then(({ createAiSurface }) => st.surface = createAiSurface({
    editor: ws.editor, viewport: ws.viewport, root: ws.root, app: ws.app, stage: ws.els.stage, feedback: ws.els.feedback, option: aiOption(ws)!,
    notify: (m, t) => ws.notify(m, t), announce: (m) => ws.announce(m),
    dialog: (t, b, a, o) => dialog(ws, t, b, a, o), popover: (a, c, w) => Popovers.openPopover(ws, a, c, w), closePopover: () => Popovers.closePopover(ws),
    describe: (s) => s.querySelectorAll<HTMLElement>("[data-tip]").forEach(describeTip), render: () => { ws.lastOptionsKey = ""; ws.queueRender(); },
    layout: () => ws.layoutChrome(), beforeRefit: (f) => void (ws.beforeRefit = f), chromeFrame: () => ws.requestChromeFrame(), layoutFeedback: () => Layout.layoutFeedback(ws), crosshair: () => ws.kbdCursor,
    rail: () => ws.els.rail.querySelector<HTMLElement>(`[data-tool="${AI_TOOL.id}"]`), setShown: (on, select) => showAi(ws, on, select),
    quietLayer: (id) => void st.quietLayers.add(id), showLayers: () => ws.setPanelEnabled(LAYERS_PANEL.id, true), placeFree,
    kit: { h, tip, icon, Toast, checkerStep, paintChecker, encodePng: encodePngExact, decodeImage },
  }));
  void st.loading.then((ai) => {
    if (ws.destroyed) return ai.destroy();
    st.was = !st.on; // activate() and the bar follow on the next render
    ws.lastOptionsKey = "";
    if (!st.shown) ai.setup();
    else if (keyboard) ai.focus();
    ws.render();
  }, (e) => ws.notify(e instanceof Error ? e.message : String(e), "error"));
}

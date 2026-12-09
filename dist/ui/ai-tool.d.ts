/**
 * The Generate (AI) tool's hook-up in the workspace: whether AI is offered, the P shortcut, switching
 * to and from Generate, and the lazy import() of the AI surface (src/ui/ai/*) with the host it gets.
 * The surface's own code loads on first use; this module stays small and in the editor chunk.
 */
import type { ToolId } from "../editor/editor.js";
import type { AiEditorOption } from "../ai/types.js";
import type { AiSurface } from "./ai/ai-surface.js";
import type { Workspace } from "./workspace.js";
/** The Generate tool's state in a workspace (ux-decision §4, §11). */
export declare class AiToolState {
    surface: AiSurface | null;
    loading: Promise<AiSurface> | null;
    /** The Generate tool is active (the editor's tool is then Select, in Box mode unless W chose Same color). */
    on: boolean;
    /** What the surface was last told by activate(). */
    was: boolean;
    /** The Generate tool is in the rail (with `ai`, unless Use AI is off on this device). */
    shown: boolean;
    /** Use AI is off on this device (saved): only Main › AI turns it back on; a host or key check never does. */
    off: boolean;
    /** The tool before Generate, for when it ends. */
    from: ToolId;
    /** Layers AI's Keep added: they don't open the layers panel by themselves. */
    readonly quietLayers: Set<string>;
}
/** The `ai` option; `ai: false` is the same as no option. */
export declare function aiOption(ws: Workspace): AiEditorOption | undefined;
/**
 * The `ai` option is given and, in its object form, still lists a provider: a providers()
 * function may later return [] (or throw), which turns AI off. Re-read on every render.
 */
export declare function aiAvailable(ws: Workspace): boolean;
/** Some listed provider takes a key, so AI providers has something to set up (the loader form: yes until AI loads). */
export declare function aiKeyProviders(ws: Workspace): boolean;
/** The Generate tool is in the rail and its popover: shown, and a provider still listed (re-read on every render). */
export declare function aiVisible(ws: Workspace): boolean;
/** P while Generate shows, unless a host tool claims it (the host wins; ux-decision §4.2). */
export declare function aiKey(ws: Workspace): string | undefined;
/** With `ai`, the Generate tool shows from the start unless Use AI was turned off on this device. No provider code loads here. */
export declare function initAi(ws: Workspace): void;
/** Main › AI › Use AI: off hides the Generate tool and frees P on this device until it is turned on again. */
export declare function setUseAi(ws: Workspace, use: boolean): void;
/** The current tool, Generate included (it runs on top of Select). */
export declare function isTool(ws: Workspace, id: ToolId): boolean;
/** Chooses a tool from the rail, the tools popover or its letter: Generate opens AI, any other ends it. */
export declare function pickTool(ws: Workspace, id: ToolId): void;
/**
 * Ends Generate once another tool is current; a held tool (Space, Alt) returns to it. Same color (W) keeps it:
 * a click then selects a color area, which Generate changes through its mask like a box. Tells the surface.
 */
export declare function syncAiTool(ws: Workspace): void;
/** Starts loading the surface's code, so the Generate tool opens without a wait. */
export declare function preloadAi(ws: Workspace): void;
/** Main › AI › AI providers: the key dialog, whether or not the tool shows. */
export declare function openProviders(ws: Workspace): void;
/**
 * Main › AI › Generate…, P and the rail button: the Generate tool, its bar saying what is missing while no
 * provider is ready. The menu row also turns Use AI back on. P (`keyboard`) also focuses its field.
 */
export declare function openAi(ws: Workspace, keyboard?: boolean): void;

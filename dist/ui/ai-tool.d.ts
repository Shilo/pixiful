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
    /** The Generate tool is in the rail: AI is ready (a host provider, a saved key, or setup succeeded). */
    shown: boolean;
    /** The tool before Generate, for Turn off AI. */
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
/** P, unless a host tool claims it (the host wins; ux-decision §4.2). */
export declare function aiKey(ws: Workspace): string | undefined;
/**
 * Shown at start only on the option's `ready` hint (either form); otherwise Edit › Generate with AI
 * shows it once it finds a usable provider. Nothing is resolved or read from storage here.
 */
export declare function initAi(ws: Workspace): void;
/** The current tool, Generate included (it runs on top of Select). */
export declare function isTool(ws: Workspace, id: ToolId): boolean;
/** Chooses a tool from the rail, the tools popover or its letter: Generate opens AI, any other ends it. */
export declare function pickTool(ws: Workspace, id: ToolId): void;
/**
 * Ends Generate once another tool is current; a held tool (Space, Alt) returns to it. Same color (W) keeps it:
 * a click then selects a color area, which Generate changes through its mask like a box. Tells the surface.
 */
export declare function syncAiTool(ws: Workspace): void;
/** Starts loading the surface's code, so setup opens without a wait (the Main menu offers it). */
export declare function preloadAi(ws: Workspace): void;
/** Edit › Generate with AI…, P and the rail button: the Generate tool when AI is ready, else setup. P (`keyboard`) also focuses its field. */
export declare function openAi(ws: Workspace, keyboard?: boolean): void;

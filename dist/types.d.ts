import type { ProjectFile } from "./core/project.js";
import type { IconName } from "./ui/icons.js";
import type { AiEditorOption } from "./ai/types.js";
/** Anything the editor can open as an image. */
export type ImageSource = Blob | File | string | URL | ImageBitmap | HTMLImageElement | HTMLCanvasElement | ImageData;
export type Theme = "dark" | "light" | "auto";
/** Why the page asks the host to store unsaved work (the `persistrequest` event): hidden, unloaded or frozen. */
export type PersistReason = "hidden" | "pagehide" | "freeze";
/** `full` = all chrome; `minimal` = no top bar; `none` = canvas only (drive it from your own UI via the API). */
export type Chrome = "full" | "minimal" | "none";
/**
 * Render backend preference, read at mount. `auto` tries WebGL 2, then Canvas 2D (never WebGPU); an
 * explicit value falls back down WebGPU → WebGL 2 → Canvas 2D. See docs/architecture/public-api.md.
 */
export type Renderer = "auto" | "canvas2d" | "webgl2" | "webgpu";
export interface SaveResult {
    /** Flattened PNG of the current frame. */
    png: Blob;
    /**
     * Encodes the animation as a GIF when the document has more than one
     * frame, otherwise null. Encoding only happens if you call it.
     */
    gif: (() => Promise<Blob>) | null;
    /**
     * Encodes the document as an Aseprite sprite (.aseprite): layers, frames,
     * durations and anything Pixiful kept from an opened Aseprite file. Encoding
     * only happens if you call it.
     */
    aseprite: () => Promise<Blob>;
    /** Editable project (layers, frames, palette) as a JSON Blob. */
    project: Blob;
    width: number;
    height: number;
    frames: number;
    layers: number;
    title: string;
}
export interface RecoveryEntry {
    /** Stable identity of the exact stored snapshot, including its revision. */
    id: string;
    title: string;
    /** Local timestamp in epoch milliseconds. Leave title empty to use it as the row title. */
    savedAt?: number;
    /** False if storage guarantees there is no preview for this revision. */
    hasPreview?: boolean;
    /** Localized details such as the last edit time or the record's scope. */
    details?: string;
    /** A record-specific reason it cannot be recovered. It can still be selected for discard. */
    unavailable?: string;
    /** An unseen, recoverable revision that warrants a passive notice. */
    attention?: boolean;
    /** With attention: the passive notice already announced this revision. It keeps the badge without another notice. */
    quiet?: boolean;
}
export interface RecoveryProvider {
    /** Cached metadata, read when Main opens and while the chooser is visible. Return [] when there are no records. */
    list: () => readonly RecoveryEntry[];
    /** Called with the exact attention revisions shown when the chooser opens. */
    acknowledge?: (ids: readonly string[]) => void;
    /** Called with the exact attention revisions the passive notice announced. Flag them `quiet` to keep only the badge later. */
    announced?: (ids: readonly string[]) => void;
    /** Read-only preview of this exact revision. Include original dimensions when sampling down a PNG. */
    preview?: (id: string, signal: AbortSignal) => Promise<Blob | {
        png: Blob;
        width: number;
        height: number;
    } | null>;
    locale?: () => string;
    /** Protect current work and revalidate the exact record before applying it. Reject on failure. */
    recover: (id: string) => Promise<void>;
    /** Remove the exact record after confirmation. Reject on failure. */
    discard?: (id: string) => Promise<void>;
    /** Localized reason recovery is temporarily blocked for every record. */
    blocked?: () => string | undefined;
    /** Localized reason discard is temporarily blocked, independently of recovery. */
    discardBlocked?: () => string | undefined;
    /** Optional context shown once above the list. */
    description?: string | (() => string);
    labels?: Partial<Record<"title" | "recover" | "cancel" | "discard" | "discardTitle" | "confirmDiscard" | "discardWarning" | "empty" | "changed" | "preview" | "previewUnavailable" | "attention" | "viewDrafts" | "dismiss", string>>;
}
/** One encoded image to preview and download without changing its bytes. */
export interface HostImageDownload {
    /** An encoded PNG, JPEG, or WebP image. */
    blob: Blob;
    /** Suggested file name, with or without the image extension. */
    filename: string;
    /** Optional text identifying the image in the preview. */
    label?: string;
}
export interface PixelEditorOptions {
    /** Image to open on start. */
    image?: ImageSource;
    /** Project to open on start (takes precedence over `image`). */
    project?: ProjectFile | string | Blob;
    /** Size of a new blank document (default 32×32). */
    width?: number;
    height?: number;
    /** Initial palette as CSS hex strings. */
    palette?: string[];
    /** Document title shown in the top bar and used for file names. */
    title?: string;
    theme?: Theme;
    /**
     * The language of the editor, as a language tag ("de", "pt-BR", "zh-Hans"). The editor shows the closest
     * of its languages (English, Simplified Chinese, French, German, Indonesian, Japanese, Korean, Brazilian
     * Portuguese, Spanish, Turkish) and English when there is none. Left out, it follows the browser's
     * languages. Change it later with `setLocale()` or the `locale` attribute. The editor keeps its language
     * to itself: it sets `lang` inside its own shadow root only, never on the page, and stores nothing.
     */
    locale?: string;
    /**
     * Offer a language picker at the root of the Main menu, above Help (default false: a host usually has a
     * language of its own and passes it in; the standalone app turns it on). A pick fires `localechange`.
     */
    languageMenu?: boolean;
    /**
     * Called when the editor's language changed: after `setLocale()`, the `locale` attribute or a pick in the
     * language menu. `locale` is the language now shown; `choice` is the language asked for, or null when the
     * editor follows the browser. A host that offers the language menu stores `choice`. A host that must fetch
     * its own words for the language may return a promise: the words it gave the editor as functions
     * (`saveLabel`, `closeLabel`) are read again when it settles.
     */
    onLocaleChange?: (locale: string, choice: string | null) => unknown;
    /** Offer View → Theme, which sets the element's `theme` attribute (default false: a host usually sets the theme itself; the standalone app turns it on). */
    themeMenu?: boolean;
    chrome?: Chrome;
    /** Render backend preference (default "auto"); read when the editor mounts. */
    renderer?: Renderer;
    /** Overrides the version label in Help. Defaults to the Pixiful build version. */
    displayVersion?: string;
    /** Optional public host build details included when the user copies the version in Help. */
    hostBuildDetails?: readonly string[];
    /** Where to place the host lines relative to Pixiful's details. Defaults to "after". */
    hostBuildDetailsPosition?: "before" | "after";
    /** @internal Set by `editImage`: the editor is open for one image, so its Save is named "Done" (in its language) unless `saveLabel` names it. */
    oneShot?: boolean;
    /**
     * Accessible name and tooltip of the Save icon button (default "Save" with `onSave`, else "Save project", in the
     * editor's language). A host's own words in the host's language; a function is read again after a change of language.
     */
    saveLabel?: string | (() => string);
    /**
     * Called when the user saves (button or Ctrl/⌘+S). Return a promise to keep
     * the editor in a "saving" state; resolve to mark the document saved, reject
     * to show the error to the user. The host owns storage.
     */
    onSave?: (result: SaveResult) => void | Promise<void>;
    /**
     * Called synchronously at the start of a user-initiated save, while the
     * click's user activation is still live (e.g. to open a native file picker).
     */
    onSaveStart?: () => void;
    /** Shows a Close button (off by default); called when the editor should close, after any unsaved-changes prompt. */
    onClose?: () => void;
    /** Accessible name and tooltip for the close button (default "Close Pixiful"). */
    closeLabel?: string | (() => string);
    /** Show the Save button in the top bar (default true): with `onSave`, or as a project download unless `projectDownload` is false. ⌘/Ctrl+S and the Document menu still save. */
    saveButton?: boolean;
    /**
     * Show "Download project file" in the Document menu (default true; the standalone app turns it off because its
     * Save writes the project file). Without `onSave`, `false` also hides the Save button, which would download that file.
     * Export still offers the project unless the `export` policy refuses it.
     */
    projectDownload?: boolean;
    /**
     * What Enter full screen in Main → View fills: the editor element (default),
     * the whole page (the standalone app), or false to leave the row out. The row
     * appears only where the browser allows full screen, and also reflects F11
     * browser full screen.
     */
    fullscreen?: "editor" | "page" | false;
    /** Opt in to a host-supplied image preview in place of interactive Export. Capture the image before awaiting any work. */
    imageDownload?: {
        prepare(signal: AbortSignal): HostImageDownload | Promise<HostImageDownload>;
    };
    /**
     * Extra rows for the Document menu, read each time the menu opens (return an
     * empty array to show none). Use `section: "app"` for an action in the
     * Pixiful submenu. A row whose `run` throws shows the error as a notice.
     */
    documentMenuItems?: () => ReadonlyArray<{
        label: string;
        run: () => void | Promise<void>;
        disabled?: boolean;
        section?: "app";
        icon?: IconName;
    }>;
    /** Opt-in recovery chooser. The provider owns storage and the recovery policy. */
    recovery?: RecoveryProvider;
    /** Called after every edit, undo or redo, and on rename (debounce it before doing heavy work). */
    onChange?: () => void;
    /** Called when the document is replaced (new, open, project load). */
    onDocumentChange?: () => void;
    /** Called whenever the unsaved-changes flag flips. */
    onDirtyChange?: (dirty: boolean) => void;
    /** Upper bound for undo memory in megabytes (default 128). */
    historyLimitMB?: number;
    /**
     * AI generation with providers the host or app chooses (types from `pixiful`, providers from
     * `pixiful/ai`). A `{ load }` thunk keeps provider code out of the page until first use. With it,
     * the Generate tool shows unless the person turns off Main menu › AI › Use AI (saved on this device).
     * `false` or absent: AI is off, with no AI control, shortcut, AI code download, AI storage or
     * provider request, and no release turns it on by default.
     */
    ai?: AiEditorOption | false;
}
/** Tool ids accepted by `setTool` and reported by `getState`. */
export type ToolId = "pencil" | "eraser" | "fill" | "picker" | "shape" | "select" | "move" | "hand";
/** Also accepted by `setTool`: shape and selection variants. */
export type ToolAlias = "line" | "rect" | "ellipse" | "wand";
/** Options of the drawing tools: set with `setToolOptions`, reported by `getState()`. */
export interface ToolOptions {
    /** Mirror drawing across the vertical centre line (left–right). */
    mirrorX: boolean;
    /** Mirror drawing across the horizontal centre line (top–bottom). */
    mirrorY: boolean;
    /** Drop the extra corner pixel of 1 px pencil strokes ("Clean lines" in the UI). */
    pixelPerfect: boolean;
    /** Fill tool: the clicked area only, or every pixel of that color. */
    fillMode: "area" | "everywhere";
    /** Rectangle and oval shapes are drawn filled. */
    shapeFilled: boolean;
    /** Tip of pencil and eraser sizes above 2 px. */
    brushShape: "square" | "round";
}
/** Snapshot returned by `getState()`. */
export interface EditorState extends ToolOptions {
    tool: ToolId;
    /** Variant of the shape tool. */
    shapeKind: "line" | "rect" | "ellipse";
    /** Variant of the select tool. */
    selectMode: "rect" | "wand";
    primary: string;
    secondary: string;
    brushSize: number;
}
export interface ExportOptions {
    /** `aseprite` saves an editable .aseprite sprite (scale, frame and columns do not apply). */
    format?: "png" | "gif" | "spritesheet" | "aseprite";
    /** Integer upscale (nearest neighbour). Default 1. */
    scale?: number;
    /** For PNG: which frame (index). Default: current frame. */
    frame?: number;
    /** For spritesheets: columns (default: one row when it fits the browser's image limits, otherwise a near-square grid). */
    columns?: number;
    /** Cancels a long GIF encode. */
    signal?: AbortSignal;
}
export interface DocumentInfo {
    width: number;
    height: number;
    layers: number;
    frames: number;
    dirty: boolean;
    title: string;
    /**
     * The file format that keeps everything in this document: `aseprite` after
     * opening an Aseprite file (save it with `SaveResult.aseprite()`), otherwise
     * `pixiful` (the `.pixiful` project).
     */
    format: "pixiful" | "aseprite";
}

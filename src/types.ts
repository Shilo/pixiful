import type { ProjectFile } from "./core/project.js";

/** Anything the editor can open as an image. */
export type ImageSource = Blob | File | string | URL | ImageBitmap | HTMLImageElement | HTMLCanvasElement | ImageData;

export type Theme = "dark" | "light" | "auto";
/** `full` = all chrome; `minimal` = no top bar; `none` = canvas only (drive it from your own UI via the API). */
export type Chrome = "full" | "minimal" | "none";

export interface SaveResult {
  /** Flattened PNG of the current frame. */
  png: Blob;
  /**
   * Encodes the animation as a GIF when the document has more than one
   * frame, otherwise null. Encoding only happens if you call it.
   */
  gif: (() => Promise<Blob>) | null;
  /** Editable project (layers, frames, palette) as a JSON Blob. */
  project: Blob;
  width: number;
  height: number;
  frames: number;
  layers: number;
  title: string;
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
  chrome?: Chrome;
  /** Label of the save button (default "Save"). Shown only when `onSave` is set. */
  saveLabel?: string;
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
  /** Shows a close button; called when the user closes the editor. */
  onClose?: () => void;
  /** Show the Save button in the top bar when `onSave` is set (default true). ⌘/Ctrl+S and the Document menu still save. */
  saveButton?: boolean;
  /** Show "Download project file" in the Document menu (default true; the standalone app turns it off because its Save writes the project file). */
  projectDownload?: boolean;
  /** Called after every edit, undo or redo, and on rename (debounce it before doing heavy work). */
  onChange?: () => void;
  /** Called when the document is replaced (new, open, project load). */
  onDocumentChange?: () => void;
  /** Called whenever the unsaved-changes flag flips. */
  onDirtyChange?: (dirty: boolean) => void;
  /** Upper bound for undo memory in megabytes (default 128). */
  historyLimitMB?: number;
}

/** Tool ids accepted by `setTool` and reported by `getState`. */
export type ToolId = "pencil" | "eraser" | "fill" | "picker" | "shape" | "select" | "move" | "hand";
/** Also accepted by `setTool`: shape and selection variants. */
export type ToolAlias = "line" | "rect" | "ellipse" | "wand";

/** Snapshot returned by `getState()`. */
export interface EditorState {
  tool: ToolId;
  /** Variant of the shape tool. */
  shapeKind: "line" | "rect" | "ellipse";
  /** Variant of the select tool. */
  selectMode: "rect" | "wand";
  primary: string;
  secondary: string;
  brushSize: number;
  mirrorX: boolean;
  mirrorY: boolean;
}

export interface ExportOptions {
  format?: "png" | "gif" | "spritesheet";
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
}

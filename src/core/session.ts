/**
 * Host session state and edit policy. A host session is a document loaded by
 * a host through the controller: it carries host keys for layers and frames,
 * per-cel write boundaries, and the policy every edit path is checked against.
 * It lives on the PixelDocument, so it survives with the document and its
 * history (for example across an element disconnect and re-insert).
 */
import type { Rect } from "./buffer.js";
import type { ChangeSummary } from "./history.js";
import { EditRefusedError, keyed, type Refusal } from "../index.js";

/** Identifies one cel: a layer in a frame. Runtime ids, valid for one session. */
export type CelAddress = Readonly<{ frameId: string; layerId: string }>;

/** What the user may change. Each flag defaults to true (allowed). */
export interface Capabilities {
  /** Add, delete, duplicate, reorder and merge layers. */
  layers: boolean;
  /** Layer name, visibility, lock, transparency lock and opacity. */
  layerProperties: boolean;
  /** Add, delete, duplicate and reorder frames. */
  frames: boolean;
  /** Frame durations. */
  timing: boolean;
  /** Resize and crop the canvas. */
  canvasSize: boolean;
  /** Edit, load or replace the palette. */
  palette: boolean;
  /** Replace the document from the UI or element methods (New, Open, drop, `open()`, `loadProject()`). */
  replaceDocument: boolean;
  /** Paste images or copied pixels. */
  paste: boolean;
  /** The Export dialog and its shortcut, and "Download project file" (element `exportImage()` stays available to the host). */
  export: boolean;
}

/** A change about to be committed, for the host's synchronous preflight check. */
export interface EditProposal {
  readonly label: string;
  readonly origin: "user" | "host";
  readonly changes: readonly ChangeSummary[];
  /**
   * The proposed pixels of an addressed cel, as they would be committed: its
   * native rectangle (document space) and straight RGBA bytes. Undefined for
   * cels this proposal does not change. Use it to validate colors or regions.
   */
  readProposed(address: CelAddress): Readonly<{ x: number; y: number; width: number; height: number; data: Uint8ClampedArray }> | undefined;
}

/** Host rules applied at every command boundary (pointer, keyboard, menus, element and controller methods). */
export interface EditPolicy {
  /**
   * `"fixed-structure"`: layers, frames, timing, canvas size, the document
   * itself and the built-in Export are fixed by default; pixels, layer
   * properties and the palette stay editable. `capabilities` overrides
   * individual flags (for example `{ palette: false, layerProperties: false }`).
   */
  preset?: "fixed-structure";
  capabilities?: Partial<Capabilities>;
  /** Built-in tools the user may select (ids as in `ToolId`). Default: all. */
  tools?: readonly string[];
  /**
   * Whether a cel may be written. Return `false` or a reason string to protect
   * it (shown to the user). Protected cels stay visible and pickable.
   */
  writable?: (address: CelAddress) => boolean | string;
  /**
   * Synchronous check of every proposed change before it enters history.
   * Return `false` or a reason string to refuse; anything else allows it.
   */
  preflight?: (proposal: EditProposal) => boolean | string | void;
  /**
   * Optional synchronous check of built-in brush, eraser, shape and fill updates
   * before they become visible. Keep it fast and free of side effects; it can
   * run on each pointer sample. A refusal keeps the last accepted preview.
   * Use preflight for constraints that must hold for every committed change.
   */
  previewPaint?: EditPolicy["preflight"];
  /**
   * The cels the Move tool translates together with the edit target (for
   * example every part of one item). The target itself is always included.
   */
  moveGroup?: (target: CelAddress) => readonly CelAddress[];
}

export const ALL_CAPABILITIES: Readonly<Capabilities> = Object.freeze({
  layers: true,
  layerProperties: true,
  frames: true,
  timing: true,
  canvasSize: true,
  palette: true,
  replaceDocument: true,
  paste: true,
  export: true,
});

/**
 * Policy preset for a host-defined structure: layers, frames, timing, canvas
 * size and the document itself are fixed; pixels, layer visibility and the
 * palette stay editable. Spread it and override what you need.
 */
export function fixedStructure(extra: EditPolicy = {}): EditPolicy {
  return { ...extra, preset: "fixed-structure" };
}

/** Capability defaults of a preset (before `capabilities` overrides). */
export const PRESET_CAPABILITIES: Record<NonNullable<EditPolicy["preset"]>, Partial<Capabilities>> = {
  "fixed-structure": { layers: false, frames: false, timing: false, canvasSize: false, replaceDocument: false, export: false },
};

export interface HostSessionState {
  /** Host keys by runtime id. */
  layerKeys: Map<string, string>;
  frameKeys: Map<string, string>;
  /** Write boundary (document space) per cel key `layerId/frameId`; absent means the whole document. */
  bounds: Map<string, Rect>;
  policy: EditPolicy;
  /** Highest capture sequence acknowledged as saved. */
  ackSequence: number;
  /**
   * Onion skin for this session (off unless the host or the user turns it on): a host's
   * frames may include references the user should not see ghosted under the frame being edited.
   * Kept with the session so re-inserting the element keeps the choice.
   */
  onionSkin?: boolean;
}

export const CAPABILITY_LABEL: Record<keyof Capabilities, string> = {
  layers: "Layers are fixed in this editor.",
  layerProperties: "Layer properties are fixed in this editor.",
  frames: "Frames are fixed in this editor.",
  timing: "Frame timing is fixed in this editor.",
  canvasSize: "The canvas size is fixed in this editor.",
  palette: "The palette is fixed in this editor.",
  replaceDocument: "This editor's document is managed by the app.",
  paste: "Pasting is turned off in this editor.",
  export: "Exporting is handled by the app.",
};

/** The catalog message of each `CAPABILITY_LABEL` (see `Keyed`). */
export const CAPABILITY_KEY: Record<keyof Capabilities, string> = {
  layers: "refusal.capability.layers",
  layerProperties: "refusal.capability.layerProperties",
  frames: "refusal.capability.frames",
  timing: "refusal.capability.timing",
  canvasSize: "refusal.capability.canvasSize",
  palette: "refusal.capability.palette",
  replaceDocument: "refusal.capability.replaceDocument",
  paste: "refusal.capability.paste",
  export: "refusal.capability.export",
};

/**
 * Creates the error for a refusal (kept out of the error class so the small loader stays small).
 * The error names the same catalog message as its reason, for code that shows the error itself.
 */
export function refusedError(reason: Refusal): EditRefusedError {
  const e = new EditRefusedError(reason.message);
  (e as { reason: Refusal }).reason = reason;
  return reason.key ? keyed(e, reason.key, reason.vars) : e;
}

export function refuse(reason: Refusal): never {
  throw refusedError(reason);
}

/** Interprets a policy callback's return value: false or a string refuses. */
export function policyVerdict(v: boolean | string | void | undefined): string | null {
  if (v === false) return "";
  if (typeof v === "string") return v;
  return null;
}

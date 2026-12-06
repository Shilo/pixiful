/**
 * Which parts of the workspace a render updates. Editor events schedule only the parts their
 * change can affect; one microtask renders the union of everything scheduled in the task.
 *
 * The chrome (history buttons, title, Save and Export, capability-gated controls, panel actions,
 * panel visibility) runs on every render: it is cheap and writes only what changed. The other
 * parts build keys or walk lists, so they run only when asked for.
 */
import type { StateChange } from "../editor/editor.js";

export const Part = {
  /** The rail's pressed tool, the stage's tool and cursor. */
  tool: 1,
  /** The tool options bar and popover, and host tool options. */
  options: 2,
  /** The color well, the swatch strip and the color popover. */
  colors: 4,
  /** The Layers panel. */
  layers: 8,
  /** The Animate panel. */
  frames: 16,
  /** Zoom, Fit and the pointer position. */
  status: 32,
} as const;

export const ALL_PARTS = 63;

const FOR_CHANGE: Record<StateChange, number> = {
  document: ALL_PARTS,
  structure: ALL_PARTS,
  palette: Part.colors,
  "layer-properties": Part.layers,
  // The chrome alone: the history buttons, title and Save follow on every render.
  history: 0,
  onion: 0,
  tool: Part.tool | Part.options,
  settings: Part.options,
  colors: Part.colors,
  layer: Part.layers,
  frame: Part.frames,
  clip: Part.frames,
  // A stroke or drag can lift or select pixels (the options bar shows selection actions).
  stroke: Part.options,
  selection: Part.options,
};

/** The parts a `state` event schedules. No payload, or one this version does not know: everything. */
export function partsForChange(change: StateChange | undefined): number {
  // Own keys only: a name such as "constructor" or "toString" is not a change this version knows.
  return change !== undefined && Object.hasOwn(FOR_CHANGE, change) ? FOR_CHANGE[change] : ALL_PARTS;
}

/** Lazy chunk entry: everything heavy (engine + UI) loads from here. */
import { assertLittleEndian } from "../core/index.js";
import type { PixelEditorOptions } from "../types.js";
import { Workspace } from "./workspace.js";

export function mount(root: ShadowRoot, options: PixelEditorOptions): Workspace {
  assertLittleEndian();
  return new Workspace(root, options);
}

export type { Workspace };

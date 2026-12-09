/**
 * Which parts of the workspace a render updates. Editor events schedule only the parts their
 * change can affect; one microtask renders the union of everything scheduled in the task.
 *
 * The chrome (history buttons, title, Save and Export, capability-gated controls, panel actions,
 * panel visibility) runs on every render: it is cheap and writes only what changed. The other
 * parts build keys or walk lists, so they run only when asked for.
 */
import type { StateChange } from "../editor/editor.js";
export declare const Part: {
    /** The rail's pressed tool, the stage's tool and cursor. */
    readonly tool: 1;
    /** The tool options bar and popover, and host tool options. */
    readonly options: 2;
    /** The color well, the swatch strip and the color popover. */
    readonly colors: 4;
    /** The Layers panel. */
    readonly layers: 8;
    /** The Animate panel. */
    readonly frames: 16;
    /** Zoom, Fit and the pointer position. */
    readonly status: 32;
};
export declare const ALL_PARTS = 63;
/** The parts a `state` event schedules. No payload, or one this version does not know: everything. */
export declare function partsForChange(change: StateChange | undefined): number;

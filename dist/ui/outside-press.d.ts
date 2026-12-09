/**
 * Dismiss a floating window when a press starts outside it, shared by dialogs and popovers.
 *
 * It listens for `pointerdown`, not `click`: a gesture that starts inside the window and
 * ends outside it (a drag, or a finger or pointer that slides off before lifting) then
 * never closes the window, while a press that starts outside closes it at once.
 */
export interface OutsidePressOptions {
    /** The window. A press inside it, or inside `inside`, keeps it open. Null once it is gone. */
    surface: () => Element | null;
    /** More elements that count as inside, such as the control that opened the window. */
    inside?: () => Array<Element | null | undefined>;
    /** When set, only presses inside this element count as outside presses. Others are ignored. */
    within?: () => Element | null;
    /** Return false while the window must stay open (pending work, a question in it). */
    allow?: () => boolean;
    /** Close the window. The event is the press that missed it. */
    dismiss: (event: PointerEvent) => void;
}
/** Watch for an outside press; returns the disposer. */
export declare function dismissOnOutsidePress(options: OutsidePressOptions): () => void;

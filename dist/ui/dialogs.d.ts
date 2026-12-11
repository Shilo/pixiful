/**
 * The shared dialog shell and the discard confirmation. The New, Rename, Canvas size and
 * Shortcuts dialogs are in document-dialogs.ts and load on demand (lazy-dialogs.ts).
 */
import { type Text } from "./dom.js";
import type { Workspace } from "./workspace.js";
export declare function dialog(ws: Workspace, title: Text, body: HTMLElement, actions: Array<{
    label: Text;
    primary?: boolean;
    danger?: boolean;
    run: (event: MouseEvent) => boolean | void | Promise<boolean | void>;
}>, options?: {
    focus?: (dialog: HTMLDialogElement) => HTMLElement | null | undefined;
    busy?: () => boolean;
    submit?: boolean;
    pendingFocus?: () => HTMLElement;
    onEscape?: () => boolean;
    onClose?: () => void;
    /** A press outside the dialog closes it by default; pass false for a dialog that must be answered. */
    outside?: boolean;
}): HTMLDialogElement;
export declare function confirmDiscard(ws: Workspace, replacement?: () => {
    heading: string;
    body: string;
    accept: string;
}): Promise<boolean>;

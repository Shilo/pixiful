import type { Workspace } from "./workspace.js";
export declare function dialog(ws: Workspace, title: string, body: HTMLElement, actions: Array<{
    label: string;
    primary?: boolean;
    danger?: boolean;
    run: (event: MouseEvent) => boolean | void | Promise<boolean | void>;
}>, options?: {
    focus?: (dialog: HTMLDialogElement) => HTMLElement | null | undefined;
    busy?: () => boolean;
    pendingFocus?: () => HTMLElement;
    onEscape?: () => boolean;
    onClose?: () => void;
}): HTMLDialogElement;
export declare function confirmDiscard(ws: Workspace): Promise<boolean>;

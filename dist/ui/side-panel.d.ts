import { type Text } from "./dom.js";
import type { T } from "./i18n.js";
/** A right-aligned panel with an adjustable left edge on roomy hosts. */
export declare function createSidePanel(t: T, id: string, label: Text, actions: HTMLElement[], ...content: HTMLElement[]): {
    element: HTMLElement;
    syncResizeHandle: () => void;
};

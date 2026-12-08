/** A right-aligned panel with an adjustable left edge on roomy hosts. */
export declare function createSidePanel(id: string, label: string, actions: HTMLElement[], ...content: HTMLElement[]): {
    element: HTMLElement;
    syncResizeHandle: () => void;
};

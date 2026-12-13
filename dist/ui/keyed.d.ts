/** A row of a keyed list: its node, and how it shows a new value of its item. */
export interface KeyedRow<T> {
    readonly node: HTMLElement;
    update(item: T, index: number): void;
}
/**
 * Keeps one row per key in a container, in item order. A row keeps its node, and with it focus,
 * listeners and painted canvases, for as long as its key remains; only new keys build rows.
 */
export declare class KeyedList<T> {
    readonly container: HTMLElement;
    private readonly key;
    private readonly create;
    private readonly rows;
    constructor(container: HTMLElement, key: (item: T) => string, create: (item: T, index: number) => KeyedRow<T>);
    get(key: string): HTMLElement | null;
    /** Removes every row, for a change every row was built from (the document, its size, a policy). */
    reset(): void;
    /** Reconciles the rows with `items`. Returns the keys of the rows it built. */
    update(items: readonly T[]): string[];
}

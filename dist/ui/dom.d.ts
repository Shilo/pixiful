type Attrs = Record<string, string | number | boolean | null | undefined | EventListener>;
type Child = Node | string | null | undefined | false;
/** Minimal element factory. `on*` attributes become listeners. */
export declare function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs?: Attrs, ...children: Array<Child | Child[]>): HTMLElementTagNameMap[K];
export declare function clear(el: ParentNode): void;
export declare function tip(name: string, key?: string, about?: string): string;
export declare function dropdownChevron(): HTMLElement;
export declare function dropdownButton(attrs: Attrs & {
    class?: string;
}, ...content: Child[]): HTMLButtonElement;
export declare const isMac: boolean;
export declare const mod: string;
export declare const alt: string;
export declare const shift: string;
export {};

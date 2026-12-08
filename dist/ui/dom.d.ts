type Attrs = Record<string, string | number | boolean | null | undefined | EventListener>;
type Child = Node | string | null | undefined | false;
/** Minimal element factory. `on*` attributes become listeners. */
export declare function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs?: Attrs, ...children: Array<Child | Child[]>): HTMLElementTagNameMap[K];
/** Sets an attribute (null removes it) only when its value differs. */
export declare function setAttr(el: Element, name: string, value: string | null): boolean;
/** Adds or removes a boolean attribute only when its presence differs. */
export declare function toggleAttr(el: Element, name: string, on: boolean): boolean;
/** Adds or removes a class only when its presence differs. */
export declare function toggleClass(el: Element, name: string, on: boolean): boolean;
/** Sets text content only when it differs (an identical write would still replace the text node). */
export declare function setText(el: Node, text: string): boolean;
/**
 * Sets a property (hidden, disabled, an input's value) only when it differs. Not for properties
 * whose getter reports a default the attribute does not hold, such as tabIndex: use setAttr.
 */
export declare function setProp<T extends object, K extends keyof T>(el: T, key: K, value: T[K]): boolean;
/** Sets a `data-*` value (undefined removes it) only when it differs. */
export declare function setData(el: HTMLElement, key: string, value: string | undefined): boolean;
/** Sets an inline style property or custom property (null removes it) only when it differs. */
export declare function setStyle(el: ElementCSSInlineStyle, name: string, value: string | null): boolean;
export declare function clear(el: ParentNode): void;
export declare function tip(name: string, key?: string, about?: string): string;
/**
 * Sets a control's tooltip ("Name|Shortcut|One line") and gives assistive technology what the
 * tooltip shows sighted users: the shortcut and the line become its accessible description (its
 * name stays its label). Writes nothing when the tooltip is unchanged.
 */
export declare function setTip(el: HTMLElement, value: string): void;
/** Sets the accessible description a control's tooltip implies (see setTip). */
export declare function describeTip(el: HTMLElement): void;
export declare function dropdownChevron(): HTMLElement;
export declare function dropdownButton(attrs: Attrs & {
    class?: string;
}, ...content: Child[]): HTMLButtonElement;
export declare const isMac: boolean;
export declare const mod: string;
export declare const alt: string;
export declare const shift: string;
export {};

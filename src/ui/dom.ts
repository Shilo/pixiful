import { icon } from "./icons.js";

type Attrs = Record<string, string | number | boolean | null | undefined | EventListener>;
type Child = Node | string | null | undefined | false;

/** Minimal element factory. `on*` attributes become listeners. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...children: Array<Child | Child[]>): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith("on") && typeof v === "function") {
      // Errors from a control become a visible notice instead of a silent console error.
      const fn = v as (e: Event) => unknown;
      el.addEventListener(k.slice(2).toLowerCase(), (e) => {
        try {
          const r = fn(e);
          if (r instanceof Promise) r.catch((err: unknown) => reportError(el, err));
        } catch (err) {
          reportError(el, err);
        }
      });
    }
    else if (k === "class") el.className = String(v);
    else if (k === "data-tip") setTip(el, String(v));
    else if (k === "html") el.innerHTML = String(v);
    // CSSOM, not a style attribute: allowed under a strict style-src policy.
    else if (k === "style") el.style.cssText = String(v);
    else if (v === true) el.setAttribute(k, "");
    else el.setAttribute(k, String(v));
  }
  for (const c of children.flat()) if (c !== null && c !== undefined && c !== false) el.append(c);
  return el;
}

function reportError(el: Element, err: unknown): void {
  el.dispatchEvent(new CustomEvent("pixiful-error", { detail: err, bubbles: true, composed: true }));
}

// Write-only-when-changed helpers. A DOM write queues a mutation record and can invalidate style
// even when it sets the value the node already has, so render paths compare first. Each returns
// true when it wrote.

/** Sets an attribute (null removes it) only when its value differs. */
export function setAttr(el: Element, name: string, value: string | null): boolean {
  if (el.getAttribute(name) === value) return false;
  if (value === null) el.removeAttribute(name);
  else el.setAttribute(name, value);
  return true;
}

/** Adds or removes a boolean attribute only when its presence differs. */
export function toggleAttr(el: Element, name: string, on: boolean): boolean {
  if (el.hasAttribute(name) === on) return false;
  el.toggleAttribute(name, on);
  return true;
}

/** Adds or removes a class only when its presence differs. */
export function toggleClass(el: Element, name: string, on: boolean): boolean {
  if (el.classList.contains(name) === on) return false;
  el.classList.toggle(name, on);
  return true;
}

/** Sets text content only when it differs (an identical write would still replace the text node). */
export function setText(el: Node, text: string): boolean {
  if (el.textContent === text) return false;
  el.textContent = text;
  return true;
}

/**
 * Sets a property (hidden, disabled, an input's value) only when it differs. Not for properties
 * whose getter reports a default the attribute does not hold, such as tabIndex: use setAttr.
 */
export function setProp<T extends object, K extends keyof T>(el: T, key: K, value: T[K]): boolean {
  if (el[key] === value) return false;
  el[key] = value;
  return true;
}

/** Sets a `data-*` value (undefined removes it) only when it differs. */
export function setData(el: HTMLElement, key: string, value: string | undefined): boolean {
  if (el.dataset[key] === value) return false;
  if (value === undefined) delete el.dataset[key];
  else el.dataset[key] = value;
  return true;
}

/** Sets an inline style property or custom property (null removes it) only when it differs. */
export function setStyle(el: ElementCSSInlineStyle, name: string, value: string | null): boolean {
  if (el.style.getPropertyValue(name) === (value ?? "")) return false;
  if (value === null) el.style.removeProperty(name);
  else el.style.setProperty(name, value);
  return true;
}

export function clear(el: ParentNode): void {
  while (el.firstChild) el.firstChild.remove();
}

export function tip(name: string, key?: string, about?: string): string {
  return [name, key ?? "", about ?? ""].join("|").replace(/\|+$/, "");
}

/**
 * Sets a control's tooltip ("Name|Shortcut|One line") and gives assistive technology what the
 * tooltip shows sighted users: the shortcut and the line become its accessible description (its
 * name stays its label). Writes nothing when the tooltip is unchanged.
 */
export function setTip(el: HTMLElement, value: string): void {
  if (el.dataset.tip === value) return;
  el.dataset.tip = value;
  describeTip(el);
}

/** Sets the accessible description a control's tooltip implies (see setTip). */
export function describeTip(el: HTMLElement): void {
  const [, key, about] = (el.dataset.tip ?? "").split("|");
  const text = [key, about].filter(Boolean).join(". ");
  setAttr(el, "aria-description", text || null);
}

export function dropdownChevron(): HTMLElement {
  return h("span", { class: "dropdown-chevron", "aria-hidden": "true", html: icon("chevronDown") });
}

export function dropdownButton(attrs: Attrs & { class?: string }, ...content: Child[]): HTMLButtonElement {
  const { class: className, ...rest } = attrs;
  return h("button", { type: "button", ...rest, class: className ? `dropdown-trigger ${className}` : "dropdown-trigger" },
    h("span", { class: "dropdown-content" }, content), dropdownChevron());
}

export const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
export const mod = isMac ? "⌘" : "Ctrl+";
export const alt = isMac ? "⌥" : "Alt+";
export const shift = isMac ? "⇧" : "Shift+";

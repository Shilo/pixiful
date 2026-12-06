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
  if (text) el.setAttribute("aria-description", text);
  else el.removeAttribute("aria-description");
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

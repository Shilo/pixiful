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

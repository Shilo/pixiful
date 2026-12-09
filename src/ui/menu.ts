import { h, setAttr } from "./dom.js";
import { icon, type IconName } from "./icons.js";
import type { T } from "./i18n.js";

/** `lang`: the language the label is written in, when it is not the editor's (a language's own name). */
type Row = { label: string; icon: IconName; lang?: string };
export type MenuItem =
  | (Row & { run: () => unknown; disabled?: boolean; checked?: boolean; checkbox?: () => boolean; closeOnSelect?: boolean; kbd?: string; value?: string; panelBack?: boolean; attention?: string; actionIcon?: IconName; description?: string })
  | (Row & { items: MenuItem[]; description?: string; value?: string })
  | (Row & { href: string })
  | { note: string }
  | "sep";

const HOVER_DELAY = 200;

/** Main and panel menus share the same placement and keyboard navigation. */
export function openMenu(
  t: T,
  items: MenuItem[],
  label: string,
  show: (menu: HTMLElement, reflow: () => void) => void,
  close: () => void,
  onError: (error: unknown) => void,
  bounds: () => DOMRect,
): void {
  const stack = h("div", { class: "menu-stack" });
  const hover = matchMedia("(hover: hover) and (pointer: fine)");
  type Parent = { back: () => void; name: string };
  type Direction = "left" | "right";

  function level(entries: MenuItem[], name: string, parent?: Parent, direction?: Direction, description?: string) {
    const menu = h("div", { class: "menu", role: "menu", "aria-label": name, "aria-description": description });
    const rows: HTMLElement[] = [];
    const refreshChecks: Array<() => void> = [];
    let child: { row: HTMLElement; panel: ReturnType<typeof level>; place: () => boolean; drill: boolean } | undefined;
    let pending: ReturnType<typeof setTimeout> | undefined;

    function hasFocus(): boolean {
      return menu.contains((stack.getRootNode() as ShadowRoot).activeElement) || !!child?.panel.hasFocus();
    }

    function removeChild(restore = false): void {
      clearTimeout(pending);
      if (!child) return;
      const { row, panel } = child;
      restore ||= panel.hasFocus();
      child = undefined;
      panel.removeChild();
      panel.menu.remove();
      menu.inert = false;
      row.setAttribute("aria-expanded", "false");
      if (restore) row.focus({ preventScroll: true });
    }

    function branch(item: Extract<MenuItem, { items: MenuItem[] }>, row: HTMLElement, fromHover: boolean, touch = false): void {
      clearTimeout(pending);
      if (child?.row === row) {
        if (!fromHover) child.panel.focus();
        return;
      }
      const limits = bounds();
      const rect = menu.getBoundingClientRect();
      const nextDirection = direction ?? (limits.right - rect.right >= rect.left - limits.left ? "right" : "left");
      if (hover.matches && !touch && !menu.classList.contains("menu-drill")) {
        const panel = level(item.items, item.label, { name, back: () => removeChild(true) }, nextDirection, item.description);
        panel.menu.classList.add("menu-child");
        stack.append(panel.menu);
        const place = () => {
          const edge = bounds();
          const parentBox = menu.getBoundingClientRect();
          const rowBox = row.getBoundingClientRect();
          const width = panel.menu.offsetWidth;
          const right = nextDirection === "right";
          const room = right ? edge.right - parentBox.right : parentBox.left - edge.left;
          const height = edge.bottom - edge.top;
          if (room + 1 < width || height < Math.min(panel.menu.scrollHeight, 110)) return false;
          panel.menu.style.maxHeight = `${height}px`;
          // Lay out from the fractional layout boxes: offsetWidth/offsetLeft are
          // rounded to whole pixels, which left the child overlapping its parent
          // by more than the intended 1px on sub-pixel menu widths in WebKit.
          const stackBox = stack.getBoundingClientRect();
          const top = Math.max(edge.top, Math.min(rowBox.top - 7, edge.bottom - panel.menu.offsetHeight));
          panel.menu.style.top = `${top - stackBox.top}px`;
          panel.menu.style.left = `${parentBox.left - stackBox.left + (right ? parentBox.width - 1 : 1 - width)}px`;
          return true;
        };
        if (place()) {
          removeChild();
          child = { row, panel, place, drill: false };
          row.setAttribute("aria-expanded", "true");
          if (!fromHover) panel.focus();
          return;
        }
        panel.menu.remove();
      }
      if (fromHover) { removeChild(); return; }

      removeChild();
      const panel = level(item.items, item.label, { name, back: () => removeChild(true) }, undefined, item.description);
      panel.menu.classList.add("menu-child", "menu-drill");
      const place = () => {
        panel.menu.style.left = menu.style.left || "0px";
        panel.menu.style.top = menu.style.top || "0px";
        panel.menu.style.width = `${menu.getBoundingClientRect().width}px`;
        panel.menu.style.maxHeight = `${Math.max(0, bounds().bottom - menu.getBoundingClientRect().top)}px`;
        return true;
      };
      stack.append(panel.menu);
      place();
      child = { row, panel, place, drill: true };
      row.setAttribute("aria-expanded", "true");
      menu.inert = true;
      panel.focus();
    }

    const add = (item: Row, run: (event: Event) => void, attrs: Record<string, string | undefined> = {},
      { kbd, value, href, attention, actionIcon, description }: {
        kbd?: string; value?: string; href?: string; attention?: string; actionIcon?: IconName; description?: string;
      } = {}) => {
      const common = { role: "menuitem", tabindex: -1, "aria-description": href ? t("menu.opensNewTab") : description ?? attention ?? value ?? kbd, ...attrs, onclick: run };
      const children = [
        h("span", { class: "menu-icon", html: icon(item.icon) }),
        h("span", { class: "menu-label", lang: item.lang }, item.label),
        kbd ? h("span", { class: "kbd", "aria-hidden": "true" }, kbd) : null,
        value ? h("span", { class: "menu-value", "aria-hidden": "true" }, value) : null,
        attention ? h("span", { class: "recovery-badge", "aria-hidden": "true" }) : null,
        href ? h("span", { class: "menu-external", html: icon("externalLink") }) : null,
        actionIcon ? h("span", { class: "menu-action-icon", html: icon(actionIcon) }) : null,
        attrs["aria-haspopup"] ? h("span", { class: "submenu-chevron", html: icon("chevronDown") }) : null,
        attrs["aria-checked"] !== undefined ? h("span", { class: "menu-check", html: icon("check") }) : null,
      ];
      const element = href
        ? h("a", { ...common, href, target: "_blank", rel: "noopener" }, children)
        : h("button", { ...common, type: "button" }, children);
      rows.push(element);
      menu.append(element);
      const submenu = "items" in item ? item as Extract<MenuItem, { items: MenuItem[] }> : undefined;
      element.addEventListener("pointerenter", (event) => {
        if ((event as PointerEvent).pointerType !== "mouse" || !hover.matches || child?.drill || (!submenu && !child)) return;
        clearTimeout(pending);
        pending = setTimeout(() => {
          if (!menu.isConnected) return;
          if (submenu) branch(submenu, element, true);
          else removeChild();
        }, HOVER_DELAY);
      });
      element.addEventListener("pointerleave", () => clearTimeout(pending));
      return element;
    };
    const drill = !!parent && !direction;
    if (drill) add({ label: t("menu.back", { menu: parent.name }), icon: "chevronDown" }, parent.back, { class: "menu-back" });
    let separator = drill;
    for (const item of entries) {
      if (item === "sep") { separator = menu.childElementCount > 0; continue; }
      if ("items" in item && !item.items.length) continue;
      if (separator) menu.append(h("hr", { role: "separator" }));
      separator = false;
      if ("note" in item) {
        menu.append(h("div", { class: "menu-note", role: "presentation" }, item.note));
      } else if ("items" in item) {
        const row = add(item, (event) => branch(item, row, false, (event as PointerEvent).pointerType === "touch"),
          { "aria-haspopup": "menu", "aria-expanded": "false" }, { value: item.value });
      } else if ("href" in item) {
        // Keep the link connected until its native new-tab action runs.
        add(item, () => { setTimeout(() => { if (stack.isConnected) close(); }); }, {}, { href: item.href });
      } else {
        const radio = item.checked !== undefined;
        const checkbox = item.checkbox;
        const staysOpen = checkbox && !item.closeOnSelect;
        const row = add(item, () => {
          if (item.disabled) return;
          if (!staysOpen) close();
          try {
            const result = item.run();
            if (staysOpen) refreshChecks.forEach((refresh) => refresh());
            if (result instanceof Promise) void result.catch(onError);
          } catch (error) { onError(error); }
        }, {
          role: checkbox ? "menuitemcheckbox" : radio ? "menuitemradio" : "menuitem",
          "aria-checked": checkbox ? String(checkbox()) : radio ? String(item.checked) : undefined,
          "aria-disabled": item.disabled ? "true" : undefined,
          class: item.panelBack ? "menu-back panel-back" : undefined,
        }, item);
        if (checkbox) refreshChecks.push(() => setAttr(row, "aria-checked", String(checkbox())));
      }
    }
    const first = drill ? 1 : 0;
    const visibleRows = () => rows.filter((row) => !row.classList.contains("panel-back") || row.getClientRects().length);
    menu.addEventListener("keydown", (event) => {
      clearTimeout(pending);
      const rows = visibleRows();
      const index = rows.indexOf(event.target as HTMLElement);
      let next: HTMLElement | undefined;
      switch (event.key) {
        case "ArrowDown": next = rows[(index + 1) % rows.length]; break;
        case "ArrowUp": next = rows[(index + rows.length - 1) % rows.length]; break;
        case "Home": next = rows[0]; break;
        case "End": next = rows.at(-1); break;
        case "ArrowRight":
          if (rows[index]?.getAttribute("aria-haspopup") === "menu") rows[index]?.click();
          break;
        case "ArrowLeft":
        case "Escape":
          if (parent) parent.back();
          else if (event.key === "Escape") close();
          break;
        case "Tab":
          close();
          event.stopPropagation();
          return;
        default:
          if (event.key.length !== 1 || event.key === " " || event.altKey || event.ctrlKey || event.metaKey) return;
          next = [...rows.slice(Math.max(first, index + 1)), ...rows.slice(first, index + 1)].find((row) =>
            row.querySelector(".menu-label")?.textContent?.toLowerCase().startsWith(event.key.toLowerCase()));
      }
      event.preventDefault();
      event.stopPropagation();
      if (next) {
        removeChild();
        next.focus();
      }
    });
    const reflow = () => {
      if (!child) return;
      if (child.place()) child.panel.reflow();
      else removeChild(true);
    };
    menu.addEventListener("scroll", reflow);
    return {
      menu, reflow, removeChild, hasFocus,
      focus: () => (rows.find((row) => row.matches('[role="menuitemradio"][aria-checked="true"]')) ?? visibleRows()[first])?.focus(),
    };
  }
  const root = level(items, label);
  stack.append(root.menu);
  show(stack, root.reflow);
  root.focus();
}

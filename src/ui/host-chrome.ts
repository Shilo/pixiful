import type { HostChromeButton, HostChromeControl, HostChromeSelect } from "../host/types.js";
import { dropdownChevron, h, setAttr, setProp, setText } from "./dom.js";
import { icon } from "./icons.js";

/** Wraps a native select so it carries the same chevron as the rest of the UI. */
export function selectBox(select: HTMLSelectElement): HTMLElement {
  return h("span", { class: "select-box" }, select, dropdownChevron());
}

type Entry = {
  readonly node: HTMLElement;
  readonly kind: HostChromeControl["kind"];
  update(control: HostChromeControl): void;
};

function updateOptions(select: HTMLSelectElement, options: HostChromeSelect["options"]): void {
  const oldOptions = new Map([...select.options].map((option) => [option.value, option]));
  let next = select.firstElementChild;
  for (const { label, value, disabled } of options) {
    const option = oldOptions.get(value) ?? h("option", { value });
    oldOptions.delete(value);
    setText(option, label);
    setProp(option, "disabled", !!disabled);
    if (option === next) next = next.nextElementSibling;
    else select.insertBefore(option, next);
  }
  for (const option of oldOptions.values()) option.remove();
}

function selectEntry(initial: HostChromeSelect): Entry {
  let control = initial;
  const label = h("span", { class: "host-control-label" });
  const field = h("select", {
    "data-host-select": true,
    onchange: () => {
      // The value belongs to the host. If the host declines the change, keep
      // showing its last published value; an async host can publish later.
      try {
        return control.onChange(field.value);
      } finally {
        field.value = control.value;
      }
    },
  });
  const node = h("label", { class: "host-select" }, label, selectBox(field));
  return {
    node,
    kind: "select",
    update(next) {
      if (next.kind !== "select") return;
      control = next;
      setText(label, next.label);
      setAttr(field, "aria-label", next.label);
      setProp(field, "disabled", !!next.disabled);
      updateOptions(field, next.options);
      setProp(field, "value", next.value);
    },
  };
}

function buttonEntry(initial: HostChromeButton): Entry {
  let control = initial;
  const glyph = h("span", { hidden: true });
  const label = h("span");
  let iconName: HostChromeButton["icon"];
  const field = h("button", { type: "button", class: "host-button", onclick: () => control.onClick() }, glyph, label);
  return {
    node: field,
    kind: "button",
    update(next) {
      if (next.kind !== "button") return;
      control = next;
      setText(label, next.label);
      if (iconName !== next.icon) {
        iconName = next.icon;
        glyph.hidden = !iconName;
        glyph.innerHTML = iconName ? icon(iconName) : "";
      }
      setProp(field, "disabled", !!next.disabled);
      setAttr(field, "aria-pressed", next.pressed === undefined ? null : String(next.pressed));
    },
  };
}

/** Keeps one control per id and kind, including when its text, options or handlers change. */
export class HostChromeControls {
  private readonly entries = new Map<string, Entry>();

  constructor(readonly container: HTMLElement) {}

  update(controls: readonly HostChromeControl[] = []): void {
    const root = this.container.getRootNode();
    const focused = root instanceof ShadowRoot ? root.activeElement : null;
    const unused = new Set(this.entries.keys());
    let next = this.container.firstElementChild;
    for (const control of controls) {
      unused.delete(control.id);
      let entry = this.entries.get(control.id);
      if (entry?.kind !== control.kind) {
        const oldNode = entry?.node;
        entry = control.kind === "select" ? selectEntry(control) : buttonEntry(control);
        this.entries.set(control.id, entry);
        if (next === oldNode) next = oldNode.nextElementSibling;
        oldNode?.remove();
      }
      entry.update(control);
      if (entry.node === next) next = next.nextElementSibling;
      else this.container.insertBefore(entry.node, next);
    }
    for (const id of unused) {
      this.entries.get(id)?.node.remove();
      this.entries.delete(id);
    }
    // Reordering can disconnect the focused DOM node for a moment. Restore it
    // only if the same control still exists and can receive focus.
    if (focused instanceof HTMLElement && root instanceof ShadowRoot && !root.activeElement && this.container.contains(focused) && !focused.matches(":disabled")) {
      focused.focus({ preventScroll: true });
    }
  }
}

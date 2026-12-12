/** A row of a keyed list: its node, and how it shows a new value of its item. */
export interface KeyedRow<T> {
  readonly node: HTMLElement;
  update(item: T, index: number): void;
}

/**
 * Keeps one row per key in a container, in item order. A row keeps its node, and with it focus,
 * listeners and painted canvases, for as long as its key remains; only new keys build rows.
 */
export class KeyedList<T> {
  private readonly rows = new Map<string, KeyedRow<T>>();

  constructor(
    readonly container: HTMLElement,
    private readonly key: (item: T) => string,
    private readonly create: (item: T, index: number) => KeyedRow<T>,
  ) {}

  get(key: string): HTMLElement | null {
    return this.rows.get(key)?.node ?? null;
  }

  /** Removes every row, for a change every row was built from (the document, its size, a policy). */
  reset(): void {
    for (const row of this.rows.values()) row.node.remove();
    this.rows.clear();
  }

  /** Reconciles the rows with `items`. Returns the keys of the rows it built. */
  update(items: readonly T[]): string[] {
    const root = this.container.getRootNode();
    const focused = root instanceof ShadowRoot ? root.activeElement : null;
    const keys = items.map(this.key);
    const live = new Set(keys);
    // Rows that go are removed first, so the rows that stay move as little as possible.
    for (const [key, row] of this.rows) {
      if (live.has(key)) continue;
      row.node.remove();
      this.rows.delete(key);
    }
    const created: string[] = [];
    let next = this.container.firstElementChild;
    items.forEach((item, i) => {
      const key = keys[i]!;
      let row = this.rows.get(key);
      if (!row) {
        row = this.create(item, i);
        this.rows.set(key, row);
        created.push(key);
      }
      row.update(item, i);
      if (row.node === next) next = next.nextElementSibling;
      else this.container.insertBefore(row.node, next);
    });
    // Moving a row takes focus from a control inside it. Give it back to the same control.
    if (focused instanceof HTMLElement && root instanceof ShadowRoot && !root.activeElement && this.container.contains(focused)) {
      focused.focus({ preventScroll: true });
    }
    return created;
  }
}

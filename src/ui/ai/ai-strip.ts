/**
 * The result thumbnails (docs/research/ai/ux-decision.md §3): with two or more
 * results, one row of thumbnails 8 px from the options bar, as a listbox named
 * "Results" that scrolls sideways for up to 64. On compact layouts (640 px or
 * less) they open from the bar's count as a sheet above the dock instead, so
 * nothing floats over Keep or the art until asked for. A click shows one (and
 * closes the sheet), ← → Home End page, Enter keeps, Esc leaves. Loaded by
 * import() the first time a run leaves two results.
 */
import { h } from "./ai-kit.js";
import type { Box, FitRoom } from "../fit.js";
import { placeBeside } from "./ai-hints.js";
import type { AiHost } from "./ai-surface.js";

type Raster = { width: number; height: number; data: ArrayLike<number> };

/** Its styles, adopted by the surface when this part loads. */
export const STRIP_CSS = /* css */ `
/* ---------------------------------------------------------------- the result row (two or more results) */
.ai-strip {
  position: absolute; z-index: 3; box-sizing: border-box; display: flex; gap: 4px; padding: 4px;
  max-width: min(calc(100% - 16px), 364px); overflow-x: auto; scrollbar-width: none; overscroll-behavior: contain;
  background: var(--pixiful-surface); border: 0.5px solid var(--pixiful-border); border-radius: 12px; box-shadow: var(--pixiful-shadow);
}
.ai-thumb {
  flex: none; box-sizing: border-box; display: grid; width: 40px; height: 40px; padding: 4px; border-radius: 8px;
  background: var(--pixiful-fill-2); cursor: pointer; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none;
}
.ai-thumb canvas { width: 100%; height: 100%; object-fit: contain; image-rendering: pixelated; pointer-events: none; }
/* The current one: a ring clear of its art, as Animate's frame tile (round 6 QA, low). */
.ai-thumb[aria-selected="true"] { outline: 2px solid var(--pixiful-accent); outline-offset: -1px; }
.ai-thumb:focus-visible { outline: 2px solid var(--pixiful-accent); outline-offset: 1px; }
@media (hover: hover) { .ai-thumb:hover { background: var(--pixiful-hover); } }
@media (pointer: coarse) { .ai-thumb { width: 44px; height: 44px; } .ai-strip { max-width: min(calc(100% - 16px), 396px); } }
.app.stroking .ai-strip { opacity: 0.5; pointer-events: none; }
/* No room under the bar without covering the art: a column beside the art, clear of every panel (round 6 QA, F1, D4); 16 or more in two columns. */
.ai-strip.ai-col { flex-direction: column; max-width: none; overflow: hidden auto; }
.ai-strip.ai-col2 { display: grid; grid-template-columns: repeat(2, auto); align-content: start; }
/* More results than fit: the side with more fades out (round 6, D10). */
.ai-strip[data-after] { mask-image: linear-gradient(to right, #000 calc(100% - 28px), transparent); }
.ai-strip[data-before] { mask-image: linear-gradient(to left, #000 calc(100% - 28px), transparent); }
.ai-strip[data-before][data-after] { mask-image: linear-gradient(to right, transparent, #000 28px, #000 calc(100% - 28px), transparent); }
.ai-strip.ai-col[data-after] { mask-image: linear-gradient(to bottom, #000 calc(100% - 28px), transparent); }
.ai-strip.ai-col[data-before] { mask-image: linear-gradient(to top, #000 calc(100% - 28px), transparent); }
.ai-strip.ai-col[data-before][data-after] { mask-image: linear-gradient(to bottom, transparent, #000 28px, #000 calc(100% - 28px), transparent); }
/* The run that is working now, at the end. */
.ai-pending { display: grid; place-items: center; cursor: default; }
.ai-pending::after { content: ""; width: 14px; height: 14px; box-sizing: border-box; border-radius: 50%; border: 1.75px solid var(--pixiful-fill); border-top-color: var(--pixiful-accent); animation: pe-ai-spin .9s linear infinite; }
@media (prefers-reduced-motion: reduce) { .ai-pending::after { animation: none; } }
/* Compact: a sheet as wide as its results, in the empty canvas above the dock or under the top bars, that scrolls (placed by place()). */
.ai-strip.ai-sheet {
  max-width: none; display: grid; grid-template-columns: repeat(var(--cols, 4), 44px); gap: 6px; padding: 10px;
  overflow: hidden auto; background: var(--pixiful-surface-solid); border-radius: 16px; box-shadow: var(--pixiful-shadow-pop); z-index: 20;
}
.ai-sheet .ai-thumb { width: 44px; height: 44px; }
/* Wide: the count opens every result as a grid by the bar, up to 8 across (round 6 QA, F3). */
.ai-strip.ai-grid { display: grid; grid-template-columns: repeat(var(--cols, 8), auto); max-width: none; overflow: hidden auto; z-index: 20; background: var(--pixiful-surface-solid); box-shadow: var(--pixiful-shadow-pop); mask-image: none !important; }
@media (prefers-reduced-motion: no-preference) { .ai-strip { animation: pe-fade var(--pixiful-dur) var(--pixiful-ease); } }
`;

export interface StripHost {
  readonly app: HTMLElement;
  /** A message as text that follows the language: the thumbnails are built once per set of results. */
  readonly l: AiHost["l"];
  /** Show result `i` (wrapping). */
  page(i: number): void;
  keep(): void;
  /** Esc: to the canvas, as from the field (Esc never discards); a sheet closes. */
  leave(): void;
  /** A result was chosen with a click: a sheet closes. */
  chosen(): void;
  /** Press and hold a thumbnail to see the picture before. */
  hold(el: HTMLElement): void;
  /** A result's pixels on a canvas of their own size. */
  canvas(raster: Raster): HTMLCanvasElement;
  /** The drawing on screen: the row never refits it (its zoom stays put), it moves clear of it instead. */
  art(): DOMRect | null;
  /** The box being changed on screen, if any: a column beside the art starts level with it. */
  box?(): DOMRect | null;
  /** The nearest free spot for a w × h box centered near (cx, cy) in `room` (the editor's fit.ts place). */
  placeFree(room: FitRoom, w: number, h: number, cx: number, cy: number): { x: number; y: number } | null;
  /** Whether some results are out of view (the bar then shows the count). */
  many(on: boolean): void;
}

export interface Strip {
  /**
   * The thumbnails (one raster per result) with `at` current, as a row, a sheet (compact) or a grid by
   * the bar (wide), and a pending one while a run works; rebuilt only when `rasters` or `pending` changes.
   */
  sync(rasters: readonly (Raster | undefined)[], at: number, sheet: boolean | "grid", pending?: boolean): void;
  remove(): void;
  place(): void;
}

export function createStrip(host: StripHost): Strip {
  const strip = h("div", { class: "ai-strip", "data-keep-clear": "", role: "listbox", "aria-label": host.l("ai.results.group"), "aria-orientation": "horizontal" });
  const thumbs = new WeakMap<object, HTMLCanvasElement>();
  let shown: readonly unknown[] | null = null;
  let waiting = false;
  let at = 0;
  /** Thumbnails per row: all of them in a row, as many as share the first one's row in a sheet. */
  const cols = () => {
    const kids = [...strip.children] as HTMLElement[];
    const i = kids.findIndex((el) => el.offsetTop !== kids[0]!.offsetTop);
    return i < 0 ? kids.length : i;
  };
  strip.addEventListener("keydown", (ev) => {
    const n = strip.querySelectorAll(".ai-thumb:not(.ai-pending)").length;
    const k = ev.key;
    // In a sheet or two columns ↑ ↓ move a row (staying put at the edge); in a row they step like ← →.
    const row = strip.matches(".ai-sheet, .ai-grid, .ai-col2") ? cols() : 1;
    const up = row > 1 && at - row < 0 ? at : at - row;
    const down = row > 1 && at + row >= n ? at : at + row;
    const to = k === "ArrowLeft" ? at - 1 : k === "ArrowRight" ? at + 1 : k === "ArrowUp" ? up : k === "ArrowDown" ? down : k === "Home" ? 0 : k === "End" ? n - 1 : null;
    if (to !== null) host.page(to);
    else if (k === "Enter") host.keep();
    else if (k === "Escape") host.leave();
    else if (k !== " ") return;
    // The editor's own keys (← → page too) must not act on this press again.
    ev.preventDefault();
    ev.stopPropagation();
    if (to !== null) (strip.children[at] as HTMLElement | undefined)?.focus({ preventScroll: true });
  });
  /**
   * What the strip must never cover, in the editor's coordinates: every panel and bar, the problem
   * card, a message in the toast lane, and the art (kept 12 px clear).
   */
  const obstacles = (a: DOMRect, art: DOMRect | null, skip?: Element): Box[] => {
    const box = (r: DOMRect, gap: number): Box => ({ x0: r.left - a.left - gap, y0: r.top - a.top - gap, x1: r.right - a.left + gap, y1: r.bottom - a.top + gap });
    const out: Box[] = [];
    const lane = host.app.querySelector(".feedback");
    for (const el of [...host.app.querySelectorAll<HTMLElement>(":scope > .float, :scope > .ai-float"), ...(lane ? [...lane.children] as HTMLElement[] : [])]) {
      if (el === skip || el === strip || !el.offsetWidth || !el.offsetHeight || getComputedStyle(el).visibility === "hidden") continue;
      out.push(box(el.getBoundingClientRect(), 4));
    }
    if (art) out.push(box(art, 11));
    return out;
  };
  /**
   * A row sits 8 px under the options bar, or above it where the bar is at the bottom. It never
   * refits the artwork (round 6, A3: the zoom stays put as results come and go). Where the row would
   * cover the art or a panel, it becomes a column 12 px beside the art, level with the box (or the
   * art), in the nearest place that covers nothing: no panel, bar, card or message (round 6 QA, F1,
   * D4); 16 or more results take two columns there. A sheet is placed by its styles.
   */
  /**
   * A compact sheet: as wide as its results, in empty canvas so it covers no art (round 6 QA, M5) without
   * refitting it (A3): above the dock, else under the top bars, as tall as that room (one row at least);
   * with no such room, above the dock over the art, at most 60% of the editor's height.
   */
  const placeSheet = () => {
    const s = strip.style, a = host.app.getBoundingClientRect(), art = host.art();
    const n = strip.children.length, gap = 6, pad = 10, tile = 44;
    const cols = Math.max(1, Math.min(n, Math.floor((a.width - 16 - 2 * pad + gap) / (tile + gap))));
    s.setProperty("--cols", String(cols));
    const w = cols * tile + (cols - 1) * gap + 2 * pad, rows = Math.ceil(n / cols);
    const full = rows * tile + (rows - 1) * gap + 2 * pad + 1, row = tile + 2 * pad + 1;
    const dock = parseFloat(getComputedStyle(host.app).getPropertyValue("--ai-dock")) || 8;
    let topEdge = 8;
    for (const el of host.app.querySelectorAll<HTMLElement>(":scope > .float")) {
      const r = el.getBoundingClientRect();
      if (el.offsetWidth && r.bottom - a.top < a.height / 2) topEdge = Math.max(topEdge, r.bottom - a.top + 8);
    }
    const bottomEdge = a.height - dock;
    const cap = Math.min(full, 0.6 * a.height);
    const below = art ? bottomEdge - (art.bottom - a.top + 8) : 0, above = art ? art.top - a.top - 8 - topEdge : 0;
    s.left = `${Math.round(Math.max(8, (a.width - w) / 2))}px`;
    s.right = "";
    if (art && below >= Math.min(row, full)) {
      s.top = "";
      s.bottom = `${dock}px`;
      s.maxHeight = `${Math.min(cap, below)}px`;
    } else if (art && above >= Math.min(row, full)) {
      s.bottom = "";
      s.top = `${topEdge}px`;
      s.maxHeight = `${Math.min(cap, above)}px`;
    } else {
      s.top = "";
      s.bottom = `${dock}px`;
      s.maxHeight = `${Math.min(cap, bottomEdge - topEdge)}px`;
    }
    strip.setAttribute("aria-orientation", "vertical");
  };
  const place = () => {
    const bar = host.app.querySelector<HTMLElement>(".bar.ctx");
    if (!strip.isConnected || !bar?.offsetWidth) return;
    if (strip.classList.contains("ai-sheet")) return placeSheet();
    const s = strip.style;
    strip.classList.remove("ai-col", "ai-col2");
    s.maxHeight = "";
    const b = bar.getBoundingClientRect();
    const a = host.app.getBoundingClientRect();
    if (strip.classList.contains("ai-grid")) {
      // Asked for: by the bar like a menu, over the art if it must, scrolling past the editor's edge.
      s.setProperty("--cols", String(Math.min(8, Math.ceil(Math.sqrt(strip.children.length)))));
      placeBeside(strip, host.app, b, true);
      s.maxHeight = `${Math.max(3 * 44, s.top ? a.bottom - b.bottom - 16 : b.top - a.top - 16)}px`;
      strip.setAttribute("aria-orientation", "vertical");
      return reveal();
    }
    placeBeside(strip, host.app, b, true);
    const art = host.art();
    const r = strip.getBoundingClientRect();
    const at = (x: number, y: number): Box => ({ x0: x, y0: y, x1: x + r.width, y1: y + r.height });
    const clear = (o: Box[], q: Box) => !o.some((p) => q.x0 < p.x1 && q.x1 > p.x0 && q.y0 < p.y1 && q.y1 > p.y0);
    let col = !clear(obstacles(a, art, bar), at(r.left - a.left, r.top - a.top));
    if (col) {
      const room = { bounds: { x0: 8, y0: 8, x1: a.width - 8, y1: a.height - 8 }, obstacles: obstacles(a, art) };
      const n = strip.children.length;
      const anchor = host.box?.() ?? art;
      let spot: { x: number; y: number } | null = null;
      for (const two of n >= 16 ? [true, false] : [false]) {
        strip.classList.add("ai-col");
        strip.classList.toggle("ai-col2", two);
        const w = strip.offsetWidth, full = strip.scrollHeight + strip.offsetHeight - strip.clientHeight, tile = (strip.firstElementChild as HTMLElement | null)?.offsetHeight ?? 40;
        // As tall as its results, or as the art (never under three), and never past the editor.
        for (const hgt of [Math.min(full, Math.max(art?.height ?? 0, 3 * (tile + 4) + 4), a.height - 16), Math.min(full, 3 * (tile + 4) + 4)]) {
          const top = Math.max(8, (anchor?.top ?? a.top) - a.top);
          spot = art ? host.placeFree(room, w, hgt, art.right - a.left + 12 + w / 2, top + hgt / 2) : null;
          if (spot) {
            s.maxHeight = `${hgt}px`;
            break;
          }
        }
        if (spot) break;
      }
      if (spot) {
        s.left = `${spot.x}px`;
        s.top = `${spot.y}px`;
        s.bottom = "";
      } else {
        // Nowhere clear: the row under the bar, over the art rather than a panel.
        col = false;
        strip.classList.remove("ai-col", "ai-col2");
        s.maxHeight = "";
        placeBeside(strip, host.app, b, true);
      }
    }
    strip.setAttribute("aria-orientation", col ? "vertical" : "horizontal");
    reveal();
  };
  /** The current one stays in view when there are more than fit (placing again resets the scroll). */
  const reveal = () => {
    const cur = strip.children[at] as HTMLElement | undefined;
    if (cur && (cur.offsetLeft < strip.scrollLeft || cur.offsetLeft + cur.offsetWidth > strip.scrollLeft + strip.clientWidth)) {
      strip.scrollLeft = cur.offsetLeft - (strip.clientWidth - cur.offsetWidth) / 2;
    }
    if (cur && (cur.offsetTop < strip.scrollTop || cur.offsetTop + cur.offsetHeight > strip.scrollTop + strip.clientHeight)) {
      strip.scrollTop = cur.offsetTop - (strip.clientHeight - cur.offsetHeight) / 2;
    }
    edges();
  };
  /** Fades the ends that have more results past them, and tells the bar when some are out of view. */
  const edges = () => {
    const col = strip.classList.contains("ai-col"), sheet = strip.classList.contains("ai-sheet");
    const pos = col ? strip.scrollTop : strip.scrollLeft;
    const max = sheet ? 0 : col ? strip.scrollHeight - strip.clientHeight : strip.scrollWidth - strip.clientWidth;
    strip.toggleAttribute("data-before", max > 1 && pos > 1);
    strip.toggleAttribute("data-after", max > 1 && pos < max - 1);
    // The open grid keeps the count that closes it.
    if (!strip.classList.contains("ai-grid")) host.many(max > 1);
  };
  strip.addEventListener("scroll", edges, { passive: true });
  /**
   * The editor may move or resize the bar after this frame's placing (a layout pass after a quick
   * run of window sizes): the row places itself again on the next frame and whenever the bar's
   * size changes, so it always ends anchored to it.
   */
  let frame = 0;
  const later = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(place);
  };
  const watch = typeof ResizeObserver === "function" ? new ResizeObserver(later) : null;
  return {
    sync(rasters, i, sheet, pending = false) {
      at = i;
      strip.classList.toggle("ai-sheet", sheet === true);
      strip.classList.toggle("ai-grid", sheet === "grid");
      if (shown !== rasters || waiting !== pending) {
        shown = rasters;
        waiting = pending;
        strip.replaceChildren(...rasters.map((r, n) => {
          let c = r && thumbs.get(r);
          if (r && !c) thumbs.set(r, c = host.canvas(r));
          const opt = h("div", { role: "option", class: "ai-thumb", "aria-label": host.l("ai.results.number", { number: n + 1 }), onclick: () => (host.page(n), host.chosen()) }, c);
          host.hold(opt);
          return opt;
        }), ...(pending ? [h("div", { role: "option", class: "ai-thumb ai-pending", "aria-label": host.l("ai.results.drawing"), "aria-disabled": "true" })] : []));
      }
      [...strip.querySelectorAll(".ai-thumb:not(.ai-pending)")].forEach((el, n) => {
        el.setAttribute("aria-selected", String(n === at));
        (el as HTMLElement).tabIndex = n === at ? 0 : -1;
      });
      // Right after the options bar, so Tab goes from the bar to the results.
      const bar = host.app.querySelector(".bar.ctx");
      if (!strip.isConnected) bar?.after(strip);
      if (bar) watch?.observe(bar);
      place();
      later();
      if (sheet) reveal();
    },
    remove() {
      watch?.disconnect();
      cancelAnimationFrame(frame);
      strip.remove();
      host.many(false);
      shown = null;
    },
    place,
  };
}

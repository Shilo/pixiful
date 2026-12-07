/**
 * The result thumbnails (docs/research/ai/ux-decision.md §3): with two or more
 * results, one row of thumbnails 8 px from the options bar, as a listbox named
 * "Results" that scrolls sideways for up to 64. On compact layouts (640 px or
 * less) they open from the bar's count as a sheet above the dock instead, so
 * nothing floats over Keep or the art until asked for. A click shows one (and
 * closes the sheet), ← → Home End page, Enter keeps, Esc leaves. Loaded by
 * import() the first time a run leaves two results.
 */
import { h } from "../dom.js";
import { placeBeside } from "./ai-hints.js";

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
  flex: none; box-sizing: border-box; display: grid; width: 40px; height: 40px; padding: 3px; border-radius: 8px;
  background: var(--pixiful-fill-2); cursor: pointer; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none;
}
.ai-thumb canvas { width: 100%; height: 100%; object-fit: contain; image-rendering: pixelated; pointer-events: none; }
.ai-thumb[aria-selected="true"] { box-shadow: inset 0 0 0 2px var(--pixiful-accent); }
.ai-thumb:focus-visible { outline: 2px solid var(--pixiful-accent); outline-offset: 1px; }
@media (hover: hover) { .ai-thumb:hover { background: var(--pixiful-hover); } }
@media (pointer: coarse) { .ai-thumb { width: 44px; height: 44px; } .ai-strip { max-width: min(calc(100% - 16px), 396px); } }
.app.stroking .ai-strip { opacity: 0.5; pointer-events: none; }
/* Compact: a sheet above the dock, at most 60% of the editor's height, that scrolls. */
.ai-strip.ai-sheet {
  left: 8px !important; right: 8px; top: auto !important; bottom: var(--ai-dock, 8px) !important; max-width: none;
  display: grid; grid-template-columns: repeat(auto-fill, 44px); justify-content: center; gap: 6px; padding: 10px;
  max-height: min(60%, calc(100% - var(--ai-dock, 8px) - 8px)); overflow: hidden auto;
  background: var(--pixiful-surface-solid); border-radius: 16px; box-shadow: var(--pixiful-shadow-pop); z-index: 20;
}
.ai-sheet .ai-thumb { width: 44px; height: 44px; }
@media (prefers-reduced-motion: no-preference) { .ai-strip { animation: pe-fade var(--pixiful-dur) var(--pixiful-ease); } }
`;

export interface StripHost {
  readonly app: HTMLElement;
  /** Show result `i` (wrapping). */
  page(i: number): void;
  keep(): void;
  /** Esc: to the canvas, as from the field (a second Esc discards there); a sheet closes. */
  leave(): void;
  /** A result was chosen with a click: a sheet closes. */
  chosen(): void;
  /** Press and hold a thumbnail to see the picture before. */
  hold(el: HTMLElement): void;
  /** A result's pixels on a canvas of their own size. */
  canvas(raster: Raster): HTMLCanvasElement;
  /** The row came, went or moved: the artwork is fitted clear of it again (unless zoomed by hand). */
  refit(): void;
}

export interface Strip {
  /** The thumbnails (one raster per result) with `at` current, as a row or a sheet; rebuilt only when `rasters` is a new list. */
  sync(rasters: readonly (Raster | undefined)[], at: number, sheet: boolean): void;
  remove(): void;
  place(): void;
}

export function createStrip(host: StripHost): Strip {
  const strip = h("div", { class: "ai-strip", role: "listbox", "aria-label": "Results", "aria-orientation": "horizontal" });
  const thumbs = new WeakMap<object, HTMLCanvasElement>();
  let shown: readonly unknown[] | null = null;
  let at = 0;
  /** Thumbnails per row: all of them in a row, as many as share the first one's row in a sheet. */
  const cols = () => {
    const kids = [...strip.children] as HTMLElement[];
    const i = kids.findIndex((el) => el.offsetTop !== kids[0]!.offsetTop);
    return i < 0 ? kids.length : i;
  };
  strip.addEventListener("keydown", (ev) => {
    const n = strip.children.length;
    const k = ev.key;
    // In a sheet ↑ ↓ move a row (staying put at the edge); in a row they step like ← →.
    const row = strip.classList.contains("ai-sheet") ? cols() : 1;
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
   * A row sits 8 px under the options bar, or above it where the bar is at the bottom, and keeps
   * the artwork clear of it (M8); a sheet is placed by its styles and covers it while open.
   */
  const place = () => {
    const bar = host.app.querySelector<HTMLElement>(".bar.ctx");
    if (!strip.isConnected || !bar?.offsetWidth || strip.classList.contains("ai-sheet")) return;
    placeBeside(strip, host.app, bar.getBoundingClientRect(), true);
    host.refit();
  };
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
    sync(rasters, i, sheet) {
      at = i;
      strip.classList.toggle("ai-sheet", sheet);
      strip.toggleAttribute("data-reserve", !sheet);
      if (sheet) strip.style.left = strip.style.top = strip.style.bottom = "";
      if (shown !== rasters) {
        shown = rasters;
        strip.replaceChildren(...rasters.map((r, n) => {
          let c = r && thumbs.get(r);
          if (r && !c) thumbs.set(r, c = host.canvas(r));
          const opt = h("div", { role: "option", class: "ai-thumb", "aria-label": `Result ${n + 1}`, onclick: () => (host.page(n), host.chosen()) }, c);
          host.hold(opt);
          return opt;
        }));
      }
      [...strip.children].forEach((el, n) => {
        el.setAttribute("aria-selected", String(n === at));
        (el as HTMLElement).tabIndex = n === at ? 0 : -1;
      });
      // Right after the options bar, so Tab goes from the bar to the results.
      const bar = host.app.querySelector(".bar.ctx");
      if (!strip.isConnected) bar?.after(strip);
      if (bar) watch?.observe(bar);
      place();
      later();
      // The current one stays in view when there are more than fit.
      const cur = strip.children[at] as HTMLElement | undefined;
      if (cur && (cur.offsetLeft < strip.scrollLeft || cur.offsetLeft + cur.offsetWidth > strip.scrollLeft + strip.clientWidth)) {
        strip.scrollLeft = cur.offsetLeft - (strip.clientWidth - cur.offsetWidth) / 2;
      }
      if (cur && (cur.offsetTop < strip.scrollTop || cur.offsetTop + cur.offsetHeight > strip.scrollTop + strip.clientHeight)) {
        strip.scrollTop = cur.offsetTop - (strip.clientHeight - cur.offsetHeight) / 2;
      }
    },
    remove() {
      watch?.disconnect();
      cancelAnimationFrame(frame);
      if (strip.isConnected) {
        strip.remove();
        host.refit();
      }
      shown = null;
    },
    place,
  };
}

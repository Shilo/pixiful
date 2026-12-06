/**
 * The result strip (docs/research/ai/industry-benchmark.md §4, R3): with two
 * or more results, their thumbnails float beside the options bar as a listbox
 * named "Results". A click pages to one, ← → Home End page, Enter keeps, Esc
 * goes to the canvas. More than eight (Pro returns up to 64) make a compact
 * grid that scrolls, where ↑ ↓ move a row. Loaded by import() the first time a
 * run leaves two results.
 */
import { h } from "../dom.js";
import { placeBeside } from "./ai-hints.js";

type Raster = { width: number; height: number; data: ArrayLike<number> };

/** Its styles, adopted by the surface when this part loads. */
export const STRIP_CSS = /* css */ `
/* ---------------------------------------------------------------- the result strip (two or more results) */
.ai-strip {
  position: absolute; z-index: 3; box-sizing: border-box; display: flex; gap: 4px; padding: 4px;
  max-width: min(calc(100% - 16px), 364px); overflow-x: auto; scrollbar-width: none; overscroll-behavior: contain;
  background: var(--pixiful-surface); -webkit-backdrop-filter: var(--pixiful-blur); backdrop-filter: var(--pixiful-blur);
  border: 0.5px solid var(--pixiful-border); border-radius: 12px; box-shadow: var(--pixiful-shadow);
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
/* More than eight: a grid of up to four rows that scrolls, so 64 candidates can be scanned. */
.ai-strip.ai-grid {
  display: grid; grid-template-columns: repeat(auto-fill, 40px); inline-size: min(calc(100% - 16px), 364px);
  max-block-size: 180px; overflow: hidden auto;
}
@media (pointer: coarse) { .ai-strip.ai-grid { grid-template-columns: repeat(auto-fill, 44px); max-block-size: 196px; } }
@media (prefers-reduced-motion: no-preference) { .ai-strip { animation: pe-fade var(--pixiful-dur) var(--pixiful-ease); } }
`;

export interface StripHost {
  readonly app: HTMLElement;
  /** Show result `i` (wrapping). */
  page(i: number): void;
  keep(): void;
  /** Esc: to the canvas, as from the field (a second Esc discards there). */
  leave(): void;
  /** Press and hold a thumbnail to see the picture before. */
  hold(el: HTMLElement): void;
  /** A result's pixels on a canvas of their own size. */
  canvas(raster: Raster): HTMLCanvasElement;
  /** Where the artwork is on screen, to keep the thumbnails off it; null when unknown. */
  art(): DOMRect | null;
}

export interface Strip {
  /** The thumbnails (one raster per result) with `at` current; rebuilt only when `rasters` is a new list. */
  sync(rasters: readonly (Raster | undefined)[], at: number): void;
  remove(): void;
  place(): void;
}

export function createStrip(host: StripHost): Strip {
  const strip = h("div", { class: "ai-strip", role: "listbox", "aria-label": "Results", "aria-orientation": "horizontal" });
  const thumbs = new WeakMap<object, HTMLCanvasElement>();
  let shown: readonly unknown[] | null = null;
  let at = 0;
  /** Thumbnails per row: all of them in a strip, as many as share the first one's row in a grid. */
  const cols = () => {
    const kids = [...strip.children] as HTMLElement[];
    const i = kids.findIndex((el) => el.offsetTop !== kids[0]!.offsetTop);
    return i < 0 ? kids.length : i;
  };
  strip.addEventListener("keydown", (ev) => {
    const n = strip.children.length;
    const k = ev.key;
    // In a grid ↑ ↓ move a row (staying put at the edge); in a strip they step like ← →.
    const row = strip.classList.contains("ai-grid") ? cols() : 1;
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
  const place = () => {
    const bar = [".bar.ctx", ".palette"].map((q) => host.app.querySelector<HTMLElement>(q)).find((el) => el?.offsetWidth);
    if (!strip.isConnected || !bar) return;
    placeBeside(strip, host.app, bar.getBoundingClientRect(), true);
    // Over the artwork: beside it, then above or below it, where it fits in the stage; else it stays by the bar.
    const art = host.art();
    const stage = host.app.querySelector(".stage")?.getBoundingClientRect();
    const s = strip.getBoundingClientRect();
    const over = (r: { left: number; top: number; right: number; bottom: number }) => !!art && r.left < art.right && r.right > art.left && r.top < art.bottom && r.bottom > art.top;
    if (!art || !stage || !over(s)) return;
    const a = host.app.getBoundingClientRect();
    const midY = Math.max(stage.top + 8, Math.min(art.top + (art.height - s.height) / 2, stage.bottom - 8 - s.height));
    const midX = Math.max(stage.left + 8, Math.min(art.left + (art.width - s.width) / 2, stage.right - 8 - s.width));
    // Never over the bar, the tools or any other floating group either.
    const chrome = [...host.app.querySelectorAll<HTMLElement>(":scope > .float")].filter((el) => el.offsetWidth).map((el) => el.getBoundingClientRect());
    const blocked = (r: { left: number; top: number; right: number; bottom: number }) => chrome.some((c) => r.left < c.right + 4 && r.right > c.left - 4 && r.top < c.bottom + 4 && r.bottom > c.top - 4);
    for (const [x, y] of [[art.right + 12, midY], [art.left - 12 - s.width, midY], [midX, art.top - 12 - s.height], [midX, art.bottom + 12]]) {
      const r = { left: x!, top: y!, right: x! + s.width, bottom: y! + s.height };
      if (r.left < stage.left + 8 || r.right > stage.right - 8 || r.top < stage.top + 8 || r.bottom > stage.bottom - 8 || over(r) || blocked(r)) continue;
      strip.style.left = `${r.left - a.left}px`;
      strip.style.top = `${r.top - a.top}px`;
      strip.style.bottom = "";
      return;
    }
  };
  return {
    sync(rasters, i) {
      at = i;
      if (shown !== rasters) {
        shown = rasters;
        const grid = rasters.length > 8;
        strip.classList.toggle("ai-grid", grid);
        strip.setAttribute("aria-orientation", grid ? "vertical" : "horizontal");
        strip.replaceChildren(...rasters.map((r, n) => {
          let c = r && thumbs.get(r);
          if (r && !c) thumbs.set(r, c = host.canvas(r));
          const opt = h("div", { role: "option", class: "ai-thumb", "aria-label": `Result ${n + 1}`, onclick: () => host.page(n) }, c);
          host.hold(opt);
          return opt;
        }));
      }
      [...strip.children].forEach((el, n) => {
        el.setAttribute("aria-selected", String(n === at));
        (el as HTMLElement).tabIndex = n === at ? 0 : -1;
      });
      // Right after the options bar, so Tab goes from the bar to the results.
      if (!strip.isConnected) host.app.querySelector(".bar.ctx")?.after(strip);
      place();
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
      strip.remove();
      shown = null;
    },
    place,
  };
}

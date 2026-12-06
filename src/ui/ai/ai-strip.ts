/**
 * The result strip (docs/research/ai/industry-benchmark.md §4, R3): with two
 * or more results, their thumbnails float beside the options bar as a listbox
 * named "Results". A click pages to one, ← → Home End page, Enter keeps, Esc
 * goes to the canvas. Loaded by import() the first time a run leaves two results.
 */
import { h } from "../dom.js";
import { placeBeside } from "./ai-hints.js";

type Raster = { width: number; height: number; data: ArrayLike<number> };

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
  strip.addEventListener("keydown", (ev) => {
    const n = strip.children.length;
    const k = ev.key;
    const to = k === "ArrowLeft" || k === "ArrowUp" ? at - 1 : k === "ArrowRight" || k === "ArrowDown" ? at + 1 : k === "Home" ? 0 : k === "End" ? n - 1 : null;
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
    if (strip.isConnected && bar) placeBeside(strip, host.app, bar.getBoundingClientRect(), true);
  };
  return {
    sync(rasters, i) {
      at = i;
      if (shown !== rasters) {
        shown = rasters;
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
    },
    remove() {
      strip.remove();
      shown = null;
    },
    place,
  };
}

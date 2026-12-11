/**
 * Pictures attached to Generate (pasted into the focused prompt, dropped on the bar, or picked from
 * ▾ › Attach picture…): sized in the browser, shown as small tokens in the bar, dimmed with the
 * reason where the chosen model or request can't use them. Session-only: never in the drawing, its
 * history or storage. Loaded by import() the first time a picture is attached.
 */
import type { AiActionInfo, AiModelInfo, AiRaster, AiScope } from "../../ai/types.js";
import { actionPictures, attachRoles, planPictures, roleOf } from "../../ai/ai-attach.js";
import type { AiHost } from "./ai-surface.js";
import { decodeImage, h, icon, tip } from "./ai-kit.js";
import { KEYS } from "./ai-hints.js";

export const PICS_CSS = `
.ai-pics { flex: 0 1 auto; display: flex; gap: 2px; min-width: 0; overflow-x: auto; scrollbar-width: none; }
.ai-pic { flex: none; display: inline-flex; align-items: center; border-radius: 6px; background: var(--pixiful-fill); }
.ai-pic button { min-width: 0; height: var(--pixiful-ctl); padding: 0 4px; border-radius: 6px; }
.ai-pic canvas { display: block; width: 24px; height: 24px; object-fit: contain; image-rendering: pixelated; }
.ai-pic .ai-pic-x svg { width: 12px; height: 12px; }
.ai-pic select { appearance: none; height: var(--pixiful-ctl); padding: 0 2px; border: 0; border-radius: 6px; background: none; color: inherit; font: inherit; font-size: 11px; cursor: pointer; }
.ai-pic-off canvas, .ai-pic-off .ai-pic-as { opacity: .45; }
.ai-pic-off canvas { filter: grayscale(1); }
.ai-pic-as { padding: 0 4px 0 2px; font-size: 11px; white-space: nowrap; color: var(--pixiful-muted); }
.ai-pic-img { display: inline-flex; align-items: center; gap: 3px; }
.ai-pic-img { position: relative; }
.ai-pic-img.ai-noted::after { content: ""; position: absolute; right: 2px; top: 2px; width: 5px; height: 5px; border-radius: 50%; background: var(--pixiful-accent); }
.ai-pic-note { width: 150px; height: var(--pixiful-ctl); padding: 0 4px; border: 0; border-radius: 6px; background: var(--pixiful-bg, transparent); color: inherit; font: inherit; font-size: 12px; }
.ai-bar.ai-drop { outline: 2px dashed var(--pixiful-accent); outline-offset: -2px; }
@media (pointer: coarse) { .ai-pic button, .ai-pic select, .ai-pic-note { min-width: 44px; height: 44px; } }
@container pe (max-width: 455px) { .ai-pics { max-width: 92px; } }
`;

/** A picture as attached: its pixels, and what it is used as where the model asks (a look, or content). */
export interface Pic { readonly image: AiRaster; role?: "look" | "content"; note: string; noting?: boolean; thumb?: HTMLCanvasElement }

/** What the tokens read from the surface and call back (the surface passes itself). */
export interface PicSurface {
  readonly host: AiHost;
  readonly pics: Pic[];
  readonly clips: HTMLElement;
  /** The model that runs now (another effort while it is the one that can use the pictures). */
  readonly choice: { model: AiModelInfo } | null;
  /** The model the person chose. */
  readonly picked: { model: AiModelInfo } | null;
  readonly catalog: ReadonlyArray<{ models: readonly AiModelInfo[] }>;
  readonly action: AiActionInfo | null;
  readonly input: HTMLTextAreaElement;
  /** The kind of request Generate would send now (create, layer, selection). */
  kind(model?: AiModelInfo): AiScope | undefined;
  /** Added, removed or used as something else. */
  picsChanged(): void;
  /** A caption typed: what Try again repeats is no longer this request. */
  picsNoted(): void;
}

/** At most this many are kept attached (the rest refused): more than any model takes. */
const MOST = 8;
const MAX = 512;
const MIN = 64;

/** Every `n` × `n` block one color: pixel art drawn at a whole scale. */
function blocky(px: Uint32Array, w: number, hgt: number, n: number): boolean {
  if (w % n || hgt % n) return false;
  for (let y = 0; y < hgt; y++) for (let x = 0; x < w; x++) if (px[y * w + x] !== px[(y - (y % n)) * w + x - (x % n)]) return false;
  return true;
}

/** Nearest neighbor to `w` × `h`. */
function nearest(r: AiRaster, w: number, h: number, px = pictureWords(r.data)): AiRaster {
  const out = new Uint32Array(w * h);
  for (let y = 0; y < h; y++) {
    const row = Math.floor((y * r.height) / h) * r.width;
    for (let x = 0; x < w; x++) out[y * w + x] = px[row + Math.floor((x * r.width) / w)]!;
  }
  return { width: w, height: h, data: new Uint8ClampedArray(out.buffer) };
}

/** Synchronous sampling only reads the input. Copy solely when a word view cannot use its offset. */
function pictureWords(bytes: AiRaster["data"]): Uint32Array {
  if (bytes.byteOffset % 4 || bytes.byteLength % 4) return new Uint32Array(bytes.slice().buffer);
  return new Uint32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4);
}

/** Area average with alpha weighting (no dark fringes), for a photo or a shrink that isn't by a whole step. */
function smooth(r: AiRaster, w: number, h: number): AiRaster {
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    const y0 = Math.floor((y * r.height) / h), y1 = Math.max(y0 + 1, Math.floor(((y + 1) * r.height) / h));
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor((x * r.width) / w), x1 = Math.max(x0 + 1, Math.floor(((x + 1) * r.width) / w));
      let R = 0, G = 0, B = 0, A = 0;
      for (let sy = y0; sy < y1; sy++) for (let sx = x0; sx < x1; sx++) {
        const i = (sy * r.width + sx) * 4, a = r.data[i + 3]!;
        R += r.data[i]! * a; G += r.data[i + 1]! * a; B += r.data[i + 2]! * a; A += a;
      }
      const o = (y * w + x) * 4;
      if (A) out.set([R / A, G / A, B / A, A / ((x1 - x0) * (y1 - y0))], o);
    }
  }
  return { width: w, height: h, data: out };
}

/**
 * A picture sized for a model: at most 512 px on its longer side (pixel art drawn at a whole scale
 * keeps one pixel per block; anything else is averaged), and under 64 px scaled up whole, nearest
 * neighbor, so a model never sees a blur.
 */
export function fitPicture(r: AiRaster): AiRaster {
  const side = Math.max(r.width, r.height);
  if (side > MAX) {
    const px = pictureWords(r.data);
    for (let n = Math.ceil(side / MAX); n <= 32; n++) if (blocky(px, r.width, r.height, n)) return nearest(r, r.width / n, r.height / n, px);
    const k = side / MAX;
    return smooth(r, Math.max(1, Math.round(r.width / k)), Math.max(1, Math.round(r.height / k)));
  }
  if (side >= MIN) return r;
  const s = Math.ceil(MIN / side);
  return nearest(r, r.width * s, r.height * s);
}

/** Adds image files as pictures; never refused for the model (those it can't use dim), only past a few. */
export async function addPictures(s: PicSurface, files: readonly Blob[]): Promise<void> {
  const room = Math.max(0, MOST - s.pics.length);
  let added = 0;
  for (const f of files.slice(0, room)) {
    try {
      const b = await decodeImage(f);
      s.pics.push({ image: fitPicture({ width: b.width, height: b.height, data: b.bytes() }), note: "" });
      added++;
    } catch {
      s.host.notify(s.host.t("aiPics.unreadable"), "error");
    }
  }
  if (files.length > room) s.host.notify(s.host.t("aiPics.noRoom", { most: MOST, count: files.length - room }));
  if (!added) return;
  s.picsChanged();
  s.host.announce(s.host.t("aiPics.attached", { count: added }));
}

/** The tokens in the bar: each picture, what it is used as where that applies, × to remove it; dimmed, with why, where this request won't send it. */
export function renderPics(s: PicSurface, shown: boolean): void {
  const el = s.clips;
  el.hidden = !shown || !s.pics.length;
  if (el.hidden) return el.replaceChildren();
  const t = s.host.t;
  // Facts in a row, joined as the language joins them ("a, b, c" in English).
  const listed = new Intl.ListFormat(s.host.locale(), { style: "short", type: "unit" });
  const m = s.choice?.model;
  const kind = s.kind();
  const words = !!s.input.value.trim();
  // What each picture is used as for this request (an action's own, else the model's), shown on its chip.
  const plan = s.action ? actionPictures(s.action, s.pics) : planPictures(m, kind, words, s.pics);
  // Look or content, where a tier of this provider asks (the bar moves to it for content pictures): a create, or an edit it redraws.
  const family = (m && s.catalog.find((x) => x.models.includes(m))?.models) || (m ? [m] : []);
  const ruled = s.action ? undefined : family.find((x) => attachRoles(x, kind, words, s.pics.length));
  const roles = !!ruled;
  // The words for each role are the provider's (the chip's tag).
  const said = ruled?.attachments?.as;
  const drop = (i: number) => {
    s.pics.splice(i, 1);
    s.picsChanged();
    (el.querySelectorAll<HTMLElement>(".ai-pic-img")[Math.min(i, s.pics.length - 1)] ?? s.input).focus();
  };
  el.replaceChildren(...s.pics.map((p, i) => {
    // Why it stays home and what it is used as: the runtime's words (or the provider's), in the editor's language where they name a message.
    const why = plan.why[i] ? s.host.say(plan.whyText[i]) : "";
    const as = plan.as[i] ? s.host.say(plan.asText[i]) : "";
    const role = roleOf(p, i, kind);
    const number = i + 1;
    const name = t("aiPics.name", { number });
    const size = `${p.image.width} × ${p.image.height}`;
    if (!p.thumb) {
      p.thumb = document.createElement("canvas");
      p.thumb.width = p.image.width;
      p.thumb.height = p.image.height;
      p.thumb.getContext("2d")?.putImageData(new ImageData(new Uint8ClampedArray(p.image.data), p.image.width, p.image.height), 0, 0);
    }
    const note = p.note.trim();
    const img = h("button", { type: "button", class: `ai-pic-img${note ? " ai-noted" : ""}`, "aria-expanded": String(!!p.noting),
      "aria-label": listed.format([name, size, note && t("aiPics.quoted", { note }), roles ? t(role === "look" ? "aiPics.usedAsLook" : "aiPics.usedAsContent") : as && !why ? t("aiPics.usedAs", { role: as }) : "",
        why && t("aiPics.notSent", { why })].filter((x): x is string => !!x)),
      "data-tip": tip(name, undefined, [note && t("aiPics.quoted", { note }), size, why, t("aiPics.captionHint"), t("aiPics.removeKey", KEYS)].filter(Boolean).join(" · ")),
      // A click opens its caption (optional): what the picture is for, in the person's words.
      onclick: () => {
        p.noting = !p.noting;
        s.picsChanged();
        if (p.noting) el.querySelector<HTMLInputElement>(`.ai-pic-note[data-i="${i}"]`)?.focus();
      },
      onkeydown: ((ev: KeyboardEvent) => {
        if (ev.key !== "Delete" && ev.key !== "Backspace") return;
        ev.preventDefault();
        ev.stopPropagation();
        drop(i);
      }) as EventListener }, p.thumb, roles || !as ? null : h("span", { class: "ai-pic-as", "aria-hidden": "true" }, as));
    const use = roles ? h("select", { "aria-label": t("aiPics.useAs", { number }),
      "data-tip": tip(t("aiPics.useAsTip"), undefined, t("aiPics.useAsAbout")),
      onchange: ((ev: Event) => {
        p.role = (ev.target as HTMLSelectElement).value === "content" ? "content" : "look";
        s.picsChanged();
        el.querySelectorAll<HTMLElement>("select")[i]?.focus();
      }) as EventListener },
    // The provider's own word for each role, else the plain one.
    ...(["look", "content"] as const).map((r) => h("option", { value: r, selected: role === r }, said?.[r] === undefined ? t(r === "look" ? "aiPics.role.look" : "aiPics.role.content") : s.host.field(said!, r)))) : null;
    const done = () => {
      if (!p.noting) return;
      p.noting = false;
      s.picsChanged();
    };
    const field = p.noting ? h("input", { type: "text", class: "ai-pic-note", "data-i": String(i), maxlength: "120", value: p.note,
      placeholder: t("aiPics.captionPlaceholder"), "aria-label": t("aiPics.caption", { number }),
      oninput: ((ev: Event) => {
        p.note = (ev.target as HTMLInputElement).value.slice(0, 120);
        s.picsNoted();
      }) as EventListener,
      onkeydown: ((ev: KeyboardEvent) => {
        if (ev.key !== "Enter" && ev.key !== "Escape") return ev.stopPropagation();
        ev.preventDefault();
        ev.stopPropagation();
        done();
        el.querySelectorAll<HTMLElement>(".ai-pic-img")[i]?.focus();
      }) as EventListener,
      onblur: () => setTimeout(done, 0) }) : null;
    return h("span", { class: `ai-pic${why ? " ai-pic-off" : ""}` }, img, field, use,
      h("button", { type: "button", class: "ai-pic-x", "aria-label": t("aiPics.remove", { number }), "data-tip": tip(t("aiPics.removeTip")), html: icon("close"), onclick: () => drop(i) }));
  }));
}

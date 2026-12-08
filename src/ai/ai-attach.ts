/**
 * What a request sends of the pictures attached beside the prompt, read only from the model's
 * `attachments` (never from the editor's own tables), and which effort of a family can use them.
 * The runtime and the Generate bar share it, so the dimmed pictures are exactly the ones not sent.
 * Not an entry: tests import it directly.
 */
import type { AiAttachment, AiModelInfo, AiScope } from "./types.js";
import { caption } from "./ai-captions.js";

/** What a request would do with the attached pictures: those it sends, and per picture why not ("" when sent). */
export interface PicturePlan {
  readonly sent: AiAttachment[];
  readonly why: string[];
  /** Every picture is sent. */
  readonly all: boolean;
}

const count = (n: unknown) => {
  const v = Math.floor(Number(n));
  return v > 0 ? Math.min(v, 16) : 0;
};
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** A picture as sent: its pixels, its role where roles apply, and its caption when it has one. */
const keep = (p: AiAttachment, role?: "look" | "content"): AiAttachment => {
  const note = caption(p);
  return { image: p.image, ...(role && { role }), ...(note && { note }) };
};

/** The most pictures a request of `kind` takes with `model`, with words or without (0: none). */
export function attachMax(model: AiModelInfo | undefined, kind: AiScope | undefined, words = true): number {
  const a = model?.attachments;
  if (!a || !kind) return 0;
  return count(!words && a.wordless?.[kind] !== undefined ? a.wordless[kind] : a.max?.[kind]);
}

/** True when each picture is a look or content for a request of `kind` (the chip's Use as menu). */
export function attachRoles(model: AiModelInfo | undefined, kind: AiScope | undefined, words = true): boolean {
  const r = model?.attachments?.roles;
  return !!kind && !!r && Array.isArray(r.scopes) && r.scopes.includes(kind) && attachMax(model, kind, words) > 0;
}

/** What a request of `kind` with `model` sends of `list`, and why each one left out stays home. */
export function planPictures(model: AiModelInfo | undefined, kind: AiScope | undefined, words: boolean, list: readonly AiAttachment[]): PicturePlan {
  const a = model?.attachments;
  const max = attachMax(model, kind, words);
  const note = String(a?.note ?? "").slice(0, 300);
  const sent: AiAttachment[] = [];
  const why: string[] = [];
  const none = !max ? (kind === "create" || !kind ? (a?.efforts && model ? `${model.label} can't use pictures.` : "This model can't use pictures.") : note || "Pictures can't be used here.") : "";
  if (attachRoles(model, kind, words)) {
    const r = a!.roles!;
    const caps = { look: count(r.look), content: count(typeof r.content === "object" ? r.content?.[kind!] : r.content) };
    const used = { look: 0, content: 0 };
    for (const p of list) {
      const role = p.role === "content" ? "content" : "look";
      const cap = caps[role];
      if (used[role] < cap && sent.length < max) {
        used[role]++;
        sent.push(keep(p, role));
        why.push("");
      } else why.push(!cap ? `${model!.label} uses ${plural(caps.look, "picture")} as a look.`
        : role === "look" ? `Only ${plural(cap, "look is", "looks are")} used here.` : `Only ${plural(cap, "content picture is", "content pictures are")} used here.`);
    }
  } else {
    list.forEach((p, i) => {
      if (i < max) sent.push(keep(p));
      why.push(i < max ? "" : max ? `Only the first ${max === 1 ? "one is" : `${max} are`} used here.` : none);
    });
  }
  return { sent, why, all: sent.length === list.length };
}

/** True where a picture alone is enough: the model takes one without words (`wordless`) for `kind`. */
export function picturesAlone(model: AiModelInfo | undefined, kind: AiScope | undefined): boolean {
  return !!kind && count(model?.attachments?.wordless?.[kind]) > 0;
}

/** The pictures a request of `kind` sends (with words or without). */
export function attachFor(model: AiModelInfo, kind: AiScope, words: boolean, list: readonly AiAttachment[]): AiAttachment[] {
  return planPictures(model, kind, words, list).sent;
}

/**
 * The effort to run with these pictures: the chosen one when it uses them all (or its family has no
 * efforts), else the first later effort that uses them all, else the first later one that uses more.
 * Never a lower effort, never another kind of request. `fits` says whether the canvas suits an effort;
 * one that would use them but doesn't fit is `refused`, and the chosen effort stays.
 */
export function pickEffort(models: readonly AiModelInfo[], chosen: AiModelInfo, kind: AiScope | undefined, words: boolean,
  list: readonly AiAttachment[], fits: (m: AiModelInfo) => boolean = () => true): { model: AiModelInfo; refused?: AiModelInfo } {
  const here = planPictures(chosen, kind, words, list);
  const at = models.indexOf(chosen);
  if (!list.length || here.all || !chosen.attachments?.efforts || at < 0) return { model: chosen };
  const later = models.slice(at + 1).filter((m) => m.attachments?.efforts);
  const best = later.filter((m) => planPictures(m, kind, words, list).all);
  const more = best.length ? best : later.filter((m) => planPictures(m, kind, words, list).sent.length > here.sent.length);
  const ok = more.find(fits);
  return ok ? { model: ok } : more[0] ? { model: chosen, refused: more[0] } : { model: chosen };
}

/**
 * Why `model` can't take the pictures attached, when another of its family can (it is shown disabled
 * with this); null when it can, or when none can (the pictures dim instead).
 */
export function picturesWhy(models: readonly AiModelInfo[], model: AiModelInfo, kind: AiScope | undefined, words: boolean, list: readonly AiAttachment[]): string | null {
  if (!list.length) return null;
  const plan = planPictures(model, kind, words, list);
  if (plan.all || !models.some((m) => m !== model && planPictures(m, kind, words, list).all)) return null;
  return plan.why.find(Boolean) ?? null;
}

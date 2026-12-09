/**
 * What a request sends of the pictures attached beside the prompt, read only from the model's
 * `attachments` (never from the editor's own tables), and which effort of a family can use them.
 * The runtime and the Generate bar share it, so the dimmed pictures are exactly the ones not sent.
 * Not an entry: tests import it directly.
 */
import type { AiActionInfo, AiAttachment, AiModelInfo, AiScope, AiText } from "./types.js";
import { caption } from "./ai-captions.js";

/** What a request would do with the attached pictures: those it sends, and per picture why not ("" when sent). */
export interface PicturePlan {
  readonly sent: AiAttachment[];
  readonly why: string[];
  /** Per picture, what it is used as (the provider's word, "Look", "Reference"), or NOT_USED. */
  readonly as: string[];
  /** `why` and `as` again, each with the catalog message that says it (group `aiCore.pictures`, or the provider's own key). */
  readonly whyText: AiText[];
  readonly asText: AiText[];
  /** Every picture is sent. */
  readonly all: boolean;
}

const count = (n: unknown) => {
  const v = Math.floor(Number(n));
  return v > 0 ? Math.min(v, 16) : 0;
};
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** English words with their message in the catalog group `aiCore.pictures` (a key with a dot is used as it is). */
const text = (message: string, key?: string, vars?: AiText["vars"]): AiText =>
  ({ message, ...(key && message && { key: key.includes(".") ? key : `aiCore.pictures.${key}`, ...(vars && { vars }) }) });
/** A label as a variable: its English words, and its own catalog key beside it when it has one. */
const label = (name: string, o: { readonly label: string; readonly keys?: Readonly<Record<string, string>> }) =>
  ({ [name]: o.label, ...(typeof o.keys?.label === "string" && { [`${name}Key`]: o.keys.label }) });

/** A picture as sent: its pixels, its role where roles apply, and its caption when it has one. */
const keep = (p: AiAttachment, role?: "look" | "content"): AiAttachment => {
  const note = caption(p);
  return { image: p.image, ...(role && { role }), ...(note && { note }) };
};

/** The chip's word for a picture a request doesn't send. */
export const NOT_USED = "Not used";
const notUsed = () => text(NOT_USED, "notUsed");

const word = (v: unknown) => String(v ?? "").slice(0, 24);
/** A provider's word for a sent picture, with the catalog key its `keys` give for that word. */
const wordText = (v: unknown, key: unknown) => text(word(v), typeof key === "string" && key.includes(".") ? key : undefined);

/** The most pictures a request of `kind` takes with `model`, with words or without (0: none). */
export function attachMax(model: AiModelInfo | undefined, kind: AiScope | undefined, words = true): number {
  const a = model?.attachments;
  if (!a || !kind) return 0;
  return count(!words && a.wordless?.[kind] !== undefined ? a.wordless[kind] : a.max?.[kind]);
}

/**
 * True when each picture is a look or content for a request of `kind` with `n` pictures (the chip's Use as menu):
 * on an edit only from `roles.editsFrom` pictures (one picture goes to a reference edit).
 */
export function attachRoles(model: AiModelInfo | undefined, kind: AiScope | undefined, words = true, n = 1): boolean {
  const r = model?.attachments?.roles;
  return !!kind && !!r && Array.isArray(r.scopes) && r.scopes.includes(kind) && attachMax(model, kind, words) > 0 && (kind === "create" || n >= count(r.editsFrom ?? 1));
}

/** A picture's role: the one chosen, else a look, except on an edit where all but the first are content. */
export const roleOf = (p: AiAttachment, i: number, kind: AiScope | undefined): "look" | "content" =>
  p.role ?? (kind !== "create" && i > 0 ? "content" : "look");

/** What a request of `kind` with `model` sends of `list`, and why each one left out stays home. */
export function planPictures(model: AiModelInfo | undefined, kind: AiScope | undefined, words: boolean, list: readonly AiAttachment[]): PicturePlan {
  const a = model?.attachments;
  const max = attachMax(model, kind, words);
  const note = String(a?.note ?? "").slice(0, 300);
  const sent: AiAttachment[] = [];
  const whyText: AiText[] = [];
  const asText: AiText[] = [];
  const said = a?.as;
  const none = max ? text("")
    : kind === "create" || !kind ? (a?.efforts && model ? text(`${model.label} can't use pictures.`, "modelCant", label("model", model)) : text("This model can't use pictures.", "thisModelCant"))
    : note ? text(note, a?.keys?.note?.includes(".") ? a.keys.note : undefined) : text("Pictures can't be used here.", "cantHere");
  if (attachRoles(model, kind, words, list.length)) {
    const r = a!.roles!;
    const caps = { look: count(r.look), content: count(typeof r.content === "object" ? r.content?.[kind!] : r.content) };
    const used = { look: 0, content: 0 };
    for (const [i, p] of list.entries()) {
      const role = roleOf(p, i, kind);
      const cap = caps[role];
      if (used[role] < cap && sent.length < max) {
        used[role]++;
        sent.push(keep(p, role));
        whyText.push(text(""));
        asText.push(wordText(said?.[role], said?.keys?.[role]));
      } else asText.push(notUsed()), whyText.push(!cap ? text(`${model!.label} uses ${plural(caps.look, "picture")} as a look.`, "usesLooks", { ...label("model", model!), count: caps.look })
        : role === "look" ? text(`Only ${plural(cap, "look is", "looks are")} used here.`, "onlyLooks", { count: cap })
        : text(`Only ${plural(cap, "content picture is", "content pictures are")} used here.`, "onlyContent", { count: cap }));
    }
  } else {
    // The same order as the words: without a prompt first, then the kind's, then the one for all.
    const path = !words && kind && said?.wordless?.[kind] ? `wordless.${kind}` : kind && said?.kinds?.[kind] ? `kinds.${kind}` : "all";
    const use = wordText((!words && kind && said?.wordless?.[kind]) || (kind && said?.kinds?.[kind]) || said?.all, said?.keys?.[path]);
    list.forEach((p, i) => {
      if (i < max) sent.push(keep(p));
      whyText.push(i < max ? text("") : max ? text(`Only the first ${max === 1 ? "one is" : `${max} are`} used here.`, "onlyFirst", { count: max }) : none);
      asText.push(i < max ? use : notUsed());
    });
  }
  return { sent, why: whyText.map((t) => t.message), as: asText.map((t) => t.message), whyText, asText, all: sent.length === list.length };
}

/** True where a picture alone is enough: the model takes one without words (`wordless`) for `kind`. */
export function picturesAlone(model: AiModelInfo | undefined, kind: AiScope | undefined): boolean {
  return !!kind && count(model?.attachments?.wordless?.[kind]) > 0;
}

/** What an action sends of `list` (its `pictures`: the first `max`), and why each one left out stays home. */
export function actionPictures(action: AiActionInfo, list: readonly AiAttachment[]): PicturePlan {
  const max = count(action.pictures?.max);
  const use = String(action.pictures?.use ?? "").slice(0, 80);
  const sent: AiAttachment[] = [];
  const keys = action.pictures?.keys;
  const name = label("action", action);
  const whyText = list.map((p, i) => {
    if (i < max) return sent.push(keep(p)), text("");
    const first = `${action.label} uses ${max === 1 ? "the first picture" : `the first ${max}`}`;
    return !max ? text(`${action.label} doesn't use pictures.`, "actionNone", name)
      : use ? text(`${first} as ${use}.`, "actionUsesAs", { ...name, count: max, use, ...(typeof keys?.use === "string" && { useKey: keys.use }) })
      : text(`${first}.`, "actionUses", { ...name, count: max });
  });
  const asText = list.map((_, i) => (i < max ? wordText(action.pictures?.as, keys?.as) : notUsed()));
  return { sent, why: whyText.map((t) => t.message), as: asText.map((t) => t.message), whyText, asText, all: sent.length === list.length };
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
  return picturesWhyText(models, model, kind, words, list)?.message ?? null;
}

/** `picturesWhy` with the catalog message that says it. */
export function picturesWhyText(models: readonly AiModelInfo[], model: AiModelInfo, kind: AiScope | undefined, words: boolean, list: readonly AiAttachment[]): AiText | null {
  if (!list.length) return null;
  const plan = planPictures(model, kind, words, list);
  if (plan.all || !models.some((m) => m !== model && planPictures(m, kind, words, list).all)) return null;
  return plan.whyText.find((t) => t.message) ?? null;
}

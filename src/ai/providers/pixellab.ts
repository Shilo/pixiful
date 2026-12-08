/**
 * PixelLab v2 adapter (https://api.pixellab.ai/v2, Bearer auth). Raw fetch, no
 * dependencies. Three models and a list of one-shot actions, all as data; the
 * endpoint follows from the inputs present. See docs/architecture/ai-providers.md
 * §4.1 and docs/research/ai/pixellab-api.md.
 */
import { baseUrl, withKey } from "../ai-error.js";
import { errorText, fail, http, poll, redact, statusCode, type HttpOptions } from "../ai-http.js";
import { snapToPalette } from "../ai-normalize.js";
import { fitSource, type Size } from "../ai-image.js";
import { caption, captionLine, withCaptions } from "../ai-captions.js";
import { runParts, splitEven } from "../ai-parts.js";
import { addCost, centered, enhanceBody, enhancedText, fitted, inside, padSize, sideBySide, toCost, type PixelLabUsage as Usage } from "./pixellab-util.js";
import type {
  AiAccount,
  AiActionInfo,
  AiAttachment,
  AiAttachmentInfo,
  AiCost,
  AiEnhanceInfo,
  AiLimits,
  AiModelInfo,
  AiOptionInfo,
  AiOutputImage,
  AiProvider,
  AiRaster,
  AiRequest,
  AiResult,
  AiRunContext,
  AiTierInfo,
  AiWarning,
} from "../types.js";

const LABEL = "PixelLab";

// ───────── catalog keys ─────────
//
// This adapter has no language: its English text is what hosts and logs get. Beside every piece of it that the
// editor shows is the key of the same words in the editor's catalogs (`aiProviderPixellab` in src/locales/en.json),
// which the editor translates where it displays. test/unit/ai-catalog.test.ts holds the two together.

/** The catalog group of this adapter's words. */
const K = "aiProviderPixellab.";

/** The last part of a key, from English words or an id: "Black outline" and "black-outline" are `blackOutline`. */
const camel = (s: string) => s.replace(/[^A-Za-z0-9]+(.)?/g, (_all, c?: string) => (c ?? "").toUpperCase()).replace(/^./, (c) => c.toLowerCase());

/** True for text that holds words; a number, a price or "2×2" needs no translation. */
const hasWords = (v: unknown): v is string => typeof v === "string" && /[a-z]/i.test(v);

/** `o` with the catalog keys of its text fields: `<base>.<field>` for each field that holds words. */
function worded<T extends object>(base: string, o: T): T & { keys: Record<string, string> } {
  const keys: Record<string, string> = {};
  for (const f of ["label", "description", "promptHint", "hint", "costHint", "note", "use", "as"]) {
    if (hasWords((o as Record<string, unknown>)[f])) keys[f] = `${K}${base}.${f}`;
  }
  return { ...o, keys };
}

/** An option is named in the catalog by its label ("Facing now" is `option.facingNow`): two options share an id. */
const option = (o: AiOptionInfo): AiOptionInfo => worded(`option.${camel(o.label)}`, o);
/** An action is named by its id (`action.removeBackground`), or by `name` where a tier words it differently. */
const action = (a: AiActionInfo, name = camel(a.id)): AiActionInfo => worded(`action.${name}`, a);
const model = (name: string, m: AiModelInfo): AiModelInfo => worded(`model.${name}`, m);
const tier = (name: string, t: AiTierInfo): AiTierInfo => worded(`tier.${name}`, t);
/** Attached pictures: the note, and each of the chips' words by its place in `as` (`pictures.as.look`). */
function pics(p: AiAttachmentInfo): AiAttachmentInfo {
  const keys: Record<string, string> = {};
  for (const [k, v] of Object.entries(p.as ?? {})) {
    for (const [sub, word] of typeof v === "string" ? [["", v]] : Object.entries(v as Record<string, string>)) keys[sub ? `${k}.${sub}` : k] = `${K}pictures.as.${camel(word!)}`;
  }
  return worded("pictures", p.as ? { ...p, as: { ...p.as, keys } } : p);
}
/** The catalog message of an error (`error.<name>`), for `fail()`'s init. */
const named = (name: string, vars?: Readonly<Record<string, unknown>>) => ({ key: `${K}error.${name}`, ...(vars && { vars }) });
const JOB_TIMEOUT = 600_000;
/** The Pro and Pro Flash models' prompt limit (caption lines included). */
const PRO_WORDS = 2000;
/** Make it move: an attached picture is the pose it ends on (both animate endpoints take last_frame). */
const END_POSE = worded("pictures.lastFrame", { max: 1, use: "the last frame", as: "Last frame" });
/** Fill in between: an attached picture is the frame it ends on, instead of the next one. */
const END_FRAME = worded("pictures.endFrame", { max: 1, use: "the end frame", as: "End" });
/**
 * Enhance prompt (docs/research/ai/pixellab-api.md): a create goes to the Pixen enhancer, a change to image-to-text
 * shown the art, Make it move to the animation enhancer. Measured live (7–8 December 2026): $0.00026–0.0005 for the
 * Pixen enhancer and image-to-text, $0.0006–0.0010 for the animation enhancer.
 */
const ENHANCE: AiEnhanceInfo = worded("enhance", { costHint: "under 0.1¢" });
const ENHANCE_MOVE: AiEnhanceInfo = worded("enhanceMove", { costHint: "about 0.1¢" });
/** `prompt` with `line` after it, unless that passes the Pro limit. */
const withLine = (prompt: string, line: string) => (!prompt ? line : prompt.length + line.length < PRO_WORDS ? `${prompt}\n${line}` : prompt);

type Fit = "exact" | "resample";
type B64 = { type: "base64"; base64: string; format: "png" };
type Img = { base64?: string; width?: number; height?: number };
type Reply = {
  usage?: Usage;
  image?: Img;
  images?: Img[];
  background_job_id?: string;
};
type Job = {
  status?: string;
  usage?: Usage;
  last_response?: {
    image?: Img;
    images?: Img[];
    queue_position?: number;
    estimated_wait_seconds?: number;
    billing_usage?: Usage;
    error?: unknown;
    detail?: unknown;
  } | null;
};

// ───────── model and action data ─────────

/** A choice is an API value, or an API value with the words an artist would use for it (`false` after them: a product's name, never translated). */
type Pick = string | readonly [value: string, label: string, words?: false];

/**
 * A choice list; with no default, the first entry is "" (`none`, "Automatic" unless named). Its choices are named
 * in the catalog under the option (`option.outline.choice.blackOutline`); the directions and the views, which
 * several options list, are named once (`direction.down`, `view.side`).
 */
const choice = (id: string, label: string, values: readonly Pick[], hint?: string, def = "", none = "Automatic"): AiOptionInfo => {
  const pool = values === DIRECTIONS ? "direction" : values === VIEWS ? "view" : `option.${camel(label)}.choice`;
  const picked = (value: string, words: string, name = true) => ({ value, label: words, ...(name && hasWords(words) && { keys: { label: `${K}${pool}.${camel(words)}` } }) });
  return option({
    id,
    label,
    type: "choice",
    default: def,
    choices: [...(def ? [] : [picked("", none)]), ...values.map((v) => typeof v === "string"
      ? picked(v, v[0]!.toUpperCase() + v.slice(1))
      : picked(v[0], v[1], v[2] !== false))],
    ...(hint ? { hint } : {}),
  });
};

/** The API's compass names, in the words people use for a sprite: south faces the viewer. */
const DIRECTIONS: readonly Pick[] = [
  ["south", "Down"], ["south-east", "Down-right"], ["east", "Right"], ["north-east", "Up-right"],
  ["north", "Up"], ["north-west", "Up-left"], ["west", "Left"], ["south-west", "Down-left"],
];
const VIEWS: readonly Pick[] = [["side", "Side"], ["low top-down", "Top-down"], ["high top-down", "High top-down"]];
const VIEW = choice("view", "View", VIEWS, "The camera angle.");
const FACING = choice("direction", "Facing", DIRECTIONS, "Which way the subject faces.");

/** Pixel art's style words: its create endpoint takes them; the edit (edit-image-pixen) takes none. */
const STYLE: readonly AiOptionInfo[] = [
  choice("outline", "Outline", [
    ["single color black outline", "Black outline"], ["single color outline", "Colored outline"],
    ["selective outline", "Soft outline"], ["lineless", "No outline"],
  ]),
  choice("detail", "Detail", [["low detail", "Simple"], ["medium detail", "Medium"], ["highly detailed", "Detailed"]]),
  VIEW,
  FACING,
].map((o) => ({ ...o, scopes: ["create"] }));

/** `target_palette.max_colors` (2–64), on every endpoint that takes a target palette. */
const COLOR_LIMIT = choice("maxColors", "Color limit", ["2", "4", "8", "16", "32", "64"], "At most this many colors in the result.", "", "No limit");
/** A model's Color limit: only its create endpoints take a target palette (the edits and inpaints don't). */
const CREATE_COLOR_LIMIT: AiOptionInfo = { ...COLOR_LIMIT, scopes: ["create"] };

const DITHERING = choice("dithering", "Dithering", ["none", ["2x2", "2×2"], ["4x4", "4×4"], ["8x8", "8×8"]], undefined, "none");

/** Reduce colors, for the picture or for every frame (one shared palette). */
const REDUCE: readonly AiOptionInfo[] = [
  choice("from", "Colors to use", [["count", "Pick a number"], ["auto", "Automatic"], ["palette", "My palette"]], "My palette uses only your palette's colors.", "count"),
  option({ id: "colors", label: "Number of colors", type: "number", min: 2, max: 256, step: 1, default: 16, when: { option: "from", values: ["count"] } }),
  DITHERING,
  option({ id: "ditherStrength", label: "Dithering strength", type: "number", min: 0, max: 10, step: 1, default: 5, when: { option: "dithering", values: ["2x2", "4x4", "8x8"] } }),
];

/** Frames per run of the grid endpoints by the padded side (edit-animation-v2: 16, 9, 4; transfer-outfit-v2: 15, 8, 3 besides the reference). */
const EDIT_FRAMES_RUNS = [{ side: 64, frames: 16 }, { side: 80, frames: 9 }, { side: 256, frames: 4 }];
const COPY_LOOK_RUNS = [{ side: 64, frames: 15 }, { side: 80, frames: 8 }, { side: 256, frames: 3 }];

/** Limited by total pixels, not by side (the editor's own canvas limit is 4096). */
const byArea = (maxArea: number, more: Partial<AiLimits> = {}) => ({ maxWidth: 4096, maxHeight: 4096, maxArea, ...more });

const PIXELATE: AiActionInfo = action({
  id: "pixelate",
  label: "Convert to pixel art",
  description: "Turns a painting or photo into pixel art.",
  input: "image",
  prompt: "none",
  output: "image",
  limits: { maxWidth: 2048, maxHeight: 2048, minSide: 16 },
  options: [
    choice("scale", "Pixel size", [["1", "1 pixel"], ["2", "2 pixels"], ["4", "4 pixels"], ["8", "8 pixels"]], "How many canvas pixels each new pixel covers.", "1"),
    option({ id: "fixer", label: "Stay close to the original", type: "boolean", default: false }),
  ],
  costHint: "≈ $0.006–0.012",
});

/** Pro and Pro Flash: the pixel size is found automatically, and words can steer the style. */
const pixelatePro = (costHint: string): AiActionInfo => action({
  ...PIXELATE,
  description: "Turns a painting or photo into pixel art, at the pixel size it finds best.",
  prompt: "optional",
  promptHint: "Style hint (optional), like “soft shading”",
  limits: { maxWidth: 2048, maxHeight: 2048 },
  options: [COLOR_LIMIT],
  costHint,
  timeoutMs: JOB_TIMEOUT,
}, "pixelatePro");

const ACTIONS: readonly AiActionInfo[] = ([
  {
    id: "remove-background",
    label: "Remove background",
    description: "Makes the background transparent.",
    input: "image",
    prompt: "none",
    output: "image",
    limits: { maxWidth: 400, maxHeight: 400 },
    options: [option({ id: "complex", label: "Detailed edges", type: "boolean", default: false, hint: "Slower; better for busy backgrounds." })],
    costHint: "≈ $0.005–0.01",
  },
  PIXELATE,
  {
    id: "animate",
    label: "Make it move",
    description: "Uses this picture as the first frame and adds the new frames at the end.",
    input: "image",
    prompt: "required",
    promptHint: "How it moves, like “walking”",
    maxPromptLength: 1000,
    output: "frames",
    limits: { maxWidth: 256, maxHeight: 256 },
    options: [option({ id: "frames", label: "Frames", type: "number", min: 4, max: 16, step: 2, default: 8 })],
    pictures: END_POSE,
    enhance: ENHANCE_MOVE,
    costHint: "≈ $0.02–0.18",
    timeoutMs: JOB_TIMEOUT,
  },
  {
    id: "rotations",
    label: "Turn to 8 directions",
    description: "Draws the subject facing all eight directions and adds them as new frames at the end.",
    input: "image",
    prompt: "optional",
    promptHint: "Describe the subject (optional)",
    output: "frames",
    limits: { maxWidth: 256, maxHeight: 256 },
    options: [choice("from", "Facing now", DIRECTIONS, undefined, "south")],
    costHint: "≈ $0.03–0.04",
    timeoutMs: JOB_TIMEOUT,
  },
  {
    id: "rotate",
    label: "Turn to face",
    description: "Redraws the subject facing another way.",
    input: "image",
    prompt: "none",
    output: "image",
    limits: { maxWidth: 128, maxHeight: 128 },
    options: [
      choice("from", "Facing now", DIRECTIONS, undefined, "south"),
      choice("to", "Turn to face", DIRECTIONS, undefined, "east"),
      choice("fromView", "View now", VIEWS, undefined, "side"),
      choice("toView", "New view", VIEWS, undefined, "side"),
    ],
    costHint: "≈ $0.01–0.02",
  },
  {
    id: "resize",
    label: "Redraw at a new size",
    description: "Redraws the subject at a new size.",
    input: "image",
    prompt: "required",
    promptHint: "Describe the subject, for example “knight with a sword”",
    output: "image",
    size: "options",
    limits: { maxWidth: 200, maxHeight: 200, minSide: 16 },
    options: [
      option({ id: "width", label: "Width", type: "number", min: 16, max: 200, step: 1, default: 64 }),
      option({ id: "height", label: "Height", type: "number", min: 16, max: 200, step: 1, default: 64 }),
    ],
    costHint: "≈ $0.01–0.02",
  },
  {
    id: "reduce-colors",
    palette: "keep",
    label: "Reduce colors",
    description: "Redraws the image with fewer colors.",
    input: "image",
    prompt: "none",
    output: "image",
    limits: byArea(262_144),
    options: REDUCE,
    costHint: "≈ $0.005",
  },
  {
    id: "clean-up",
    label: "Clean up",
    description: "Removes stray and blurry pixels and sharpens edges.",
    input: "image",
    prompt: "none",
    output: "image",
    limits: byArea(1_048_576),
    options: [choice("strength", "Strength", [["0.1", "Subtle"], ["0.3", "Medium"], ["0.6", "Strong"]], "Stronger redraws more pixels.", "0.1")],
    costHint: "≈ $0.005",
  },
  {
    id: "unzoom",
    label: "Fix upscaled pixel art",
    description: "Finds the real pixel grid in scaled-up pixel art and redraws it cleanly, on a white background.",
    input: "image",
    prompt: "none",
    output: "image",
    limits: byArea(4_194_304, { minSide: 32, minArea: 65_536 }),
    options: [choice("quantize", "Colors", [["0", "Automatic"], ["-1", "Keep all"], "4", "8", "16", "32", "64"], "Keep all keeps every color the scale-down makes.", "0")],
    costHint: "≈ $0.005",
  },
  {
    id: "match-style",
    label: "Draw in this style",
    description: "Draws something new in the style of the image, on a new layer.",
    commit: "new-layer",
    input: "image",
    prompt: "required",
    promptHint: "What to draw in this style",
    output: "image",
    limits: { maxWidth: 512, maxHeight: 512 },
    options: [COLOR_LIMIT],
    costHint: "≈ $0.08–0.15",
    timeoutMs: JOB_TIMEOUT,
  },
  {
    id: "normal-map",
    palette: "keep",
    label: "Make a normal map",
    description: "Makes the lighting map a game engine uses to light this sprite. It goes on a new layer.",
    group: "Redraw",
    commit: "new-layer",
    input: "image",
    prompt: "none",
    output: "image",
    limits: { maxWidth: 512, maxHeight: 512, minSide: 8 },
    options: [
      choice("convention", "Game engine", [["opengl", "Godot, Unity", false], ["directx", "Unreal", false]], "Phaser uses the same maps as Godot and Unity.", "opengl"),
      choice("mode", "Quality", [["lite", "Fast"], ["pro", "Detailed"]], "Detailed plans each part's shape and costs 5 times more.", "lite"),
      choice("kind", "Picture shows", ["character", "object", ["topdown", "Top-down map"], ["side", "Side view"], ["iso", "Isometric"], ["ui", "Interface"]],
        "Set it for side-view, isometric and interface art."),
    ],
    // 0.1–0.5 generations, at about $0.01 each once a plan's are spent.
    costHint: "≈ $0.001–0.005",
    timeoutMs: JOB_TIMEOUT,
  },
  {
    id: "edit-frames",
    label: "Edit all frames",
    description: "Applies the same change to the layer in every frame.",
    input: "frames",
    prompt: "required",
    promptHint: "What to change, for example “give him a red cape”",
    output: "frames",
    limits: { maxWidth: 256, maxHeight: 256 },
    framesPerRun: EDIT_FRAMES_RUNS,
    enhance: ENHANCE,
    costHint: "≈ $0.08–0.15",
    timeoutMs: JOB_TIMEOUT,
  },
  {
    id: "fill-between",
    label: "Fill in between",
    description: "Draws new frames between this frame and the next: 14 for pictures up to 64 pixels, 2 for larger ones.",
    group: "Frames",
    input: "frames",
    insert: "between",
    prompt: "required",
    promptHint: "What happens between them, like “jumping”",
    maxPromptLength: 500,
    output: "frames",
    pictures: END_FRAME,
    limits: { maxWidth: 128, maxHeight: 128 },
    options: [COLOR_LIMIT],
    enhance: ENHANCE,
    costHint: "≈ $0.08",
    timeoutMs: JOB_TIMEOUT,
  },
  {
    id: "copy-look",
    label: "Copy look to all frames",
    description: "Redraws the layer in the other frames to look like this frame, keeping their poses where it can.",
    group: "Frames",
    input: "frames",
    prompt: "optional",
    promptHint: "Anything to keep in mind (optional)",
    output: "frames",
    limits: { maxWidth: 256, maxHeight: 256 },
    framesPerRun: COPY_LOOK_RUNS,
    reference: "current",
    options: [COLOR_LIMIT],
    costHint: "≈ $0.08–0.15",
    timeoutMs: JOB_TIMEOUT,
  },
  {
    id: "reduce-colors-frames",
    palette: "keep",
    label: "Reduce colors in all frames",
    description: "Redraws the layer in every frame with fewer colors, all sharing one palette.",
    group: "Frames",
    input: "frames",
    prompt: "none",
    output: "frames",
    limits: byArea(131_072),
    options: REDUCE,
    costHint: "≈ $0.005",
  },
] satisfies AiActionInfo[]).map((a) => (a === PIXELATE ? a : action(a)));

/** Make it move on Better and Best: animate-pixminimax, up to 40 frames (Fast's is animate-with-text-v3, up to 16). */
const ANIMATE_LONG: AiActionInfo = action({
  ...ACTIONS.find((a) => a.id === "animate")!,
  description: "Uses this picture as the first frame and adds up to 40 new frames at the end. A PixelLab beta that may need a paid plan.",
  promptHint: "How it moves, like “swinging a sword”",
  options: [option({ id: "frames", label: "Frames", type: "number", min: 4, max: 40, step: 4, default: 16 }), FACING, VIEW],
  costHint: "≈ $0.01–0.06",
}, "animateLong");

/** The actions of Better and Best: their own Convert to pixel art and the long Make it move. */
const withPixelate = (p: AiActionInfo) => ACTIONS.map((a) => (a.id === "pixelate" ? p : a.id === "animate" ? ANIMATE_LONG : a));

/** The tiers' names: the models' labels, and every text that names one reads them from here. */
const FAST = "Fast", BETTER = "Better", BEST = "Best";

/** Shown on pictures an edit can't use (Fast's; the bar moves up to Better or Best for them). */
const EDIT_NOTE = `${FAST} can't use pictures when changing art. ${BETTER} takes one, ${BEST} up to 4.`;

/**
 * Attached pictures, by tier: the one table to change (docs/architecture/ai-providers.md §4.1). `max`: with
 * words, by request kind; `wordless`: with an empty prompt; `roles`: look and content, by kind. Fast (Pixen)
 * takes none. Better: one look on a create (create-image-pro-flash style_image); one picture on a layer edit
 * (edit-image-pro-flash method "reference") or a box (inpaint-image-pro-flash with the picture left of the window
 * as context_image), with or without words. Best: up to 4
 * content pictures and 1 look on a create (generate-image-v2); on an edit with words, one picture through
 * edit-images-v2 "edit_with_reference", or more redrawn through generate-image-v2 with the art first (up to 3
 * and a look). Live (7 December 2026): both reference edits used the picture with a description that asked for
 * it (an earlier probe with an unrelated texture and prompt had suggested not); edit_with_text ignored it, and
 * edit_with_reference without a description returned the picture itself, so Best takes none without words.
 */
const PICTURES: Readonly<Record<string, AiAttachmentInfo>> = {
  "pixel-art": pics({ max: {}, note: EDIT_NOTE, efforts: true }),
  "pixel-art-pro-flash": pics({
    max: { create: 1, layer: 1, selection: 1 }, wordless: { layer: 1, selection: 1 }, roles: { scopes: ["create"], look: 1, content: 0 },
    as: { look: "Look", content: "Content", kinds: { layer: "Reference", selection: "Context" }, wordless: { layer: "Restyle" } }, note: EDIT_NOTE, efforts: true,
  }),
  "pixel-art-pro": pics({
    max: { create: 5, layer: 4, selection: 4 }, wordless: { layer: 0, selection: 0 },
    // On an edit, one picture goes to the reference edit; two or more to the redraw, the first as the look unless chosen.
    roles: { scopes: ["create", "layer", "selection"], look: 1, content: { create: 4, layer: 3, selection: 3 }, editsFrom: 2 },
    as: { look: "Look", content: "Content", all: "Reference" }, note: EDIT_NOTE, efforts: true,
  }),
};

/** `usage_description` of each attached picture's role. */
const LOOK = "Match this picture's style: its colors, outline, shading and level of detail.";
const CONTENT = "Draw the subject this picture shows.";
/** An edit with pictures on Best: the art sent first, then the pictures (from the live probe's wording). */
const KEEP = "The existing art to keep exactly: same shape, colors and outline.";
const CHANGE = "What to add or change, from the prompt.";
/** A Better box with a picture and no words. */
const PLACE = "Draw what the picture shows inside the masked area.";


/** The three tiers are the three models (their ids stay the saved choice and the host API). */
const TIERS: readonly AiTierInfo[] = [
  tier("fast", { label: FAST, model: "pixel-art" }),
  tier("better", { label: BETTER, model: "pixel-art-pro-flash" }),
  tier("best", { label: BEST, model: "pixel-art-pro" }),
];

const MODELS: readonly AiModelInfo[] = [
  model("fast", {
    id: "pixel-art",
    label: FAST,
    description: "Quick and inexpensive, up to 768 pixels.",
    kind: "pixel",
    edit: "mask",
    transparency: "native",
    palette: "enforce",
    limits: { maxWidth: 768, maxHeight: 768, maxArea: 262_144 },
    // An edit goes up to 256: a box is the edit of its window, and core keeps only the box (Pixen takes no mask).
    editLimits: { maxWidth: 256, maxHeight: 256 },
    maxPromptLength: 500,
    actions: ACTIONS,
    options: STYLE,
    costHint: "≈ $0.006–0.02 per image",
    timeoutMs: JOB_TIMEOUT,
    attachments: PICTURES["pixel-art"]!,
    tiers: TIERS,
    enhance: ENHANCE,
  }),
  model("better", {
    id: "pixel-art-pro-flash",
    label: BETTER,
    description: "Cleaner detail, up to 256 pixels. Also saved to your PixelLab gallery.",
    kind: "pixel",
    edit: "mask",
    transparency: "native",
    palette: "enforce",
    limits: { maxWidth: 256, maxHeight: 256 },
    editLimits: { maxWidth: 256, maxHeight: 256 },
    maxPromptLength: PRO_WORDS,
    actions: withPixelate(pixelatePro("≈ $0.03")),
    options: [
      CREATE_COLOR_LIMIT,
      option({ id: "keepColors", label: "Keep its colors", type: "boolean", default: false, hint: "Keeps to the colors already in the layer.", scopes: ["layer"] }),
    ],
    costHint: "≈ $0.02–0.04 per image",
    timeoutMs: JOB_TIMEOUT,
    attachments: PICTURES["pixel-art-pro-flash"]!,
    tiers: TIERS,
    enhance: ENHANCE,
  }),
  model("best", {
    id: "pixel-art-pro",
    label: BEST,
    description: "The most detail, and slowest. A small new sprite comes back as many choices.",
    kind: "pixel",
    edit: "mask",
    transparency: "native",
    palette: "enforce",
    limits: { maxWidth: 792, maxHeight: 688, maxArea: 262_144 },
    editLimits: { maxWidth: 512, maxHeight: 512 },
    maxCount: 64,
    maxPromptLength: PRO_WORDS,
    actions: withPixelate(pixelatePro("≈ $0.16")),
    options: [CREATE_COLOR_LIMIT],
    costHint: "≈ $0.08–0.15 per run",
    timeoutMs: JOB_TIMEOUT,
    attachments: PICTURES["pixel-art-pro"]!,
    tiers: TIERS,
    enhance: ENHANCE,
  }),
];

// ───────── helpers ─────────

const opt = <T extends boolean | number | string>(r: AiRequest, id: string, d: T): T => {
  const v = r.options?.[id];
  return (typeof v === typeof d ? v : d) as T;
};

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Model style options that are set (non-empty), sent only to the endpoints that take them. */
function style(r: AiRequest, keys: readonly string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const k of keys) {
    const v = r.options?.[k];
    if (typeof v === "string" && v) out[k] = v;
  }
  return out;
}

const tooLarge = (w: number, h: number) =>
  fail("too-large", `${LABEL} can change up to ${w} × ${h} pixels at once. Select a smaller area.`, { detail: `Limit ${w}×${h}`, ...named("tooLarge", { width: w, height: h }) });

function within(s: Size, max: number, maxH = max): void {
  if (s.width > max || s.height > maxH) throw tooLarge(max, maxH);
}

/** Refuses more than `max` pixels in all (across frames when there are several). */
function total(s: Size, max: number, frames = 1): void {
  if (s.width * s.height * frames <= max) return;
  const side = Math.floor(Math.sqrt(max));
  // `area` is the number as the English sentence writes it; `pixels` is the number itself.
  throw fail("too-large", `${LABEL} can change up to ${max.toLocaleString("en-US")} pixels at once${frames > 1 ? " across all frames" : ""}, like ${side} × ${side}. Select a smaller area.`,
    { detail: `Limit ${max} px`, ...named(frames > 1 ? "tooLargeFrames" : "tooLargeArea", { area: max.toLocaleString("en-US"), pixels: max, side }) });
}

/** The frame tier of the grid endpoints: `tiers` is [≤ 64 px, ≤ 80 px, larger]. */
function frameLimit(pad: Size, n: number, tiers: readonly number[]): void {
  const side = Math.max(pad.width, pad.height);
  const most = tiers[side <= 64 ? 0 : side <= 80 ? 1 : side <= 128 || tiers.length < 4 ? 2 : 3]!;
  if (n > most)
    throw fail("too-large", `${LABEL} can work on at most ${most} frame${most === 1 ? "" : "s"} at once at this size.`, { detail: `Limit ${most} frames at ${side} px`, ...named("frameLimit", { count: most }) });
}

// ───────── provider ─────────

export function createPixelLabProvider(key: string, opts: { baseURL?: string } = {}): AiProvider {
  const base = baseUrl(opts.baseURL ?? "https://api.pixellab.ai/v2");
  const headers = { authorization: `Bearer ${key}` };

  function conn(f: typeof fetch): HttpOptions {
    return { fetch: f, key };
  }

  /** A plan or tier refusal (402/403) shows PixelLab's own words instead of the standard text. */
  const own: HttpOptions["mapError"] = (b, init) => {
    const said = redact(errorText(b), key).slice(0, 200);
    return (init.status === 402 || init.status === 403) && said ? fail(statusCode(init.status), said, init) : undefined;
  };

  /** One paid run: chooses the endpoint, submits once, polls jobs, decodes. */
  class Run {
    readonly o: HttpOptions;
    readonly warnings: AiWarning[] = [];
    /** The seed sent to Pro Flash, recorded on each image it returns. */
    seed: number | undefined;
    /** The last endpoint posted to: an action's result names it as the model that answered. */
    endpoint: string | undefined;
    constructor(
      readonly r: AiRequest,
      readonly ctx: AiRunContext,
    ) {
      this.o = conn(ctx.fetch);
    }

    b64 = async (r: AiRaster, pad?: Size): Promise<B64> => ({
      type: "base64",
      base64: await this.ctx.codec.base64(await this.ctx.codec.png(r, pad ? { pad } : {})),
      format: "png",
    });

    /** An attached picture box-downscaled to at most `max` px a side, then padded to sides of at least `min` in multiples of `step` (or onto `pad`). */
    async pic(a: AiAttachment, max: number, step = 1, min = 1, pad?: Size) {
      const { raster } = fitSource(a.image, max);
      const size = pad ?? padSize(raster, min, step);
      return { image: await this.b64(raster, size), size };
    }

    get pics(): readonly AiAttachment[] {
      return this.r.attachments ?? [];
    }

    /** `{ image, size }`, the frame shape of the v2 animation endpoints. */
    sized = async (r: AiRaster, pad: Size) => ({ image: await this.b64(r, pad), size: pad });

    mask = async (pad: Size): Promise<B64> => ({
      type: "base64",
      base64: await this.ctx.codec.base64(await this.ctx.codec.maskPng(this.r.mask!, { change: "white", pad })),
      format: "png",
    });

    /** The palette as a 1×N PNG strip (`color_image`, `palette_image`), when one is set. */
    async strip(): Promise<B64 | undefined> {
      const colors = (this.r.palette?.colors ?? []).slice(0, 256);
      if (!colors.length) return undefined;
      const data = new Uint8ClampedArray(colors.length * 4);
      colors.forEach((c, i) => {
        const n = parseInt(c.slice(1, 7), 16);
        data.set([(n >> 16) & 255, (n >> 8) & 255, n & 255, 255], i * 4);
      });
      return this.b64({ width: colors.length, height: 1, data });
    }

    /** `target_palette`: the palette when it has 2–256 colors (the API's range), and the Color limit when set. */
    palette() {
      const colors = this.r.palette?.colors ?? [];
      const max = Number(this.r.options?.maxColors);
      const p = {
        ...(colors.length >= 2 && colors.length <= 256 && { colors: [...colors] }),
        ...(max >= 2 && max <= 64 && { max_colors: Math.round(max) }),
      };
      return Object.keys(p).length ? { target_palette: p } : {};
    }

    get transparent() {
      return this.r.background === "transparent";
    }

    source(): AiRaster {
      if (!this.r.source) throw fail("unsupported", "This needs an image to work on.", named("needsImage"));
      return this.r.source;
    }

    frames(): readonly AiRaster[] {
      if (!this.r.frames?.length) throw fail("unsupported", "This needs frames to work on.", named("needsFrames"));
      return this.r.frames;
    }

    async go(): Promise<AiResult> {
      const r = this.r;
      if (r.action) return this.action(r.action);
      if (r.frames) throw fail("unsupported");
      switch (r.model) {
        case "pixel-art":
          // A box is the edit of its window; core keeps only the box's pixels (Pixen takes no mask).
          return r.source ? this.editPixen() : this.create();
        case "pixel-art-pro-flash":
          return this.proFlash();
        case "pixel-art-pro":
          // Words with one picture: the reference edit; with more, a redraw through generate-image-v2 (the art as its
          // first reference). A box sends its window either way, and core keeps the box.
          return !r.source || (r.prompt && this.pics.length > 1) ? this.generateV2()
            : r.prompt && this.pics[0] ? this.editImages([r.source], withLine(r.prompt, captionLine(0, caption(this.pics[0]) || "use the reference picture")), this.pics[0])
            : r.mask ? this.inpaintV3() : this.editImages([r.source], r.prompt);
        default:
          throw fail("unsupported", "", { detail: `Unknown model ${r.model}` });
      }
    }

    // ── Pixel art ──

    async create(): Promise<AiResult> {
      const r = this.r;
      const s = r.size;
      // Pixen only, so every Fast result looks alike: a strict palette is matched afterwards by core.
      if (s.width > 768 || s.height > 768 || s.width * s.height > 262_144) throw tooLarge(512, 512);
      const pad = padSize(s, 16, 4, 32);
      if (pad.width * pad.height > 262_144) throw tooLarge(512, 512);
      const area = pad.width * pad.height <= 65_536;
      if (this.transparent && !area) this.warn("background", "PixelLab can't make the background transparent at this size.");
      return this.post("create-image-pixen", pad, {
        description: r.prompt,
        image_size: pad,
        no_background: this.transparent && area,
        ...style(r, ["outline", "detail", "view", "direction"]),
      });
    }

    async editPixen(): Promise<AiResult> {
      within(this.r.size, 256);
      const pad = padSize(this.r.size, 16, 4);
      return this.post("edit-image-pixen", pad, {
        image: await this.b64(this.source(), pad),
        description: this.r.prompt,
        no_background: this.transparent,
      });
    }

    // ── Pro Flash ──

    async proFlash(): Promise<AiResult> {
      const r = this.r;
      within(r.size, 256);
      // Pro Flash takes a whole seed ≥ 0 (default 0); core never chooses one, so each run draws its own, or Try again repeats itself.
      if (!r.source) {
        const pad = padSize(r.size, 16, 4);
        const pic = this.pics[0];
        return this.post("create-image-pro-flash", pad, {
          description: r.prompt,
          image_size: pad,
          no_background: this.transparent,
          // Shrunk to fit the output (never scaled up), sides multiples of 4 from 16.
          ...(pic && { style_image: { ...(await this.pic(pic, inside(pic.image, pad), 4, 16)), usage_description: caption(pic) || LOOK } }),
          ...this.palette(),
          seed: this.newSeed(),
        });
      }
      const pad = padSize(r.size, 32, 4);
      const image = await this.b64(r.source, pad);
      const ref = this.pics[0];
      // A box inpaints its window. With a picture, the context image holds the picture on the left and the window on
      // the right (live 7 December 2026: the picture's subject drawn inside the mask only, the rest kept exactly).
      if (r.mask) {
        const ctx = ref && sideBySide(fitSource(ref.image, 768).raster, centered(r.source, pad));
        const where = ref && captionLine(0, `shown on the left of the context image${caption(ref) ? `: ${caption(ref).replace(/[.!?]$/, "")}` : ""}`);
        const words = r.prompt || (ref ? PLACE : "");
        return this.post("inpaint-image-pro-flash", pad, {
          image,
          mask_image: await this.mask(pad),
          description: where ? withLine(words, where) : words,
          ...(ctx && { context_image: await this.b64(ctx.raster), bounding_box: ctx.box }),
          no_background: this.transparent,
          seed: this.newSeed(),
        });
      }
      // With a picture: method "reference" (live 7 December 2026: it uses the picture with the words, and alone restyles
      // after it). Its caption goes in the description (no field of its own). "Reference art must fit the source canvas":
      // shrunk inside it and centered.
      const description = withCaptions(r.prompt, ref ? [ref] : [], PRO_WORDS);
      return this.post("edit-image-pro-flash", pad, {
        image,
        ...(ref
          ? { method: "reference", reference_image: (await this.pic(ref, Math.min(pad.width, pad.height), 1, 1, pad)).image, ...(description && { description }) }
          : { method: "text", description }),
        no_background: this.transparent,
        ...(opt<boolean>(r, "keepColors", false) && { use_color_palette_correction: true }),
        seed: this.newSeed(),
      });
    }

    // ── Pro ──

    async generateV2(): Promise<AiResult> {
      const r = this.r;
      const s = r.size;
      if (s.width > 792 || s.height > 688 || s.width * s.height > 262_144) throw tooLarge(512, 512);
      const pad = padSize(s, 16);
      const palette = this.palette();
      // Content pictures say what to draw; the look is the style (a picture's role defaults to look). An edit sends
      // the art first, to keep (live 7 December 2026: the same art with the change, drifting slightly; core keeps the box).
      const refs = [];
      if (r.source) refs.push({ ...(await this.pic({ image: this.source() }, 512)), usage_description: KEEP });
      for (const a of this.pics.filter((p) => p.role === "content").slice(0, r.source ? 3 : 4)) refs.push({ ...(await this.pic(a, 512)), usage_description: caption(a) || (r.source ? CHANGE : CONTENT) });
      const look = this.pics.find((p) => p.role !== "content");
      return this.post("generate-image-v2", pad, {
        description: r.prompt,
        image_size: pad,
        no_background: this.transparent,
        ...(refs.length && { reference_images: refs }),
        ...(look && { style_image: { ...(await this.pic(look, 512)), usage_description: caption(look) || LOOK } }),
        ...(palette.target_palette ? { ...palette, style_options: { color_palette: false } } : {}),
      });
    }

    async inpaintV3(): Promise<AiResult> {
      within(this.r.size, 512);
      const pad = padSize(this.r.size, 32);
      return this.post("inpaint-v3", pad, {
        description: this.r.prompt,
        inpainting_image: await this.sized(this.source(), pad),
        mask_image: { image: await this.mask(pad), size: pad },
        no_background: this.transparent,
      });
    }

    /** `edit-images-v2`: one picture (a Pro edit), or a lone frame. */
    /** `ref`: an attached picture, sent as `reference_image` with method "edit_with_reference" (live: "edit_with_text" ignores it). */
    async editImages(frames: readonly AiRaster[], description: string, ref?: AiAttachment): Promise<AiResult> {
      within(this.r.size, 512);
      const pad = padSize(this.r.size, 32);
      frameLimit(pad, frames.length, [16, 9, 4, 1]);
      const edit_images = [];
      for (const f of frames) edit_images.push({ image: await this.b64(f, pad), ...pad });
      const picture = ref && (await this.pic(ref, 512));
      return this.post("edit-images-v2", pad, {
        method: picture ? "edit_with_reference" : "edit_with_text",
        ...(picture && { reference_image: { image: picture.image, ...picture.size } }),
        edit_images,
        image_size: pad,
        description,
        no_background: this.transparent,
      });
    }

    // ── actions ──

    async action(id: string): Promise<AiResult> {
      const r = this.r;
      const s = r.size;
      // An older core checks only the model's prompt length; this action's own limit is checked here, before paying.
      const most = MODELS.find((m) => m.id === r.model)?.actions?.find((a) => a.id === id)?.maxPromptLength;
      if (most && r.prompt.length > most) throw fail("invalid", `Use at most ${most} characters.`, named("promptTooLong", { count: most }));
      switch (id) {
        case "pixelate": {
          if (r.model !== "pixel-art") {
            const flash = r.model === "pixel-art-pro-flash";
            return this.post(flash ? "image-to-pixelart-pro-flash" : "image-to-pixelart-pro", s, {
              image: await this.b64(this.source()),
              ...(r.prompt && { description: r.prompt }),
              ...this.palette(),
              // Pro Flash takes a whole seed ≥ 0 (see proFlash()).
              ...(flash && { seed: this.newSeed() }),
            }, "resample");
          }
          within(s, 2048);
          let scale = Math.max(1, Number(opt(r, "scale", "1")) || 1);
          while (Math.max(s.width, s.height) / scale > 512) scale *= 2;
          const out = { width: Math.max(16, Math.round(s.width / scale)), height: Math.max(16, Math.round(s.height / scale)) };
          const pad = padSize(s, 16);
          const fixer = opt<boolean>(r, "fixer", false);
          return this.post("image-to-pixelart", out, {
            image: await this.b64(this.source(), pad),
            image_size: pad,
            output_size: out,
            fixer,
            // Faithful mode starts from the source, at the top of the spec's useful 100–300 range.
            ...(fixer && { init_image_strength: 300 }),
          }, out.width !== s.width || out.height !== s.height ? "resample" : undefined);
        }
        case "remove-background": {
          within(s, 400);
          return this.post("remove-background", s, {
            image: await this.b64(this.source()),
            image_size: s,
            background_removal_task: opt(r, "complex", false) ? "remove_complex_background" : "remove_simple_background",
            ...(r.prompt ? { text: r.prompt } : {}),
          });
        }
        case "reduce-colors":
        case "reduce-colors-frames": {
          const list = id === "reduce-colors" ? [this.source()] : this.frames();
          total(s, 262_144, list.length);
          const from = opt<string>(r, "from", "count");
          const strip = from === "palette" ? await this.strip() : undefined;
          if (from === "palette" && !strip) throw fail("invalid", "Your palette has no colors yet. Add some, or choose Pick a number.", named("paletteEmpty"));
          const dithering = opt(r, "dithering", "none");
          const images = [];
          for (const f of list) images.push(await this.b64(f));
          // All frames in one call share one palette.
          const res = await this.post("reduce-colors", s, {
            images,
            ...(strip ? { palette_image: strip } : from === "auto" ? {} : { num_colors: clamp(Math.round(opt(r, "colors", 16)), 2, 256) }),
            dithering,
            ...(dithering !== "none" && { dithering_strength: clamp(opt(r, "ditherStrength", 5), 0, 10) }),
          });
          if (!strip) return res;
          // My palette: PixelLab answers with near-duplicates of its colors (live: #c24b40 for #c24a3f), so they are
          // snapped to it exactly here (the action keeps its own colors, so core doesn't snap).
          const pal = (r.palette?.colors ?? []).slice(0, 256).map((c) => {
            const n = parseInt(c.slice(1, 7), 16);
            return (0xff000000 | ((n & 255) << 16) | (n & 0xff00) | ((n >> 16) & 255)) >>> 0;
          });
          const exact = await Promise.all(res.images.map(async (o) => ({
            ...o, image: snapToPalette(o.image instanceof Blob ? await this.ctx.codec.decode(o.image) : o.image, pal),
          })));
          return { ...res, images: exact };
        }
        case "clean-up": {
          total(s, 1_048_576);
          // A choice sends its value as text; a caller may send a number.
          const strength = Number(r.options?.strength ?? 0.1);
          return this.post("correct-pixelart", s, {
            images: [await this.b64(this.source())],
            strength: clamp(Number.isFinite(strength) ? strength : 0.1, 0, 1),
          });
        }
        case "unzoom": {
          if (s.width < 32 || s.height < 32 || s.width * s.height < 65_536)
            throw fail("unsupported", "Fix upscaled pixel art needs an area of at least 256 × 256 pixels, and 32 pixels on each side. Select a larger area or use a bigger canvas.", named("unzoomTooSmall"));
          total(s, 4_194_304);
          // 0 finds a palette, −1 keeps every color, 2–256 is an exact count.
          const q = Math.round(Number(r.options?.quantize ?? 0));
          return this.post("unzoom", s, {
            image: await this.b64(this.source()),
            ...(q === -1 || (q >= 2 && q <= 256) ? { quantize: q } : {}),
          }, "resample");
        }
        case "resize": {
          within(s, 200);
          const size = (v: number) => clamp(Math.round(v), 16, 200);
          const target = { width: size(opt(r, "width", s.width)), height: size(opt(r, "height", s.height)) };
          const pad = padSize(s, 16);
          const color = await this.strip();
          return this.post("resize", target, {
            description: r.prompt,
            reference_image: await this.b64(this.source(), pad),
            reference_image_size: pad,
            target_size: target,
            no_background: this.transparent,
            ...(color ? { color_image: color } : {}),
          }, "exact");
        }
        case "rotate": {
          // Legacy `/rotate`, kept while it works (generate-8-rotations-v3 is the fallback):
          // only square 16, 32, 64 or 128 canvases (live 422 otherwise).
          within(s, 128);
          const side = [16, 32, 64, 128].find((n) => n >= Math.max(s.width, s.height))!;
          const pad = { width: side, height: side };
          const color = await this.strip();
          return this.post("rotate", pad, {
            from_image: await this.b64(this.source(), pad),
            image_size: pad,
            from_direction: opt(r, "from", "south"),
            to_direction: opt(r, "to", "east"),
            from_view: opt(r, "fromView", "side"),
            to_view: opt(r, "toView", "side"),
            ...(color ? { color_image: color } : {}),
          });
        }
        case "rotations": {
          within(s, 256);
          return this.post("generate-8-rotations-v3", s, {
            first_frame: await this.b64(this.source()),
            first_frame_direction: opt(r, "from", "south"),
            ...(r.prompt ? { description: r.prompt } : {}),
            no_background: this.transparent,
          });
        }
        case "animate": {
          within(s, 256);
          // One action, two routes: Fast animates with text (≤ 16 frames), Better and Best with pixminimax (≤ 40).
          const long = r.model !== "pixel-art";
          let frames: number;
          if (long) frames = clamp(Math.round(opt(r, "frames", 16) / 4) * 4, 4, 40);
          else {
            const wanted = clamp(Math.round(opt(r, "frames", 8) / 2) * 2, 4, 16);
            frames = wanted;
            while (frames > 4 && s.width * s.height * frames > 524_288) frames -= 2;
            if (frames !== wanted) this.warn("frames", `PixelLab can make at most ${frames} frames at this size.`, { count: frames });
          }
          const first_frame = await this.b64(this.source());
          // An attached picture is the pose it ends on: fit inside the first frame's size (both take last_frame).
          const end = this.pics[0];
          const last = end ? { last_frame: await this.b64(fitted(end.image, s)) } : {};
          const words = withCaptions(r.prompt, end ? [end] : [], 1000);
          const res = long
            ? await this.post("animate-pixminimax", s, {
              first_frame,
              ...last,
              description: words,
              frame_count: frames,
              no_background: this.transparent,
              ...style(r, ["direction", "view"]),
            }, undefined, own)
            : await this.post("animate-with-text-v3", s, {
              first_frame,
              ...last,
              action: words,
              frame_count: frames,
              no_background: this.transparent,
            });
          // Both jobs answer with first_frame unchanged, then frame_count new frames; the source is already the current frame.
          // With a last_frame, the last of the frame_count new frames is that pose (live check, 8 Dec 2026): it is kept.
          return res.images.length > frames ? { ...res, images: res.images.slice(-frames) } : res;
        }
        case "match-style": {
          within(s, 512);
          const src = this.source();
          return this.post(
            "generate-with-style-v2",
            s,
            {
              style_images: [{ image: await this.b64(src), width: src.width, height: src.height }],
              description: r.prompt,
              no_background: this.transparent,
              ...this.palette(),
            },
            "resample",
          );
        }
        case "normal-map": {
          within(s, 512);
          const kind = opt<string>(r, "kind", "");
          return this.post("normal-map", s, {
            image: await this.b64(this.source()),
            convention: opt(r, "convention", "opengl"),
            mode: opt(r, "mode", "lite"),
            ...(kind && { kind }),
          });
        }
        case "edit-frames": {
          const list = this.frames();
          // edit-animation-v2 keeps 2–16 frames consistent with each other; a lone frame is a plain Pro edit.
          if (list.length < 2) return this.editImages(list, r.prompt);
          within(s, 256);
          const pad = padSize(s, 16);
          // More frames than one run takes: even parts, one after another (round 5; the editor showed the price of all).
          return this.inParts(splitEven(list, runParts({ framesPerRun: EDIT_FRAMES_RUNS }, pad, list.length)), async (part) => {
            const frames = [];
            for (const f of part) frames.push(await this.sized(f, pad));
            const res = await this.post("edit-animation-v2", pad, {
              description: r.prompt,
              frames,
              image_size: pad,
              no_background: this.transparent,
              ...this.palette(),
            });
            // One edited frame per frame sent, in order; any other count can't be matched to the frames.
            if (res.images.length !== part.length) throw fail("bad-response", "", { detail: `${res.images.length} frames for ${part.length}` });
            return res;
          });
        }
        case "fill-between": {
          const list = this.frames();
          // An attached picture is the frame it ends on (then this may be the last frame), else the next frame.
          const end = this.pics[0] ? fitted(this.pics[0].image, s) : list[1];
          if (!list[0] || !end || list.length > 2) throw fail("unsupported", "Fill in between needs this frame and the next one.", named("fillBetweenNeeds"));
          within(s, 128);
          const pad = padSize(s, 16);
          // Only the in-betweens come back: 14 up to 64 px, 2 above.
          return this.post("interpolation-v2", pad, {
            start_image: await this.sized(list[0], pad),
            end_image: await this.sized(end, pad),
            action: withCaptions(r.prompt, this.pics.slice(0, 1), 500),
            image_size: pad,
            no_background: this.transparent,
            ...this.palette(),
          });
        }
        case "copy-look": {
          const list = this.frames();
          if (list.length < 2) throw fail("unsupported", "This needs at least two frames.", named("needsTwoFrames"));
          within(s, 256);
          const at = clamp(Math.floor(r.current ?? 0), 0, list.length - 1);
          const pad = padSize(s, 32);
          // The API wants 2–16 frames besides the reference; with only one other, this frame is sent too.
          const others = list.filter((_, i) => i !== at);
          const send = others.length < 2 ? list : others;
          const reference = await this.sized(list[at]!, pad);
          // More frames than one run takes: even parts, each copying this frame's look.
          const res = await this.inParts(splitEven(send, runParts({ framesPerRun: COPY_LOOK_RUNS }, pad, send.length)), async (part) => {
            const frames = [];
            for (const f of part) frames.push(await this.sized(f, pad));
            const res = await this.post("transfer-outfit-v2", pad, {
              reference_image: reference,
              frames,
              image_size: pad,
              no_background: this.transparent,
              ...(r.prompt && { additional_instructions: r.prompt }),
              ...this.palette(),
            });
            // One image per frame sent, in order, sometimes after the echoed reference; any other count can't be matched.
            if (res.images.length !== part.length && res.images.length !== part.length + 1)
              throw fail("bad-response", "", { detail: `${res.images.length} frames for ${part.length}` });
            return { ...res, images: res.images.slice(-part.length) };
          });
          // This frame stays as it was.
          const images: AiOutputImage[] = [...res.images];
          const mine = { image: list[at]!, fit: "exact" as const };
          if (send === list) images[at] = mine;
          else images.splice(at, 0, mine);
          return { ...res, images };
        }
        default:
          throw fail("unsupported", "", { detail: `Unknown action ${id}` });
      }
    }

    /** `run` for each part in turn: the images in order and the costs added up. */
    async inParts<T>(parts: readonly T[][], run: (part: T[]) => Promise<AiResult>): Promise<AiResult> {
      let out: AiResult | undefined;
      for (const part of parts) {
        const res = await run(part);
        if (!out) out = res;
        else {
          const cost = addCost(out.cost, res.cost);
          out = { ...out, images: [...out.images, ...res.images], ...(cost ? { cost } : {}) };
          if (!cost) delete (out as { cost?: AiCost }).cost;
        }
      }
      return out!;
    }

    // ── transport ──

    newSeed(): number {
      return (this.seed = Math.floor(Math.random() * 2 ** 31));
    }

    /** A warning, with its catalog message `warning.<code>` (code "background": see AiWarning for the sentences core finishes). */
    warn(code: string, message: string, vars?: Readonly<Record<string, unknown>>) {
      this.warnings.push(withKey({ code, message }, `${K}warning.${code}`, vars));
    }

    /** Submits once; a `background_job_id` (from a sync or job endpoint alike) is then polled. */
    async post(path: string, canvas: Size, body: unknown, fit?: Fit, mapError?: HttpOptions["mapError"]): Promise<AiResult> {
      this.ctx.progress({ stage: "sending" });
      this.endpoint = path;
      const reply = (await http<Reply>({ ...this.o, ...(mapError && { mapError }) }, `${base}/${path}`, { headers, json: body, signal: this.ctx.signal })).body;
      if (reply.background_job_id) return this.wait(reply.background_job_id, canvas, fit);
      return this.finish(reply.images ?? (reply.image ? [reply.image] : []), canvas, toCost(reply.usage), fit);
    }

    async wait(id: string, canvas: Size, fit: Fit | undefined): Promise<AiResult> {
      const url = `${base}/background-jobs/${encodeURIComponent(id)}`;
      this.ctx.progress({ stage: "queued" });
      let seen: string | undefined;
      const job = await poll<Job>({
        signal: this.ctx.signal,
        // A job that is gone (404) is lost on PixelLab's side, not a request to word differently.
        read: async () => (await http<Job>({ ...this.o, mapError: (_b, init) => (init.status === 404 ? fail("unavailable", `${LABEL} lost track of this job. Try again.`, { ...init, ...named("jobLost") }) : undefined) }, url, { headers, signal: this.ctx.signal })).body,
        settled: (j) => j.status !== "processing" && j.status !== undefined,
        tick: (j) => {
          const lr = j.last_response;
          const q = lr?.queue_position;
          const eta = lr?.estimated_wait_seconds;
          this.ctx.progress({
            stage: typeof q === "number" && q > 0 ? "queued" : "running",
            ...(typeof q === "number" && q > 0 ? { queuePosition: q } : {}),
            ...(typeof eta === "number" && eta > 0 ? { etaSeconds: eta } : {}),
          });
          // A picture mid-run (edit-image-pixen's message_progress_image; any endpoint that sends one): a preview, read as the result will be.
          const shot = lr?.images?.[0] ?? lr?.image;
          if (j.status === "processing" && shot?.base64 && shot.base64 !== seen) {
            seen = shot.base64;
            void this.outputs([shot], canvas, fit).then(([preview]) => preview && this.ctx.progress({ stage: "running", preview }), () => {});
          }
        },
        // Best effort, without the aborted signal and without keepalive.
        cancel: () => http(this.o, url, { method: "DELETE", headers }),
      });
      const lr = job.last_response ?? {};
      // PixelLab's own reason is passed on as it is, inside this adapter's sentence.
      const reason = jobReason(lr, key);
      if (job.status !== "completed")
        throw fail("unavailable", reason && `PixelLab couldn't finish this: ${reason}`, {
          ...(reason && named("jobFailed", { reason })),
          detail: redact(errorDetail(lr) || `Job ${job.status ?? "failed"}`, key).slice(0, 500),
          // A failed job may still be charged: say what PixelLab says it cost.
          ...((c) => (c ? { cost: c } : {}))(toCost(job.usage ?? lr.billing_usage)),
        });
      const images = lr.images ?? (lr.image ? [lr.image] : []);
      return this.finish(images, canvas, toCost(job.usage ?? lr.billing_usage), fit);
    }

    /** `fit` given: every image is returned as is with that fit. Otherwise a padded canvas is cropped back to the request size. */
    async finish(images: readonly Img[], canvas: Size, cost: AiCost | undefined, fit?: Fit): Promise<AiResult> {
      this.ctx.progress({ stage: "receiving" });
      const r = this.r;
      const out = await this.outputs(images, canvas, fit);
      if (!out.length) throw fail("bad-response");
      const result: { -readonly [K in keyof AiResult]: AiResult[K] } = { images: out, model: (r.action && this.endpoint) || r.model };
      if (cost) result.cost = cost;
      if (this.warnings.length) result.warnings = this.warnings;
      return result;
    }

    /** PixelLab's images as results: as sent, or cropped back out of a padded canvas. */
    async outputs(images: readonly Img[], canvas: Size, fit?: Fit): Promise<AiOutputImage[]> {
      const r = this.r;
      const out: AiOutputImage[] = [];
      const padded = canvas.width !== r.size.width || canvas.height !== r.size.height;
      for (const img of images) {
        if (!img || typeof img.base64 !== "string" || !img.base64) continue;
        const blob = this.ctx.codec.blob(img.base64, "image/png");
        const seed = this.seed !== undefined ? { seed: this.seed } : {};
        if (fit || !padded) {
          out.push({ image: blob, fit: fit ?? "exact", ...seed });
          continue;
        }
        // Something new: the whole canvas, for core to key out and fit around what was drawn (a center crop cut it).
        if (!r.source && !r.frames) {
          out.push({ image: blob, fit: "subject", ...seed });
          continue;
        }
        // Crop the request back out of the padded canvas (same centering as codec.png's pad).
        const full = await this.ctx.codec.decode(blob);
        if (full.width !== canvas.width || full.height !== canvas.height) {
          out.push({ image: full, fit: "resample", ...seed });
          continue;
        }
        const x = (canvas.width - r.size.width) >> 1;
        const y = (canvas.height - r.size.height) >> 1;
        out.push({ image: this.ctx.codec.crop(full, x, y, r.size.width, r.size.height), fit: "exact", ...seed });
      }
      return out;
    }
  }

  return {
    models: () => MODELS,

    async verify({ signal, fetch }) {
      const { body } = await http<{ credits?: { usd?: number }; subscription?: { generations?: number } }>(conn(fetch), `${base}/balance`, { headers, signal });
      const parts: string[] = [];
      const credits = typeof body.credits?.usd === "number" ? body.credits.usd.toFixed(2) : undefined;
      if (credits !== undefined) parts.push(`$${credits} credits`);
      const g = body.subscription?.generations;
      // No subscription generations left is not news while credits pay.
      const left = typeof g === "number" && (g >= 1 || !((body.credits?.usd ?? 0) > 0)) ? Math.floor(g) : undefined;
      if (left !== undefined) parts.push(`${left.toLocaleString("en-US")} generation${left === 1 ? "" : "s"} left`);
      // One catalog message per shape of the line; `generations` is the count as the English line writes it.
      return (parts.length
        ? withKey({ summary: parts.join(" · ") }, `${K}account.${credits === undefined ? "generations" : left === undefined ? "credits" : "both"}`,
          { ...(credits !== undefined && { credits }), ...(left !== undefined && { count: left, generations: left.toLocaleString("en-US") }) })
        : {}) satisfies AiAccount;
    },

    async run(req, ctx) {
      return new Run(req, ctx).go();
    },

    async enhance(r, ctx) {
      if (r.action && !["animate", "edit-frames", "fill-between"].includes(r.action)) throw fail("unsupported", `${LABEL} can't enhance the words for this.`, named("cantEnhance"));
      if (r.action === "animate" && !r.source) throw fail("unsupported", "This needs an image to work on.", named("needsImage"));
      if ((r.action === "edit-frames" || r.action === "fill-between") && !r.frames?.length) throw fail("unsupported", "This needs frames to work on.", named("needsFrames"));
      const { path, body, field } = await enhanceBody(r, ctx.maxLength, async (x) => ctx.codec.base64(await ctx.codec.png(x)));
      const reply = (await http<Record<string, unknown> & { usage?: Usage }>({ ...conn(ctx.fetch), mapError: own }, `${base}/${path}`, { headers, json: body, signal: ctx.signal })).body;
      const prompt = enhancedText(reply, field);
      if (!prompt) throw fail("bad-response");
      const cost = toCost(reply.usage);
      return { prompt, ...(cost && { cost }) };
    },
  };
}

/**
 * Why a job failed, for the person: PixelLab's own text when it is one short
 * plain line (no markup, no JSON), redacted and stripped of control and bidi
 * characters, ending as a sentence; else "" for the standard text. The raw text stays in detail.
 */
function jobReason(lr: { error?: unknown; detail?: unknown }, key: string): string {
  const v = lr.error ?? lr.detail;
  if (typeof v !== "string" || /[\r\n<>{}]/.test(v)) return "";
  const t = redact(v.replace(/[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, ""), key).trim();
  if (!t || t.length > 160) return "";
  return /[.!?]$/.test(t) ? t : `${t}.`;
}

function errorDetail(lr: { error?: unknown; detail?: unknown }): string {
  const v = lr.error ?? lr.detail;
  return typeof v === "string" ? v : v ? JSON.stringify(v) : "";
}

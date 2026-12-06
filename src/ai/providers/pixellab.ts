/**
 * PixelLab v2 adapter (https://api.pixellab.ai/v2, Bearer auth). Raw fetch, no
 * dependencies. Three models and a list of one-shot actions, all as data; the
 * endpoint follows from the inputs present. See docs/architecture/ai-providers.md
 * §4.1 and docs/research/ai/pixellab-api.md.
 */
import { fail, http, poll, redact, type HttpOptions } from "../ai-http.js";
import type {
  AiAccount,
  AiActionInfo,
  AiCost,
  AiModelInfo,
  AiOptionInfo,
  AiOutputImage,
  AiProvider,
  AiRaster,
  AiRequest,
  AiResult,
  AiRunContext,
  AiWarning,
} from "../types.js";

const LABEL = "PixelLab";
const JOB_TIMEOUT = 600_000;

type Size = { width: number; height: number };
type Fit = "exact" | "resample";
type B64 = { type: "base64"; base64: string; format: "png" };
type Usage = { type?: string; usd?: number | null; generations?: number | null } | null | undefined;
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

const choice = (id: string, label: string, values: readonly string[], hint?: string, def = ""): AiOptionInfo => ({
  id,
  label,
  type: "choice",
  default: def,
  choices: [...(def ? [] : [{ value: "", label: "Automatic" }]), ...values.map((v) => ({ value: v, label: v[0]!.toUpperCase() + v.slice(1) }))],
  ...(hint ? { hint } : {}),
});

const DIRECTIONS = ["south", "south-east", "east", "north-east", "north", "north-west", "west", "south-west"] as const;
const VIEWS = ["side", "low top-down", "high top-down"] as const;

const STYLE: readonly AiOptionInfo[] = [
  choice("outline", "Outline", ["single color black outline", "single color outline", "selective outline", "lineless"]),
  choice("detail", "Detail", ["low detail", "medium detail", "highly detailed"]),
  choice("view", "View", VIEWS, "The camera angle."),
  choice("direction", "Facing", DIRECTIONS, "Which way the subject faces."),
];

const ACTIONS: readonly AiActionInfo[] = [
  {
    id: "remove-background",
    label: "Remove background",
    description: "Makes the background transparent.",
    input: "image",
    prompt: "optional",
    promptHint: "What to keep, for example “knight” (optional)",
    output: "image",
    limits: { maxWidth: 400, maxHeight: 400 },
    options: [{ id: "complex", label: "Detailed edges", type: "boolean", default: false, hint: "Slower; better for busy backgrounds." }],
    costHint: "≈ $0.006",
  },
  {
    id: "pixelate",
    label: "Convert to pixel art",
    description: "Turns a painting or photo into pixel art.",
    input: "image",
    prompt: "none",
    output: "image",
    limits: { maxWidth: 2048, maxHeight: 2048, minSide: 16 },
    options: [
      {
        id: "scale",
        label: "Pixel size",
        type: "choice",
        default: "1",
        choices: [
          { value: "1", label: "1 pixel" },
          { value: "2", label: "2 pixels" },
          { value: "4", label: "4 pixels" },
          { value: "8", label: "8 pixels" },
        ],
        hint: "How many canvas pixels each new pixel covers.",
      },
      { id: "fixer", label: "Stay close to the original", type: "boolean", default: false },
    ],
    costHint: "≈ $0.01",
  },
  {
    id: "animate",
    label: "Animate",
    description: "Animates the image as the first frame, as new frames.",
    input: "image",
    prompt: "required",
    promptHint: "The motion, for example “walking” or “swinging a sword”",
    output: "frames",
    limits: { maxWidth: 256, maxHeight: 256 },
    options: [{ id: "frames", label: "Frames", type: "number", min: 4, max: 16, step: 2, default: 8 }],
    costHint: "≈ $0.02 and up",
    timeoutMs: JOB_TIMEOUT,
  },
  {
    id: "rotations",
    label: "8 directions",
    description: "Draws the subject facing all eight directions, as frames.",
    input: "image",
    prompt: "optional",
    promptHint: "Describe the subject (optional)",
    output: "frames",
    limits: { maxWidth: 256, maxHeight: 256 },
    options: [choice("from", "Facing now", DIRECTIONS, undefined, "south")],
    costHint: "≈ $0.02",
    timeoutMs: JOB_TIMEOUT,
  },
  {
    id: "rotate",
    label: "Rotate",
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
    costHint: "≈ $0.01",
  },
  {
    id: "resize",
    label: "Resize",
    description: "Redraws the subject at a new size.",
    input: "image",
    prompt: "required",
    promptHint: "Describe the subject, for example “knight with a sword”",
    output: "image",
    size: "options",
    limits: { maxWidth: 200, maxHeight: 200, minSide: 16 },
    options: [
      { id: "width", label: "Width", type: "number", min: 16, max: 200, step: 1, default: 64 },
      { id: "height", label: "Height", type: "number", min: 16, max: 200, step: 1, default: 64 },
    ],
    costHint: "≈ $0.01",
  },
  {
    id: "reduce-colors",
    label: "Reduce colors",
    description: "Redraws the image with fewer colors.",
    input: "image",
    prompt: "none",
    output: "image",
    limits: { maxWidth: 512, maxHeight: 512, maxArea: 262_144 },
    options: [
      { id: "colors", label: "Colors", type: "number", min: 2, max: 256, step: 1, default: 16 },
      {
        id: "dithering",
        label: "Dithering",
        type: "choice",
        default: "none",
        choices: [
          { value: "none", label: "None" },
          { value: "2x2", label: "2×2" },
          { value: "4x4", label: "4×4" },
          { value: "8x8", label: "8×8" },
        ],
      },
    ],
    costHint: "≈ $0.005",
  },
  {
    id: "clean-up",
    label: "Clean up",
    description: "Removes stray and blurry pixels and sharpens edges.",
    input: "image",
    prompt: "none",
    output: "image",
    limits: { maxWidth: 1024, maxHeight: 1024, maxArea: 1_048_576 },
    options: [{ id: "strength", label: "Strength", type: "number", min: 0, max: 1, step: 0.05, default: 0.1, hint: "Higher values redraw more." }],
    costHint: "≈ $0.005",
  },
  {
    id: "unzoom",
    label: "Fix upscaled pixel art",
    description: "Finds the real pixel grid in scaled-up pixel art and redraws it cleanly, on a white background.",
    input: "image",
    prompt: "none",
    output: "image",
    limits: { maxWidth: 2048, maxHeight: 2048, maxArea: 4_194_304, minSide: 32 },
    costHint: "≈ $0.005",
  },
  {
    id: "match-style",
    label: "Draw in this style",
    description: "Draws something new in the style of the image.",
    input: "image",
    prompt: "required",
    promptHint: "What to draw in this style",
    output: "image",
    limits: { maxWidth: 512, maxHeight: 512 },
    costHint: "≈ $0.08–0.15",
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
    limits: { maxWidth: 512, maxHeight: 512 },
    costHint: "≈ $0.08–0.15",
    timeoutMs: JOB_TIMEOUT,
  },
];

const MODELS: readonly AiModelInfo[] = [
  {
    id: "pixel-art",
    label: "Pixel art",
    description: "Fast and inexpensive.",
    output: "pixel",
    edit: "mask",
    transparency: "native",
    palette: "enforce",
    limits: { maxWidth: 768, maxHeight: 768, maxArea: 262_144 },
    editLimits: { maxWidth: 200, maxHeight: 200 },
    maxCount: 1,
    maxPromptLength: 500,
    actions: ACTIONS,
    options: STYLE,
    costHint: "≈ $0.006–0.01 per image",
    timeoutMs: JOB_TIMEOUT,
  },
  {
    id: "pixel-art-pro-flash",
    label: "Pixel art Pro Flash",
    description: "Better quality up to 256 pixels. Also saves each result to your PixelLab gallery.",
    output: "pixel",
    edit: "mask",
    transparency: "native",
    palette: "enforce",
    limits: { maxWidth: 256, maxHeight: 256 },
    editLimits: { maxWidth: 256, maxHeight: 256 },
    maxCount: 1,
    maxPromptLength: 2000,
    actions: ACTIONS,
    costHint: "≈ $0.02–0.04 per image",
    timeoutMs: JOB_TIMEOUT,
  },
  {
    id: "pixel-art-pro",
    label: "Pixel art Pro",
    description: "Best quality and slowest. Small images come back as many choices.",
    output: "pixel",
    edit: "mask",
    transparency: "native",
    palette: "enforce",
    limits: { maxWidth: 792, maxHeight: 688, maxArea: 262_144 },
    editLimits: { maxWidth: 512, maxHeight: 512 },
    maxCount: 64,
    maxPromptLength: 2000,
    actions: ACTIONS,
    costHint: "≈ $0.08–0.15 per run",
    timeoutMs: JOB_TIMEOUT,
  },
];

// ───────── helpers ─────────

const up = (n: number, step: number) => Math.ceil(n / step) * step;

/** The smallest canvas ≥ `s` the endpoint accepts: sides ≥ min, multiples of step, square when a side is below `square`. */
export function padSize(s: Size, min: number, step = 1, square = 0): Size {
  let width = up(Math.max(min, s.width), step);
  let height = up(Math.max(min, s.height), step);
  if (Math.min(width, height) < square) width = height = Math.max(width, height);
  return { width, height };
}

/** A cost from PixelLab's `usage`. */
export function toCost(u: Usage): AiCost | undefined {
  if (!u) return undefined;
  if (u.type === "generations" && typeof u.generations === "number") return { units: { amount: u.generations, unit: "generations" } };
  if (typeof u.usd === "number") return { usd: u.usd };
  return undefined;
}

const opt = <T extends boolean | number | string>(r: AiRequest, id: string, d: T): T => {
  const v = r.options?.[id];
  return (typeof v === typeof d ? v : d) as T;
};

/** Model style options that are set (non-empty) and accepted by every pixen/pixflux/inpaint endpoint. */
function style(r: AiRequest, keys: readonly string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const k of keys) {
    const v = r.options?.[k];
    if (typeof v === "string" && v) out[k] = v;
  }
  return out;
}

const tooLarge = (w: number, h: number) =>
  fail("too-large", LABEL, { detail: `Limit ${w}×${h}` }, `${LABEL} can change at most ${w}×${h} pixels at once. Select a smaller area.`);

function within(s: Size, max: number, maxH = max): void {
  if (s.width > max || s.height > maxH) throw tooLarge(max, maxH);
}

// ───────── provider ─────────

export function createPixelLabProvider(key: string, opts: { baseURL?: string; fetch?: typeof fetch } = {}): AiProvider {
  const base = (opts.baseURL ?? "https://api.pixellab.ai/v2").replace(/\/+$/, "");
  const headers = { authorization: `Bearer ${key}` };

  function conn(f: typeof fetch): HttpOptions {
    return { fetch: f, key, label: LABEL };
  }

  /** One paid run: chooses the endpoint, submits once, polls jobs, decodes. */
  class Run {
    readonly o: HttpOptions;
    readonly warnings: AiWarning[] = [];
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

    mask = async (pad: Size): Promise<B64> => ({
      type: "base64",
      base64: await this.ctx.codec.base64(await this.ctx.codec.maskPng(this.r.mask!, { change: "white", pad })),
      format: "png",
    });

    /** The palette as a 1×N PNG strip (`color_image`), when one is set. */
    async strip(): Promise<B64 | undefined> {
      const colors = this.r.palette?.colors ?? [];
      if (!colors.length) return undefined;
      const data = new Uint8ClampedArray(colors.length * 4);
      colors.forEach((c, i) => {
        const n = parseInt(c.slice(1, 7), 16);
        data.set([(n >> 16) & 255, (n >> 8) & 255, n & 255, 255], i * 4);
      });
      return this.b64({ width: colors.length, height: 1, data });
    }

    palette() {
      const colors = this.r.palette?.colors;
      return colors?.length ? { target_palette: { colors: colors.slice(0, 256) } } : {};
    }

    get transparent() {
      return this.r.background === "transparent";
    }

    seed(): { seed?: number } {
      return typeof this.r.seed === "number" ? { seed: this.r.seed } : {};
    }

    source(): AiRaster {
      if (!this.r.source) throw fail("unsupported", LABEL, {}, "This needs an image to work on.");
      return this.r.source;
    }

    async go(): Promise<AiResult> {
      const r = this.r;
      if (r.action) return this.action(r.action);
      if (r.frames) throw fail("unsupported", LABEL);
      switch (r.model) {
        case "pixel-art":
          return r.source ? (r.mask ? this.inpaint() : this.editPixen()) : this.create();
        case "pixel-art-pro-flash":
          return this.proFlash();
        case "pixel-art-pro":
          return r.source ? (r.mask ? this.inpaintV3() : this.editImages([r.source], r.prompt)) : this.generateV2();
        default:
          throw fail("unsupported", LABEL, { detail: `Unknown model ${r.model}` });
      }
    }

    // ── Pixel art ──

    async create(): Promise<AiResult> {
      const r = this.r;
      const s = r.size;
      if (r.palette?.strict && s.width <= 400 && s.height <= 400) {
        // pixflux: sides ≥ 16 and an area of at least 32×32 (live 422 otherwise).
        const pad = padSize(s, s.width * s.height < 1024 ? 32 : 16);
        const color = await this.strip();
        return this.post("create-image-pixflux", pad, {
          description: r.prompt,
          image_size: pad,
          no_background: this.transparent,
          ...(color ? { color_image: color } : {}),
          ...style(r, ["outline", "detail", "view", "direction"]),
          ...this.seed(),
        });
      }
      if (r.palette?.strict) this.warn("palette", "PixelLab can lock the palette only up to 400×400; Pixiful matched the colors afterwards.");
      if (s.width > 768 || s.height > 768 || s.width * s.height > 262_144) throw tooLarge(512, 512);
      const pad = padSize(s, 16, 4, 32);
      if (pad.width * pad.height > 262_144) throw tooLarge(512, 512);
      const area = pad.width * pad.height <= 65_536;
      if (this.transparent && !area) this.warn("background", "PixelLab can't make the background transparent at this size, so Pixiful removed it instead.");
      return this.post("create-image-pixen", pad, {
        description: r.prompt,
        image_size: pad,
        no_background: this.transparent && area,
        ...style(r, ["outline", "detail", "view", "direction"]),
        ...this.seed(),
      });
    }

    async inpaint(): Promise<AiResult> {
      const r = this.r;
      within(r.size, 200);
      const pad = padSize(r.size, 16);
      const color = await this.strip();
      return this.post("inpaint", pad, {
        description: r.prompt,
        image_size: pad,
        inpainting_image: await this.b64(this.source(), pad),
        mask_image: await this.mask(pad),
        no_background: this.transparent,
        ...(color ? { color_image: color } : {}),
        ...style(r, ["outline", "detail", "view", "direction"]),
        ...this.seed(),
      });
    }

    async editPixen(): Promise<AiResult> {
      within(this.r.size, 256);
      const pad = padSize(this.r.size, 16, 4);
      return this.post("edit-image-pixen", pad, {
        image: await this.b64(this.source(), pad),
        description: this.r.prompt,
        no_background: this.transparent,
        ...this.seed(),
      });
    }

    // ── Pro Flash ──

    async proFlash(): Promise<AiResult> {
      const r = this.r;
      within(r.size, 256);
      const seed = { seed: Math.max(0, Math.floor(r.seed ?? 0)) };
      if (!r.source) {
        const pad = padSize(r.size, 16, 4);
        return this.post("create-image-pro-flash", pad, {
          description: r.prompt,
          image_size: pad,
          no_background: this.transparent,
          ...this.palette(),
          ...seed,
        });
      }
      const pad = padSize(r.size, 32, 4);
      const image = await this.b64(r.source, pad);
      if (r.mask)
        return this.post("inpaint-image-pro-flash", pad, {
          image,
          mask_image: await this.mask(pad),
          description: r.prompt,
          no_background: this.transparent,
          ...seed,
        });
      return this.post("edit-image-pro-flash", pad, {
        image,
        method: "text",
        description: r.prompt,
        no_background: this.transparent,
        ...seed,
      });
    }

    // ── Pro ──

    async generateV2(): Promise<AiResult> {
      const r = this.r;
      const s = r.size;
      if (s.width > 792 || s.height > 688 || s.width * s.height > 262_144) throw tooLarge(512, 512);
      const pad = padSize(s, 16);
      const palette = this.palette();
      return this.post("generate-image-v2", pad, {
        description: r.prompt,
        image_size: pad,
        no_background: this.transparent,
        ...(palette.target_palette ? { ...palette, style_options: { color_palette: false } } : {}),
        ...this.seed(),
      });
    }

    async inpaintV3(): Promise<AiResult> {
      within(this.r.size, 512);
      const pad = padSize(this.r.size, 32);
      return this.post("inpaint-v3", pad, {
        description: this.r.prompt,
        inpainting_image: { image: await this.b64(this.source(), pad), size: pad },
        mask_image: { image: await this.mask(pad), size: pad },
        no_background: this.transparent,
        ...this.seed(),
      });
    }

    async editImages(frames: readonly AiRaster[], description: string): Promise<AiResult> {
      within(this.r.size, 512);
      const pad = padSize(this.r.size, 32);
      const side = Math.max(pad.width, pad.height);
      const most = side <= 64 ? 16 : side <= 80 ? 9 : side <= 128 ? 4 : 1;
      if (frames.length > most)
        throw fail(
          "too-large",
          LABEL,
          { detail: `Limit ${most} frames at ${side} px` },
          `${LABEL} can edit at most ${most} frame${most === 1 ? "" : "s"} at once at this size.`,
        );
      const edit_images = [];
      for (const f of frames) edit_images.push({ image: await this.b64(f, pad), ...pad });
      return this.post("edit-images-v2", pad, {
        method: "edit_with_text",
        edit_images,
        image_size: pad,
        description,
        no_background: this.transparent,
        ...this.seed(),
      });
    }

    // ── actions ──

    async action(id: string): Promise<AiResult> {
      const r = this.r;
      const s = r.size;
      switch (id) {
        case "pixelate": {
          within(s, 2048);
          let scale = Math.max(1, Number(opt(r, "scale", "1")) || 1);
          while (Math.max(s.width, s.height) / scale > 512) scale *= 2;
          const out = { width: Math.max(16, Math.round(s.width / scale)), height: Math.max(16, Math.round(s.height / scale)) };
          const pad = padSize(s, 16);
          return this.post("image-to-pixelart", out, {
            image: await this.b64(this.source(), pad),
            image_size: pad,
            output_size: out,
            fixer: opt(r, "fixer", false),
            ...this.seed(),
          }, out.width !== s.width || out.height !== s.height ? "resample" : undefined);
        }
        case "remove-background": {
          within(s, 400);
          return this.post("remove-background", s, {
            image: await this.b64(this.source()),
            image_size: s,
            background_removal_task: opt(r, "complex", false) ? "remove_complex_background" : "remove_simple_background",
            ...(r.prompt ? { text: r.prompt } : {}),
            ...this.seed(),
          });
        }
        case "reduce-colors": {
          if (s.width * s.height > 262_144) throw tooLarge(512, 512);
          return this.post("reduce-colors", s, {
            images: [await this.b64(this.source())],
            num_colors: Math.min(256, Math.max(2, Math.round(opt(r, "colors", 16)))),
            dithering: opt(r, "dithering", "none"),
          });
        }
        case "clean-up": {
          if (s.width * s.height > 1_048_576) throw tooLarge(1024, 1024);
          return this.post("correct-pixelart", s, {
            images: [await this.b64(this.source())],
            strength: Math.min(1, Math.max(0, opt(r, "strength", 0.1))),
          });
        }
        case "unzoom": {
          if (s.width < 32 || s.height < 32 || s.width * s.height < 65_536)
            throw fail("unsupported", LABEL, {}, "Fix upscaled pixel art needs an area of at least 256×256 pixels, with every side at least 32.");
          within(s, 2048);
          return this.post("unzoom", s, { image: await this.b64(this.source()) }, "resample");
        }
        case "resize": {
          within(s, 200);
          const clamp = (v: number) => Math.min(200, Math.max(16, Math.round(v)));
          const target = { width: clamp(opt(r, "width", s.width)), height: clamp(opt(r, "height", s.height)) };
          const pad = padSize(s, 16);
          const color = await this.strip();
          return this.post("resize", target, {
            description: r.prompt,
            reference_image: await this.b64(this.source(), pad),
            reference_image_size: pad,
            target_size: target,
            no_background: this.transparent,
            ...(color ? { color_image: color } : {}),
            ...this.seed(),
          }, "exact");
        }
        case "rotate": {
          // Only square 16, 32, 64 or 128 canvases (live 422 otherwise).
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
            ...this.seed(),
          });
        }
        case "rotations": {
          within(s, 256);
          return this.post("generate-8-rotations-v3", s, {
            first_frame: await this.b64(this.source()),
            first_frame_direction: opt(r, "from", "south"),
            ...(r.prompt ? { description: r.prompt } : {}),
            no_background: this.transparent,
            ...this.seed(),
          });
        }
        case "animate": {
          within(s, 256);
          const wanted = Math.min(16, Math.max(4, Math.round(opt(r, "frames", 8) / 2) * 2));
          let frames = wanted;
          while (frames > 4 && s.width * s.height * frames > 524_288) frames -= 2;
          if (frames !== wanted) this.warn("frames", `PixelLab can make at most ${frames} frames at this size.`);
          const res = await this.post("animate-with-text-v3", s, {
            first_frame: await this.b64(this.source()),
            action: r.prompt,
            frame_count: frames,
            no_background: this.transparent,
            ...this.seed(),
          });
          // The job answers with first_frame unchanged, then frame_count new frames; the source is already the current frame.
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
              ...this.seed(),
            },
            "resample",
          );
        }
        case "edit-frames":
          if (!r.frames?.length) throw fail("unsupported", LABEL, {}, "This needs frames to work on.");
          return this.editImages(r.frames, r.prompt);
        default:
          throw fail("unsupported", LABEL, { detail: `Unknown action ${id}` });
      }
    }

    // ── transport ──

    warn(code: string, message: string) {
      this.warnings.push({ code, message });
    }

    async submit(path: string, body: unknown): Promise<Reply> {
      this.ctx.progress({ stage: "sending" });
      return (await http<Reply>(this.o, `${base}/${path}`, { headers, json: body, signal: this.ctx.signal })).body;
    }

    /** Submits once; a `background_job_id` (from a sync or job endpoint alike) is then polled. */
    async post(path: string, canvas: Size, body: unknown, fit?: Fit): Promise<AiResult> {
      const reply = await this.submit(path, body);
      if (reply.background_job_id) return this.wait(reply.background_job_id, canvas, fit);
      return this.finish(reply.images ?? (reply.image ? [reply.image] : []), canvas, toCost(reply.usage), fit);
    }

    async wait(id: string, canvas: Size, fit: Fit | undefined): Promise<AiResult> {
      const url = `${base}/background-jobs/${encodeURIComponent(id)}`;
      this.ctx.progress({ stage: "queued" });
      const job = await poll<Job>({
        signal: this.ctx.signal,
        label: LABEL,
        read: async () => (await http<Job>(this.o, url, { headers, signal: this.ctx.signal })).body,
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
        },
        // Best effort, without the aborted signal and without keepalive.
        cancel: () => http(this.o, url, { method: "DELETE", headers }),
      });
      const lr = job.last_response ?? {};
      if (job.status !== "completed")
        throw fail("unavailable", LABEL, { detail: redact(errorDetail(lr) || `Job ${job.status ?? "failed"}`, key).slice(0, 500) });
      const images = lr.images ?? (lr.image ? [lr.image] : []);
      return this.finish(images, canvas, toCost(job.usage ?? lr.billing_usage), fit);
    }

    /** `fit` given: every image is returned as is with that fit. Otherwise a padded canvas is cropped back to the request size. */
    async finish(images: readonly Img[], canvas: Size, cost: AiCost | undefined, fit?: Fit): Promise<AiResult> {
      this.ctx.progress({ stage: "receiving" });
      const r = this.r;
      const out: AiOutputImage[] = [];
      const padded = canvas.width !== r.size.width || canvas.height !== r.size.height;
      for (const img of images) {
        if (!img || typeof img.base64 !== "string" || !img.base64) continue;
        const blob = this.ctx.codec.blob(img.base64, "image/png");
        if (fit || !padded) {
          out.push({ image: blob, fit: fit ?? "exact" });
          continue;
        }
        // Crop the request back out of the padded canvas (same centering as codec.png's pad).
        const full = await this.ctx.codec.decode(blob);
        if (full.width !== canvas.width || full.height !== canvas.height) {
          out.push({ image: full, fit: "resample" });
          continue;
        }
        const x = (canvas.width - r.size.width) >> 1;
        const y = (canvas.height - r.size.height) >> 1;
        out.push({ image: this.ctx.codec.crop(full, x, y, r.size.width, r.size.height), fit: "exact" });
      }
      if (!out.length) throw fail("bad-response", LABEL);
      const result: { -readonly [K in keyof AiResult]: AiResult[K] } = { images: out, model: r.model };
      if (cost) result.cost = cost;
      if (this.warnings.length) result.warnings = this.warnings;
      return result;
    }
  }

  return {
    models: () => MODELS,

    async verify(signal) {
      const { body } = await http<{ credits?: { usd?: number }; subscription?: { generations?: number } }>(
        conn(opts.fetch ?? globalFetch()),
        `${base}/balance`,
        { headers, signal },
      );
      const parts: string[] = [];
      if (typeof body.credits?.usd === "number") parts.push(`$${body.credits.usd.toFixed(2)} credits`);
      const g = body.subscription?.generations;
      if (typeof g === "number") parts.push(`${Math.floor(g).toLocaleString("en-US")} generation${Math.floor(g) === 1 ? "" : "s"} left`);
      return (parts.length ? { summary: parts.join(" · ") } : {}) satisfies AiAccount;
    },

    async run(req, ctx) {
      return new Run(req, ctx).go();
    },
  };
}

function errorDetail(lr: { error?: unknown; detail?: unknown }): string {
  const v = lr.error ?? lr.detail;
  return typeof v === "string" ? v : v ? JSON.stringify(v) : "";
}

/** verify() runs outside a run, so it uses the page's fetch. */
function globalFetch(): typeof fetch {
  return (input, init) => globalThis.fetch(input, init);
}

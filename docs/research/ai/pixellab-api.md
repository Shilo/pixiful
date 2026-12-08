# PixelLab API (v2) and MCP: integration reference

Research for a small, dependency-free browser `fetch` adapter. Everything here comes from primary sources read on 2026-12-06 and from six live paid calls made the same day. It replaces earlier unverified notes on the board cards. Where this document disagrees with those notes, this document is correct. For example, there is no general `/cost` endpoint. The only cost estimator is `GET /pro-flash/cost`, and it covers only Pro Flash operations.

Primary sources:

- LLM index: https://api.pixellab.ai/v2/llms.txt (same file as https://www.pixellab.ai/llms.txt). The server rebuilds it on every deploy.
- OpenAPI 3 spec: https://api.pixellab.ai/v2/openapi.json (about 650 KB and 182 operations; FastAPI generates it). Interactive docs: https://api.pixellab.ai/v2/docs (Scalar) and https://api.pixellab.ai/v2/redoc.
- MCP tool guide: https://api.pixellab.ai/mcp/docs (generated from the server's FastMCP tool definitions and the most detailed source for **costs**). Setup page: https://www.pixellab.ai/mcp.
- Price page: https://www.pixellab.ai/pixellab-api (estimated USD per endpoint and size).
- Terms: https://www.pixellab.ai/termsofservice (last updated 2026-10-30). Privacy: https://www.pixellab.ai/privacypolicy.
- GitHub org: https://github.com/pixellab-code (`pixellab-python`, `pixellab-js`, `pixellab-mcp`, `pixellab-claude-plugin`).
- A v1 spec still exists (https://api.pixellab.ai/v1/openapi.json). The MCP guide calls v1 deprecated. Do not use it.

## Key facts for the adapter

| Item | Value |
|---|---|
| Base URL | `https://api.pixellab.ai/v2` (the spec's `servers` is `[{"url": "/v2"}]`) |
| Auth | `Authorization: Bearer <API token>` on every request. The scheme is `HTTPBearer`. Users get the token at https://www.pixellab.ai/account (also shown at https://api.pixellab.ai/mcp). |
| Body | `Content-Type: application/json` for every generation endpoint. Only `POST /uploads` uses multipart. |
| Image in | `{ "type": "base64", "base64": "<raw base64 PNG, no data: prefix>", "format": "png" }`. `type` and `format` have defaults, so `{ "base64": "..." }` is accepted. Some endpoints wrap the image with explicit size: `{ image: Base64Image, size: {width, height} }` or `{ image, width, height }`. See each endpoint. |
| Image out | Sync endpoints return `image: { type: "base64", base64, format: "png" }`. Jobs return `last_response.image` or `last_response.images[]`, and those entries also carry `width` and `height` (`{ type, base64, width, height }`). Output is always PNG, RGBA when transparent. |
| Masks | A black-and-white PNG the same size as the image. **White = regenerate, black = keep.** Pro Flash requires pure black/white RGB and ignores alpha. |
| Palette | Three mechanisms. (1) `color_image`, a PNG whose colors become a forced palette (pixflux, bitforge, inpaint, rotate, resize, edit-image). (2) `target_palette: { colors: ["#rrggbb", …], name?, max_colors?, smart? }` (Pro endpoints and Pro Flash). (3) `POST /reduce-colors` as a post-process step. |
| Transparency | `no_background: boolean`. Defaults differ by endpoint (see the table below). |
| Seed | `seed: integer`. The Pro Flash docs say the same seed does not guarantee the same image. |
| Sync vs async | Older models (pixflux, pixen create, bitforge, inpaint, rotate, resize, image-to-pixelart, cleanup) answer **synchronously** with HTTP 200 and the image. Newer and Pro endpoints return `{ background_job_id, status: "processing" }` (usually **202**, but **200** for `animate-with-text-v3` and `generate-8-rotations-v3`). Detect a job by `background_job_id`, not by the status code. |
| Polling | `GET /background-jobs/{id}` returns `{ id, status: "processing" \| "completed" \| "failed", created_at, usage, last_response }`. The docs suggest polling every 2–10 s. `DELETE /background-jobs/{id}` cancels a job (queued jobs are not charged). |
| Errors | FastAPI shape: `{"detail": string}` or `{"detail": ValidationError[]}`. Codes are 400 (size), 401, 402 (insufficient credits or generations), 404, 409, 422, 429 (too many requests or concurrent jobs), and 529 ("Rate limit exceeded", on the sync endpoints). No numeric rate or concurrency limit is published, and responses carry no rate-limit headers. |
| CORS | **Browser calls work from any origin** (tested below). No relay is needed for BYOK. |
| Billing | Each response has `usage: { type: "usd" \| "generations", usd?, generations? }`. Subscription generations are spent first, then USD credits. Sync responses report the charge immediately. Job submissions return `usage: null`, and the final job carries the charge. |

## CORS findings (tested 2026-12-06 with curl)

Preflight `OPTIONS` with `Origin`, `Access-Control-Request-Method: POST` and `Access-Control-Request-Headers: authorization,content-type`:

| Origin | Path | Result |
|---|---|---|
| `https://pixiful.app` | `/v2/create-image-pixen`, `/v2/balance` | `200`, `access-control-allow-origin: https://pixiful.app`, `allow-credentials: true`, `allow-methods: DELETE, GET, HEAD, OPTIONS, PATCH, POST, PUT`, `allow-headers: authorization,content-type`, `max-age: 7200`, `vary: Origin` |
| `http://localhost:5173` | same | same, with the origin reflected |
| `https://example.org`, `null` | `/v2/create-image-pixen` | same. The server **reflects any origin** and echoes any requested header (tested with `x-foo`). |
| `https://pixiful.app` | `/mcp` | same, and `mcp-session-id` is allowed as a header |

Actual responses (GET `/v2/balance` with and without a valid token, and every POST in the live log below) return `access-control-allow-origin: <origin>`, `access-control-allow-credentials: true` and `access-control-expose-headers: Content-Disposition`. Responses with errors (401, 422) also carry the CORS headers, so browser code can read the error body.

**Conclusion:** a page on https://pixiful.app or localhost can call `api.pixellab.ai/v2` directly with the user's token in `Authorization`. Do not send cookies (`credentials: "omit"`, the default for cross-origin `fetch`).

**Caveat:** the `image_url` that Pro Flash jobs return (a presigned Backblaze B2 URL, `s3.eu-central-003.backblazeb2.com`) returns **no** `Access-Control-Allow-Origin`. A browser can show it in an `<img>`, but reading its pixels taints the canvas. Use the base64 `images[]` in `last_response` instead.

## Endpoint table (editor-relevant subset)

Costs are in **generations** (subscription units) from the MCP guide, with **USD** estimates from the price page or as measured live. When the subscription runs out, calls bill USD credits by GPU time, roughly $0.005–0.01 per generation. Latency figures are measured where noted and quoted from the docs otherwise.

| Verb | Method and path | Mode | Sizes | Palette / transparency | Cost | Latency |
|---|---|---|---|---|---|---|
| Balance | `GET /balance` | sync | – | – | free | 0.7 s measured |
| Create (fast) | `POST /create-image-pixen` | **sync 200** | 16–768 per side, area ≤ 512×512, **sides multiple of 4**, square when a side is < 32 | `no_background` (default false, area ≤ 65,536 px); `outline`, `detail`, `view`, `direction`; **no palette input** | 1 gen; $0.0060 measured at 32×32 ($0.007–0.017 listed) | 11.5 s measured |
| Create (palette/init) | `POST /create-image-pixflux` | sync 200 | 16–400 per side (docs: area 32×32 to 400×400) | `color_image` forced palette (exact, verified), `init_image` + `init_image_strength` (1–999, default 300), `no_background` (default false) | 1 gen; $0.0087 measured | 34.6 s measured |
| Create (palette/init, async) | `POST /create-image-pixflux-background` | job 202 | as pixflux | as pixflux | as pixflux | – |
| Create (style/inpaint, legacy) | `POST /create-image-bitforge` | sync 200 | 16–200 per side | `style_image` + `style_strength`, `init_image`, `inpainting_image` + `mask_image`, `color_image`, `no_background`, skeleton keypoints | about 1 gen ($0.007–0.013) | – |
| Create (Pro, many candidates) | `POST /generate-image-v2` | job 202 | 16 up to about 512×512 area by aspect ratio (792×336 max wide) | `target_palette` (exact, verified), `style_image` + `style_options`, up to 4 `reference_images`, `no_background` (**default true**) | 10/15/25 gen per **call**. A 32 px call returns **64 candidates**, 64 px returns 16, 128 px returns 4 and > 170 px returns 1. $0.082 measured for 64 candidates at 32×32. | 75 s measured (64 candidates) |
| Create (Pro, style match) | `POST /generate-with-style-v2` | job 202 | output is square, sized from the largest side of the style images (16–512) | 1–4 `style_images`, `target_palette`, `no_background` (default true) | 10/15/25 gen ($0.08–0.15) | 1–10 min (MCP doc) |
| Create (Pro Flash) | `POST /create-image-pro-flash` | job 202 | native presets 16–128 or custom 16–256 in steps of 4 (`GET /pro-flash/capabilities`) | `target_palette`, `style_image`, `no_background` (default true) | 5 gen ≤ 96 px, 6 to 208 px, 9 to 256 px; `GET /pro-flash/cost` quotes it free | – |
| Edit (text) | `POST /edit-image-pixen` | job 202 | source ≤ 256 per side; target area 16×16 to 256×256; **multiples of 4** | `no_background` (default true; MCP says that without it the output follows the input) | 1 gen; $0.0070 measured | 20 s measured |
| Edit (text, legacy) | `POST /edit-image` | job 202 | 16–400 | `color_image`, `no_background` (default true) | $0.012 at 64×64 | – |
| Edit (Pro, batch frames) | `POST /edit-images-v2` | job 202 | 32–512 output; 1–16 frames (16 at ≤ 64 px) | `method: edit_with_text \| edit_with_reference` | 10/15/25 gen per call | 30–90 s |
| Edit (Pro Flash) | `POST /edit-image-pro-flash` | job 202 | native/custom 32–256, step 4; canvas never grows | `use_color_palette_correction` | 5/6/9 gen | – |
| Inpaint (cheap, legacy) | `POST /inpaint` | **sync 200** | 16–200 per side | `inpainting_image` + `mask_image` required; `init_image`, `color_image`, `no_background` (default false) | about 1 gen; $0.0075 measured | 17.5 s measured |
| Inpaint (Pro Flash) | `POST /inpaint-image-pro-flash` | job 202 | image and mask same size, ≥ 32, custom ≤ 256 step 4 | `output_method` (`"Modify current layer"` default \| `"Modify current layer, only changes"` \| `"New layer with changes"`), `no_background` (default false), optional `context_image` + `bounding_box` | 5/6/9 gen; $0.0226 measured | 13.6 s measured |
| Inpaint (Pro) | `POST /inpaint-v3` | job 202 | 32–512 | `inpainting_image`/`mask_image` as `{image, size}`, `crop_to_mask` (default true), `no_background` | 10 gen for square ≤ 256 | 30–90 s |
| Pixelate | `POST /image-to-pixelart` | sync 200 | in 16–2048 per side, out 16–512 (price page says ≤ 320) | `fixer` (faithful), `init_image_strength` 0–999, `text_guidance_scale` | $0.006–0.012 | – |
| Pixelate (Pro Flash) | `POST /image-to-pixelart-pro-flash` | job 202 | output size picked automatically | `target_palette`, `description` | 6 gen | 30–60 s |
| Remove background | `POST /remove-background` | sync 200 | ≤ 400×400 | `background_removal_task`, `text` hint | 1 gen; about $0.0055 | 10–30 s |
| Reduce colors | `POST /reduce-colors` | sync 200 | all frames same size, total ≤ 512×512 px | `num_colors` (2–256) **or** `palette_image`; `dithering` `none\|2x2\|4x4\|8x8` | 0.1 gen | about 1 s |
| Clean up | `POST /correct-pixelart` | sync 200 | ≤ 1024×1024 area; same size out | `strength` 0–1 (default 0.1); keeps transparency | 0.1 gen | 20–60 s |
| Unzoom | `POST /unzoom` | sync 200 | ≥ 256×256 area, sides ≥ 32, ≤ 2048×2048 | `quantize` (0 auto, −1 keep, 2–256); **result is opaque** | 0.1 gen | seconds |
| Resize | `POST /resize` | sync 200 | 16–200 source and target | `color_image`, `init_image`, `no_background` | 1 gen ($0.0096 typical) | – |
| Rotate (one view) | `POST /rotate` | sync 200 | 16, 32, 64, 128 square (schema 16–200) | `from_/to_direction`, `from_/to_view`, `direction_change`, `color_image`, `mask_image` | $0.011 | – |
| Rotate (8 directions) | `POST /generate-8-rotations-v3` | **job 200** | ≤ 256 | `first_frame_direction`, `direction_images` | $0.029–0.038 | – |
| Animate | `POST /animate-with-text-v3` | **job 200** | ≤ 256×256; w×h×frames ≤ 524,288 | `first_frame`, optional `last_frame`, `action`, `frame_count` 4–16 (even), `no_background` | ceil(w·h·frames / 65536) gen; $0.022 at 32×32×4 | 30–180 s |
| Animate (legacy) | `POST /animate-with-text` | sync 200 | **64×64 only** | `reference_image`, `color_image`, `inpainting_images`, `mask_images` | $0.016 (4 frames) | – |
| Animate, long (beta) | `POST /animate-pixminimax` | job | ≤ 256; `frame_count` 4–40 in steps of 4 | `description` ≤ 1000; optional `direction`, `view`, `subject_description`, `initial_pose`, `last_frame`, `drift_threshold`; answers `frame_count + 1` images, the first being the input unchanged | 1 gen (4–8 frames at 64 px) to 6 gen (40 frames); may need a paid tier | 1–5 min (spec) |
| Edit animation (Pro) | `POST /edit-animation-v2` | job 202 | frames 16–256; 2–16 frames: 16 at ≤ 64 px, 9 at ≤ 80, 4 at ≤ 256 | `frames: [{ image, size }]`, `image_size`, `target_palette`; keeps the frames consistent with each other | 10/15/25 gen | – |
| Fill in between (Pro) | `POST /interpolation-v2` | job 202 | `image_size` 16–128 | `start_image`, `end_image` as `{ image, size }`, `action` ≤ 500, `target_palette`; returns only the in-betweens: **14 frames at ≤ 64 px, 2 above** | 10 gen ≤ 128 px ($0.08), 15, 25 (by the keyframes' size) | – |
| Copy a look to frames (Pro) | `POST /transfer-outfit-v2` | job 202 | `image_size` 32–256; 2–16 frames besides the reference: 15 at ≤ 64 px, 8 at ≤ 80, 3 at ≤ 256 | `reference_image`, `frames` as `{ image, size }`, `additional_instructions`, `target_palette` | 10/15/25 gen | – |
| Normal map | `POST /normal-map` | job 202 | 8–512 per side; a strip of ≤ 32 frames | `convention` `opengl`\|`directx`, `mode` `lite`\|`pro`, `kind` (character, object, topdown, side, iso, ui), five tuning numbers; the map is `last_response.image` | Lite 0.1 gen, Pro 0.5 gen | about 1 s (lite) to 60 s |
| Pixelate (Pro) | `POST /image-to-pixelart-pro` | job 202 | any input (scaled down above 2048); output size picked automatically | `description`, `target_palette` | 20 gen (≈ $0.16) | – |
| Job status | `GET /background-jobs/{job_id}` | – | – | – | free | – |
| Cancel job | `DELETE /background-jobs/{job_id}` | – | – | – | free (running work may still bill) | – |
| Upload | `POST /uploads` (multipart `file`) | sync | any image Pillow reads | returns `{ ref, upload_id, width, height, n_frames, expires_in_days }`; kept 3 days | free | – |

Characters, objects, tilesets, maps, rooms, UI, fonts, music, VFX and portraits are also in the API. They store **server-side assets** in the user's PixelLab library and cost 10–25 generations each. They are out of scope for an editor verb in v1 and were not called.

**Legacy markers.** The interactive docs (https://api.pixellab.ai/v2/docs) draw a LEGACY rule above `create-image-pixflux`, `create-character-with-4-directions`, `animate-with-text-v2`, `rotate`, `edit-image` and `inpaint`. The spec says anything below that rule "has been replaced by something above it", still works, and is not scheduled for removal. Pixiful still calls three of them on purpose; see [Coverage of the v2 API](#coverage-of-the-v2-api).

**`target_palette`** (Pro, Pro Flash and the frame endpoints): `colors` must hold 2–256 hex colors (stated in the field's description, not as `minItems`), and `max_colors` (2–64) caps the colors of each image, with or without `colors`.

## TypeScript schemas for the v1 endpoints

These are hand-derived from `openapi.json` and checked against the live responses. Fields the adapter will not send are omitted. A trailing comment gives the constraint and the server default.

```ts
// ---------- shared ----------
interface Base64Image {
  type?: "base64";          // default "base64"
  base64: string;           // raw base64 PNG bytes, no "data:" prefix
  format?: string;          // default "png"
}
/** Images inside job results also carry their size. */
interface JobImage { type: "base64"; base64: string; width: number; height: number }

interface Usage {
  type: "usd" | "generations";
  usd?: number | null;
  generations?: number | null;
}
interface ImageSize { width: number; height: number }

type Outline = "single color black outline" | "single color outline" | "selective outline" | "lineless";
type Detail = "low detail" | "medium detail" | "highly detailed";
type Shading = "flat shading" | "basic shading" | "medium shading" | "detailed shading" | "highly detailed shading";
type View = "side" | "low top-down" | "high top-down";
type Direction = "north" | "north-east" | "east" | "south-east" | "south" | "south-west" | "west" | "north-west";
type BgRemoval = "remove_simple_background" | "remove_complex_background";

interface TargetPalette {
  colors?: string[] | null;   // 2..256 "#rrggbb"
  name?: string | null;       // <=100 chars, e.g. "Game Boy" (helps the look)
  max_colors?: number | null; // 2..64
  smart?: boolean;            // beta, single images only, +15-60 s
}

/** FastAPI error body (all 4xx). */
type ApiError =
  | { detail: string }                                   // 401 "Invalid API token" | "Not authenticated", 404 "Not Found", 402 …
  | { detail: { type: string; loc: (string | number)[]; msg: string; input?: unknown; ctx?: Record<string, unknown> }[] }; // 422

// ---------- GET /balance ----------
interface BalanceResponse {
  credits: { type: "usd"; usd: number };
  subscription: {
    type: "generations";
    status: string;          // active | trial | expired | none | enterprise
    plan?: string | null;
    generations: number;     // remaining this period
    total: number;
  };
}

// ---------- POST /create-image-pixen (sync) ----------
interface CreateImagePixenRequest {
  description: string;
  image_size: ImageSize;     // 16..768 per side, w*h <= 262144, both % 4 == 0, square if a side < 32
  outline?: Outline | null;
  detail?: Detail | null;    // default "highly detailed"
  view?: View | null;
  direction?: Direction | null;
  no_background?: boolean;   // default false; refused above 65,536 px area
  background_removal_task?: BgRemoval; // default simple
  seed?: number | null;
  enhance_prompt?: boolean;  // default false; +0.05 gen
}
interface CreateImagePixenResponse {
  usage: Usage | null;
  image: Base64Image;
  enhanced_prompt?: string | null;
  enhance_usage?: Usage | null;
}

// ---------- POST /create-image-pixflux (sync) ----------
interface CreateImagePixfluxRequest {
  description: string;
  image_size: ImageSize;     // 16..400 per side
  text_guidance_scale?: number;  // 1..20, default 8
  outline?: Outline | null; shading?: Shading | null; detail?: Detail | null;
  view?: View | null; direction?: Direction | null; isometric?: boolean;
  no_background?: boolean;   // default false
  background_removal_task?: BgRemoval;
  init_image?: Base64Image | null;
  init_image_strength?: number;  // 1..999, default 300
  color_image?: Base64Image | null; // forced palette: any PNG whose colors are the palette (a 4x1 strip works)
  seed?: number | null;
}
interface CreateImagePixfluxResponse { usage: Usage | null; image: Base64Image }

// ---------- POST /generate-image-v2 (job) ----------
interface GenerateImageV2Request {
  description: string;                 // 1..2000
  image_size: ImageSize;               // >=16; max area ~512x512 by aspect ratio
  seed?: number | null;
  no_background?: boolean | null;      // default TRUE
  reference_images?: { image: Base64Image; size: ImageSize; usage_description?: string | null }[] | null; // <=4
  style_image?: { image: Base64Image; size: ImageSize; usage_description?: string | null } | null;
  style_options?: { color_palette?: boolean; outline?: boolean; detail?: boolean; shading?: boolean }; // all default true
  target_palette?: TargetPalette | null; // with colors, set style_options.color_palette=false
}
/** Output count depends on max side: <=32:64, 33-35:49, 36-41:36, 42-50:25, 51-64:16, 65-84:9, 85:16, 86-170:4, >170:1 */

// ---------- extra input pictures (read from openapi.json on 2026-12-07; used for attached pictures) ----------
// create-image-bitforge (sync, 16–200 per side): style_image?: Base64Image; style_strength?: 0..100 (default 0 = ignored, 50 = balanced);
//   inpainting_image?: Base64Image + mask_image?: Base64Image (white = inpaint); also outline, shading, detail, view, direction, color_image.
// create-image-pro-flash: style_image?: { image: Base64Image; size: { width, height } /* 16–256, % 4 */; usage_description?: string }; style_options.
// edit-image-pro-flash: method?: "text" | "reference" (default "text"); reference_image?: Base64Image ("Reference art must fit the source canvas").
// edit-images-v2: method: "edit_with_reference" matches the style of reference_image?: { image: Base64Image; width; height } (each ≤ 512).
// inpaint-image-pro-flash: context_image (with bounding_box, the image's rectangle inside it) is a wider canvas; /pro-flash/capabilities
//   allows it up to 3x the image per side. inpaint-v3's context_image is deprecated.
// create-image-pixen, edit-image-pixen and inpaint take no extra picture (inpaint's init_image is a starting image).
// Live probes (2026-12-07, scratchpad sheets):
//   1st (misleading): a stripe texture with an unrelated prompt — the reference edits seemed to ignore the picture with a description.
//   2nd: generate-image-v2 with reference_images = [the window, "the existing art to keep exactly: same shape, colors and outline"]
//     + the picture ("what to add or change, from the prompt") + style_image returned the same creature with the change
//     (16 candidates, $0.081 at 64 px), drifting slightly (core keeps only the box).
//   3rd: a crown picture and "put the crown from the reference image on its head (and make the creature blue)":
//     edit-image-pro-flash method "reference" + description used both (method "text" + reference_image did too);
//     edit-images-v2 "edit_with_reference" + reference_image + description used both; "edit_with_text" + reference_image
//     ignored the picture; "edit_with_reference" without a description returned the picture itself.
//   4th (sheet5): inpaint-image-pro-flash with context_image = [the crown picture | the box's window] side by side,
//     bounding_box = the window inside it ({ x: picture width, y: 0, width, height }), description "put the crown shown on
//     the left on its head": the picture's crown drawn inside the mask only, everything else kept exactly ($0.024).
//     inpaint-v3 with the same context_image (deprecated) ignored it (a generic crown), so Best keeps edit-images-v2.
//   Animation endpoints take no extra picture beyond first_frame and last_frame: Make it move sends an attached picture
//   as last_frame (TODO live: whether the reply repeats it as the last image).

// ---------- POST /edit-image-pixen (job) ----------
interface EditImagePixenRequest {
  image: Base64Image;        // <=256 per side, area >=16x16, sides % 4 == 0 (pad, never rescale)
  description: string;       // 1..500
  width?: number | null;     // target, % 4, area <= 65536; default = source
  height?: number | null;
  seed?: number | null;
  no_background?: boolean;   // default true
}

// ---------- POST /inpaint (sync, legacy) ----------
interface InpaintRequest {
  description: string;
  image_size: ImageSize;     // 16..200 per side
  inpainting_image: Base64Image;
  mask_image: Base64Image;   // same size, white = repaint
  text_guidance_scale?: number;  // 1..10, default 3
  outline?: Outline | null; shading?: Shading | null; detail?: Detail | null;
  view?: View | null; direction?: Direction | null;
  no_background?: boolean;   // default false
  init_image?: Base64Image | null; init_image_strength?: number;
  color_image?: Base64Image | null;
  seed?: number | null;
}
interface InpaintResponse { usage: Usage | null; image: Base64Image }

// ---------- POST /inpaint-image-pro-flash (job) ----------
interface InpaintImageProFlashRequest {
  image: Base64Image;        // >=32x32, custom <=256 step 4 (see /pro-flash/capabilities)
  mask_image: Base64Image;   // identical size, pure black/white RGB, alpha ignored, non-empty
  description: string;       // 1..2000
  context_image?: Base64Image | null;      // requires bounding_box
  bounding_box?: { x: number; y: number; width: number; height: number } | null;
  no_background?: boolean;   // default false
  background_removal_task?: BgRemoval;
  output_method?: "Modify current layer" | "Modify current layer, only changes" | "New layer with changes"; // default first
  seed?: number;             // default 0
}
/** Pro Flash submit response (also create/edit/image-to-pixelart pro flash). */
interface ProFlashSubmitResponse {
  usage: Usage | null;
  background_job_id: string;
  image_id: string;
  source_image_id: string;   // durable gallery id in the user's PixelLab account
  status: string;            // "processing"
  output_count: number;      // 1
  image_size?: ImageSize;
  estimated_generations: number;
  pricing_provisional: boolean;
}

// ---------- POST /image-to-pixelart (sync) ----------
interface ImageToPixelartRequest {
  image: Base64Image;
  image_size: ImageSize;     // input, 16..2048
  output_size: ImageSize;    // 16..512; recommended ~1/4 of input, same aspect
  text_guidance_scale?: number | null; // 1..20, default 8
  init_image_strength?: number;        // 0..999, default 0 (100-300 useful)
  fixer?: boolean;           // faithful mode, default false
  seed?: number | null;
}
interface ImageToPixelartResponse { usage: Usage | null; image: Base64Image }

// ---------- POST /animate-with-text-v3 (job, HTTP 200) ----------
interface AnimateWithTextV3Request {
  first_frame: Base64Image;  // <=256x256
  last_frame?: Base64Image | null;
  action: string;            // 1..1000
  frame_count?: number;      // 4..16, even, default 8; w*h*frames <= 524288
  seed?: number | null;      // default 0 = random
  no_background?: boolean | null;
  drift_threshold?: number | null;
  enhance_prompt?: boolean;
}

// ---------- job submit + poll ----------
interface JobSubmitResponse {
  usage: Usage | null;       // null at submit; the charge arrives on completion
  background_job_id: string;
  status: "processing" | string;
}
interface BackgroundJobResponse {
  id: string;
  status: "processing" | "completed" | "failed";
  created_at: string;
  usage: Usage | null;       // set when completed
  last_response: JobLastResponse | null;
}
/** Untyped in the spec ("object"). Observed keys: */
interface JobLastResponse {
  type?: "connected" | "message_progress" | "message_progress_image" | "message_done" | string;
  progress?: number;         // 0..1, not monotonic to 1 (edit-pixen finished at 0.60)
  queue_position?: number;
  estimated_wait_seconds?: number;
  generation_started_at?: string;
  // results (which one appears depends on the endpoint):
  image?: JobImage;          // edit-image-pixen (also a mid-run preview in message_progress_image)
  quantized_image?: JobImage;// edit-image-pixen (identical to image in our test)
  images?: JobImage[];       // generate-image-v2, pro flash, animate-v3, rotations-v3, inpaint-v3
  original_images?: JobImage[]; // pro flash (pre-correction)
  image_url?: string;        // pro flash; presigned B2 URL, NO CORS
  billing_usage?: { type: "usd" | "generations"; usd?: number; generations?: number };
  billing_charged?: boolean;
  seed?: number;
  [k: string]: unknown;
}
```

A minimal polling helper:

```ts
async function runJob(base: string, token: string, submit: JobSubmitResponse, signal: AbortSignal): Promise<BackgroundJobResponse> {
  const id = submit.background_job_id;
  const headers = { Authorization: `Bearer ${token}` };
  signal.addEventListener("abort", () => { fetch(`${base}/background-jobs/${id}`, { method: "DELETE", headers }).catch(() => {}); }, { once: true });
  for (let delay = 2000; ; delay = Math.min(delay * 1.5, 8000)) {
    await new Promise((r) => setTimeout(r, delay));
    signal.throwIfAborted();
    const res = await fetch(`${base}/background-jobs/${id}`, { headers, signal });
    if (!res.ok) throw await res.json();
    const job = (await res.json()) as BackgroundJobResponse;
    if (job.status !== "processing") return job;   // "completed" | "failed"
  }
}
/** Normalize every result shape to a list of PNG base64 strings. */
const resultImages = (lr: JobLastResponse | null) =>
  (lr?.images ?? (lr?.image ? [lr.image] : [])).map((i) => i.base64);
```

## Live test log (2026-12-06, no secrets)

All calls were made through `fetch` from Node with `Origin: https://pixiful.app` and the token read from an environment variable. Base64 strings are truncated here. The account was on a Tier 3 subscription with 0 of 10,000 generations left, so **every call was billed in USD credits**.

| # | Endpoint | Request (key fields) | HTTP / mode | Latency | Charge (`usage`) | Result |
|---|---|---|---|---|---|---|
| 0 | `POST /create-image-pixen` (validation test) | `image_size` 30×30 | 422 | 0.8 s | none | `detail[]` with `type: "multiple_of"`, `loc: ["body","image_size","width"]`, `msg: "Input should be a multiple of 4"` |
| – | `GET /balance` | – | 200 | 0.7 s | free | `credits.usd` 24.2147 |
| 1 | `POST /create-image-pixen` | `{"description":"red health potion bottle with cork","image_size":{"width":32,"height":32},"no_background":true,"outline":"single color black outline","seed":42}` | 200 sync | 11.5 s | `{"type":"usd","usd":0.00603}` | 32×32 RGBA, alpha only 0 or 255, **53 colors** (not palette-locked) |
| 2 | `POST /create-image-pixflux` | `description:"small treasure chest"`, 32×32, `no_background:true`, `color_image`: 4×1 PNG of the Game Boy palette `#081820 #346856 #88c070 #e0f8d0`, `seed:7` | 200 sync | 34.6 s | `usd 0.00868` | 32×32 RGBA using **exactly the 4 palette colors** plus transparency |
| 3 | `POST /inpaint` | potion from #1 as `inpainting_image`, mask 32×32 with a white rectangle x 8–23, y 0–11, `"red health potion bottle with a golden star-shaped stopper"`, `no_background:true`, `seed:3` | 200 sync | 17.5 s | `usd 0.00753` | 88 pixels changed inside the mask, **0 outside** (exact preservation) |
| 4 | `POST /edit-image-pixen` | potion from #1, `"make the potion liquid bright blue"`, `seed:5` | 202 → job | 0.9 s submit, **20 s** to `completed` (7 polls at 3 s) | `usd 0.00699` (on the job) | `last_response.image` and `quantized_image` (identical), 32×32; progress went `connected` → `queue_position:0` → `message_progress` → `message_progress_image` (with a preview image) → `message_done` |
| 5 | `POST /inpaint-image-pro-flash` | potion from #1, same mask, `"golden star-shaped stopper"`, `seed:3`; free quote first: `GET /pro-flash/cost?operation=inpaint&width=32&height=32` → `{"image":5,"rotations":0,"total":5,"provisional":true}` | 202 → job | 1.0 s submit, **13.6 s** total | `usd 0.02259` | `last_response.images[0]` 32×32; 187 pixels changed inside the mask, **0 outside**; also `image_url` (B2, no CORS), `source_image_id`, `output_method:"Modify current layer"`, `creator_image_saved:true` (**saved to the user's PixelLab gallery**) |
| 6 | `POST /generate-image-v2` | `{"description":"small green slime monster","image_size":{"width":32,"height":32},"no_background":true,"target_palette":{"colors":["#081820","#346856","#88c070","#e0f8d0"],"name":"Game Boy"},"style_options":{"color_palette":false},"seed":11}` | 202 → job | 0.9 s submit, **≈75 s** total | `usd 0.08214` | **64** images of 32×32, all locked to the 4 palette colors (`original_image_n_colors: 8542`, `quantized_image_n_colors: 4`); progress stayed near 0.17–0.21 most of the run |

Balance went from $24.2146736 to $24.0807198, a spend of **$0.1340**. That equals the sum of the six `usage.usd` values.

Response example (sync, base64 truncated):

```json
{ "usage": { "type": "usd", "usd": 0.006030319876141018 },
  "image": { "type": "base64", "base64": "iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABz…", "format": "png" },
  "enhanced_prompt": null, "enhance_usage": null }
```

Response example (job completed, `edit-image-pixen`):

```json
{ "usage": { "type": "usd", "usd": 0.006991792811287774 },
  "id": "7c21036d-…", "status": "completed", "created_at": "2026-12-06T17:47:14.084641+00:00",
  "last_response": { "type": "message_done", "seed": 5, "progress": 0.604,
    "image": { "type": "base64", "width": 32, "height": 32, "base64": "iVBORw0K…" },
    "quantized_image": { "type": "base64", "width": 32, "height": 32, "base64": "iVBORw0K…" },
    "billing_usage": { "usd": 0.00699, "type": "usd" }, "billing_charged": true,
    "original_image_n_colors": 242, "quantized_image_n_colors": 52 } }
```

The raw outputs and request bodies are in the research scratchpad and are not committed. Reusable 32×32 fixtures for mocks were copied outside the repo to `…/scratchpad/pixellab/samples/`: `pixen-potion-32.png`, `pixflux-gb-chest-32.png`, `mask-top-32.png`, `inpaint-proflash-potion-star-32.png`, `edit-pixen-potion-blue-32.png` and `genv2-gb-slime-32.png`.

## Coverage of the v2 API

Audited 6 December 2026 against the live spec (174 operations). Each row is either an action under More or a reason it is left out. The adapter's request bodies are unit-tested field by field, and every captured body was checked against the spec's request schemas (required fields, enums, ranges, lengths, item counts).

| Area | Endpoints | In Pixiful |
|---|---|---|
| Create and edit | `create-image-pixen`, `create-image-pro-flash`, `generate-image-v2`, `edit-image-pixen`, `edit-image-pro-flash`, `edit-images-v2`, `inpaint-image-pro-flash`, `inpaint-v3` | The three models. Color limit (`max_colors`) on Pro and Pro Flash. Keep its colors (`use_color_palette_correction`) on the Pro Flash edit; the spec gives the flag no description, so its effect is read from its name. |
| Legacy | `inpaint`, `create-image-pixflux`, `rotate` | Historical: `inpaint` and `create-image-pixflux` were dropped on 7 December 2026 so Fast is Pixen only (a box is the edit of its window; a strict palette is snapped by core), and test fetches fail if they are requested. `rotate` stays while it works (fallback: `generate-8-rotations-v3`, keeping one frame). |
| Convert | `image-to-pixelart`, `-pro`, `-pro-flash` | Convert to pixel art, routed by model. Stay close to the original sends `fixer` with `init_image_strength` 300, the top of the spec's useful 100–300 range. |
| Animation | `animate-with-text-v3`, `animate-pixminimax`, `edit-animation-v2`, `interpolation-v2`, `transfer-outfit-v2` | Make it move (Fast: text-v3; Better and Best: pixminimax; an attached picture as `last_frame`), Edit all frames, Fill in between (an attached picture as `end_image`), Copy this frame's look to all frames. |
| Rotation | `generate-8-rotations-v3` | Turn to 8 directions. Its `view` is used only with `direction_images`, so Pixiful doesn't offer it. |
| Utilities | `remove-background`, `reduce-colors`, `correct-pixelart`, `unzoom`, `resize`, `normal-map` | Remove background; Reduce colors (count, automatic or My palette through `palette_image`, dithering strength) and its all-frames version (one shared palette); Clean up; Fix upscaled pixel art (`quantize`); Redraw at a new size; Make a normal map. |
| Account and jobs | `balance`, `background-jobs` GET/DELETE | Key check, polling, Stop. |
| Prompt enhancers and image-to-text | `enhance-pixen-prompt`, `enhance-animation-v3-prompt`, `image-to-text` | Enhance prompt (8 December 2026): the Pixen enhancer for a create, the animation enhancer for Make it move (`first_frame`, `last_frame`, `engine`, `frame_count`), and `image-to-text` with an instruction for an edit (shown the art) and Fill in between (both frames side by side). A separate call the person starts, whose rewrite they see and can undo; probes cost $0.0003–0.001 each (`usage.usd`). See docs/architecture/ai-providers.md §4.5. |
| Skipped | characters and objects (about 60 operations), tilesets, rooms, UI asset templates, `map-objects`, `create-isometric-tile`, VFX, music, sound effects, fonts, `talking-gif`, `lip-sync`, `vocal-animation`, `save-to-asset`, uploads, `enhance-character-v3-prompt`, skeleton animation, `generate-8-rotations-v2`, `portrait-character-pro`, `generate-ui-v2`, `/pro-flash/cost` and `/pro-flash/capabilities`, the other legacy generators and API v1 | Server-side libraries and review flows, results delivered as links, not pixels, or audio. Portrait ↔ sprite and UI elements are niche, and their cost is undocumented. The inline `enhance_prompt` ("Improve my prompt", an extra 0.05 generations) is skipped too: it rewrites the person's words out of sight, where Enhance prompt shows them first. Text output, skeleton poses and a second reference image need core work first. |

## Costs at a glance

- A generation is the subscription unit. On USD credits, the charge follows GPU time. Measured: pixen 1 gen = $0.0060, pixflux = $0.0087, legacy inpaint = $0.0075, edit-pixen = $0.0070, Pro Flash inpaint (5 gen) = $0.0226, Pro generate (10 gen) = $0.082.
- The cheap tier at about $0.006–0.02 per call covers pixen, pixflux, bitforge, legacy inpaint, edit-image-pixen, image-to-pixelart, remove-background, rotate and resize. Cleanup steps cost about 0.1 gen.
- Pro Flash costs 5/6/9 gen (≤ 96 / ≤ 208 / ≤ 256 px longest side), or about $0.025. `GET /pro-flash/cost?operation=create|edit|inpaint|character|object&width&height[&n_directions]` returns the exact figure **for free**. It is the only cost endpoint.
- Pro (`generate-image-v2`, `generate-with-style-v2`, `edit-images-v2`, `inpaint-v3`) costs 10/15/25 gen per call, about $0.08–0.15. The price is per call, not per candidate, so small canvases return many candidates (64 at 32 px) for the same 10 gen.
- `GET /balance` is free. Use it for the key check and for the "remaining" display.

## MCP server

- Hosted at `https://api.pixellab.ai/mcp`. It uses MCP **Streamable HTTP**: POST JSON-RPC with `Accept: application/json, text/event-stream`, and responses come back as SSE `event: message`. `initialize` reported `serverInfo: {"name":"PixelLab MCP Server","version":"0.2.0"}` and protocol `2025-06-18`. No `Mcp-Session-Id` was issued (stateless). Auth is the same `Authorization: Bearer <API token>`. The server's `instructions` say use is subject to the Terms of Service.
- `tools/list` returned **158 tools** (FastMCP). They cover image create/edit/inpaint (pixen, pixflux, pro, pro flash), image-to-pixelart, remove_background, unzoom_image, correct_pixelart, reduce_colors, animate_image, rotate_image, characters, objects, tilesets, maps, UI, fonts, music, SFX, the `get_image` and `wait_for_jobs` job helpers, `get_balance`, `get_upload_url`, and a Phaser game sandbox (`sandbox_*`). Image tools take `*_url` (https, `data:`, or `upload:<id>`) or `*_base64` inputs, and the docs warn that MCP clients truncate inline base64.
- Notable: PixelLab's MCP now includes **`pixel_editor`**, its own agent-driven sprite editor (layers, frames, tags, palette, saved as `.aseprite`, MCP Apps UI extension), and **`pixelart_workbench`** (lint/inspect/fix). PixelLab is entering the "editor that agents drive" space itself.
- CORS on `/mcp` also reflects any origin and allows `mcp-session-id`.
- **For Pixiful:** the browser app should use REST, not MCP. MCP adds JSON-RPC and SSE framing, a 158-tool surface, and no typed image I/O benefit. MCP matters for **agents and hosts**. A coding agent or PixelDoll (which already uses PixelLab through its own MCP tools) can generate with PixelLab MCP and push pixels into Pixiful through the host controller. Pixiful does not need to speak MCP to benefit.
- Repo `pixellab-code/pixellab-mcp` contains only a README pointing to the hosted server. `pixellab-claude-plugin` (MIT) is a one-step installer for Claude Code.

## SDKs

- **JS/TS:** `@pixellab-code/pixellab` 1.0.2 on npm (https://github.com/pixellab-code/pixellab-js, last push 2025-07-07, about 51 KB unpacked). Its dependencies are `zod`, `dotenv` and `node-fetch@2`, and it imports `fs`/`path`. It is **Node-only** and **stale**: it covers only 7 legacy endpoints (bitforge, pixflux, inpaint, rotate, animate-with-text, animate/estimate skeleton, balance) and none of the job endpoints. Its wire format confirms ours (`{type:"base64", base64, format}` with raw base64).
- **Python:** `pixellab` on PyPI (https://github.com/pixellab-code/pixellab-python, last push 2026-05-27). The OpenAPI docstrings use it.
- **Recommendation:** use **raw `fetch`**. The adapter needs about 10 small request builders, a poller and a normalizer, probably under 3 KB gzip, with no dependencies. The JS SDK would add zod and Node polyfills for less coverage.

## Terms, rights and branding

From https://www.pixellab.ai/termsofservice (Pixel Heart AB, Stockholm; Swedish law; last updated 2026-10-30):

- **Output rights:** the user owns the copyright in what they create and may use it commercially (§1.3, §3.3). **Exception:** outputs may not be used to train other models without written permission (§1.2, §3.3). Users are also bound by the **Open RAIL-M** license's use restrictions (§4.1).
- **Programmatic use (§2.2):** "Programmatic usage is only allowed through our official API (api.pixellab.ai). Our API is designed for vibe coding and in-game live asset creation." For other purposes, "like building your own service or reselling", PixelLab asks developers to contact them (the email is obfuscated on the page; llms.txt lists support@pixellab.ai).
  - A BYOK editor where the user's own token calls the official API for their own assets fits the spirit (PixelLab ships its own Aseprite and Pixelorama integrations). But Pixiful is a third-party product built on the API, which is close to the "building your own service" wording. **Recommendation:** email PixelLab before shipping a built-in PixelLab adapter. Describe it as client-only BYOK, with no relay, resale, key custody or Pixiful account. Ask whether naming "PixelLab" in the provider picker is OK.
- Nothing in the terms addresses BYOK in third-party apps, attribution requirements, or brand or logo use. **No brand guide or press kit was found** on pixellab.ai. Until permission is given, use the plain text name "PixelLab" (nominative use), with no logo and no implied endorsement.
- **Data:** inputs and outputs may be stored for debugging or improvement where the docs say so (§3.4). Observed: Pro Flash results are saved to the user's PixelLab gallery (`creator_image_saved: true`, durable `source_image_id`), and `/uploads` keeps files 3 days. The Pixiful provider notice should say that pixels sent to PixelLab may be stored in the user's PixelLab account.
- §8.1: PixelLab can suspend access at any time. The adapter must handle 401 and 402 gracefully.

## Recommendations

### Editor verbs mapped to endpoints

| Pixiful verb | Default endpoint | Upgrade or alternative | Notes |
|---|---|---|---|
| **Create** (new layer from a prompt) | `create-image-pixen` (sync, 1 gen, fast) | `create-image-pixflux` when the document palette must be enforced (`color_image`) or a sketch guides it (`init_image`); `generate-image-v2` for a **variations grid** (4–64 candidates per call with `target_palette`) | Pixen ignores palettes, so run Pixiful's own requantize step on the result. Pad to multiples of 4. |
| **Edit** (text instruction on a layer or selection) | `edit-image-pixen` (job, 1 gen) | `edit-images-v2` (Pro) for several frames at once | Sides must be multiples of 4 and ≤ 256. Pad with transparent pixels and crop back. |
| **Inpaint** (selection becomes the mask) | `inpaint` (sync, ≤ 200×200, about $0.0075) | `inpaint-image-pro-flash` (≥ 32, ≤ 256, 5 gen) for better quality | Both preserve unmasked pixels **exactly** (verified). Send the full layer plus a pure black/white mask. |
| **Pixelate** (import a photo or painting) | `image-to-pixelart` (sync) | `image-to-pixelart-pro-flash` (6 gen, auto size, `target_palette`) | |
| **Remove background** | `remove-background` (sync, ≤ 400×400) | – | |
| **Clean up** | `correct-pixelart` (0.1 gen) | – | Do palette reduction and unzoom **locally** (Pixiful already has median cut), not through paid calls. |
| **Animate** | `animate-with-text-v3` (job, 4–16 frames) | `animate-pixminimax` (Tier 1+ only, beta) | Output becomes frames. ≤ 256 px. |
| **Rotate / 8 directions** | `generate-8-rotations-v3` (job) | `rotate` (sync, one view change) | Lower priority for a general editor. |
| **Resize (AI)** | `resize` (sync, ≤ 200) | – | Lower priority. |

### v1 set (historical: the plan before the first release; the routes in use are in docs/architecture/ai-providers.md §4.1)

1. `GET /balance`: validate the key on entry and show remaining generations or credits.
2. `POST /create-image-pixen`: Create.
3. `POST /create-image-pixflux`: Create when "use document palette" is on.
4. `POST /edit-image-pixen` and `GET /background-jobs/{id}` / `DELETE /background-jobs/{id}`: Edit, plus the shared job runner with cancel on abort.
5. `POST /inpaint` (≤ 200 px) with `POST /inpaint-image-pro-flash` as a fallback for 201–256 px: Inpaint.
6. `POST /image-to-pixelart`: Pixelate.

Defer Animate (`animate-with-text-v3`) and variations (`generate-image-v2`) to v1.1. Both work, but they take 30–180 s and cost 3–15× more, so they need the cost confirmation UI first. Skip characters, tilesets and maps. They create server-side assets in the user's PixelLab library, which is PixelDoll's territory.

### Adapter rules

- Detect jobs by `background_job_id`, not by status code (`animate-with-text-v3` and `generate-8-rotations-v3` answer 200).
- Normalize results as `last_response.images ?? [last_response.image]`. Ignore `image_url` because it has no CORS.
- Show `last_response.queue_position` and `estimated_wait_seconds` while waiting. `progress` is unreliable: it ended at 0.60 on a finished job and sat near 0.2 for most of a 75 s run.
- A mid-run picture is a preview, never a result. Live on 7 December 2026 (32 × 32, polled every 0.7 s): `edit-image-pixen` sent `type: "message_progress_image"` with `last_response.image` about 12 s into a 20 s job and kept that key until done; `create-image-pro-flash` and `inpaint-image-pro-flash` sent only `message_progress` until `completed`; `generate-image-v2` and `inpaint-v3` sent no image until `message_done`, which arrived while `status` was still `processing` (for `generate-image-v2`, 34 s before `completed`). `create-image-pixflux` and `inpaint` answered synchronously (no job). Spend for the probe: $0.23.
- Send PNGs as raw base64 without a `data:` prefix. Masks are RGB black/white, the same size as the image.
- Enforce size rules client-side before spending money: pixen sides must be multiples of 4 with area ≤ 262,144 px, and square below 32; `no_background` needs area ≤ 65,536. Pixflux takes ≤ 400 per side, legacy inpaint ≤ 200, edit-pixen ≤ 256. The server also returns 400/422 for these **without charging** (verified for 422).
- Map errors: 401 means bad key, 402 means out of credits (link to the PixelLab account page), 422 means a bug (log `detail`), and 429/529 mean back off and retry later.
- Never log or persist the token outside the user's chosen storage. Cancel jobs on abort, because queued jobs are not billed.

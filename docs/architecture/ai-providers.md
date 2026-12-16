# AI providers: architecture spec

Status: **final spec for implementation**, 6 December 2026. Pending owner decisions are listed in §15. This page supersedes the interface sketch in [tech-stack.md §5](../research/ai/tech-stack.md#5-recommended-architecture) and the "port (shape, not final)" on the board card *Let the host choose the AI provider*. Evidence comes from the research in `docs/research/ai/`: [codebase-integration.md](../research/ai/codebase-integration.md), [tech-stack.md](../research/ai/tech-stack.md), [pixellab-api.md](../research/ai/pixellab-api.md) and [ux-research.md](../research/ai/ux-research.md). Line references are at `24057bf`.

## Rulings that amend this spec (orchestrator, 6 December 2026)

The UX decision ([ux-decision.md](../research/ai/ux-decision.md)) and this spec were written in parallel. Where they disagree, and where the owner widened the scope afterwards, these rulings win. `src/ai/types.ts` is the binding contract and already reflects them.

1. **Entry is the Generate tool, not a selection action.** §11 is replaced by ux-decision §4–5: when AI is off, one Edit-menu row ("Generate with AI…") opens setup; when AI is on, a Generate tool appears at the end of the rail (shortcut **P**) and the options bar becomes the prompt. There is no selection action in v1. The tool is visible at start-up only when the `ai` option (either form) has `ready: true` (amended by ruling 13); the app sets `ready` from its own flag after the first successful key check. *(Amended 8 December 2026 by ruling 61: the Edit row and `ready` are gone; the tool shows from the start, and AI is set up and turned off in Main menu › AI.)*
2. **The owner asked for every PixelLab feature that fits one open document.** PixelLab exposes three models and a full action list, all as data, so the bar never grows: *Pixel art* (Fast: `create-image-pixen` and `edit-image-pixen` only, a box as the edit of its window), *Pixel art Pro Flash* (create, edit and inpaint up to 256 px, saves to the user's PixelLab gallery, stated in its description) and *Pixel art Pro* (`generate-image-v2` with many candidates, `inpaint-v3`). Actions under "More": Convert to pixel art, Remove background, Reduce colors, Clean up, Unzoom, Resize, Rotate, 8 directions (frames), Animate (frames), Match style, Edit all frames (frames in, frames out). Characters, tilesets, maps and other server-side library assets stay out. The silent Pro Flash fallback stays rejected; Pro Flash is a visible model choice.
3. **Actions can return frames.** `AiActionInfo` carries `input` (`none` | `image` | `frames`), `prompt` (`required` | `optional` | `none`), `output` (`image` | `frames`) and `size` (`same` | `options`). Commit mode `frames` inserts the frames after the current frame (or writes into the existing frames for `input: "frames"`) in one undo step.
4. **Keys: "Remember on this device" is unchecked by default** in the standalone app, as in PixelDoll and pixellab-gallery (owner decision, 8 December 2026, reversing the earlier checked default). A key stays with the tab unless the person opts in, so a shared computer never keeps it by accident; the cost is pasting it again in a new tab. Remove is always one click, and the origin stays single-purpose (§9.1).
5. **Keep after a box edit adds a layer holding only the changed pixels** (UX §6); a whole-layer edit replaces (this spec §6.1); create adds a layer.
6. **PixelLab is wired into the app.** The owner asked for native PixelLab support and live testing with their own key, and PixelLab permits the integration (§9.3).
7. **The AI SDK bridge type test uses local declarations** of the `ImageModelV2`–`V4` shapes copied from `@ai-sdk/provider` (Apache-2.0, credited in a comment), so no new devDependency is needed.

Round-2 rulings (orchestrator, 6 December 2026). The AI port is **experimental until 1.0** ([public-api §7](public-api.md#7-stability)).

8. **Port names and defaults.** *(The optional `{ fetch }` argument is superseded by ruling 34: every call now takes a required context.)* `AiModelInfo.output` is renamed `kind` (`"pixel"` | `"image"`); `transparency`, `palette` and `maxCount` are optional (defaults `"none"`, `"none"`, 1); `AiOutputImage.fit` is optional (exact when the image is the target size, else resample). `models()` and `verify()` take an optional second argument `{ fetch }`. `allow.commit` may list `"frames"`; a list without it refuses frame-output actions before any request.
9. **Forward compatibility.** The runtime hides models, actions and options whose enum-typed fields hold a value it doesn't recognize, and definitions with an unknown `auth`, so a provider written for a newer Pixiful degrades instead of breaking.
10. **`auth: "none"`** for providers with no key at all (a local server). `connect` receives `null`; the setup dialog lists only `auth: "key"` providers.
11. **Provider messages reach the user.** For `unsupported`, `too-large`, `invalid`, `refused`, `quota`, `forbidden` and `unavailable`, a non-empty provider `AiError` message is shown (redacted) instead of the §10 text; raw provider text stays in `detail`. The transport has no message table: adapters throw `""` (standard text) or one short curated sentence. PixelLab's failed background job is the one `unavailable` with a message: "PixelLab couldn't finish this: {reason}." when its own reason is one short plain line (at most 160 characters, no markup or JSON, control and bidi characters removed, key redacted).
12. **Transport is public** as `pixiful/ai/http` (`http`, `poll`, `sleep`, `fail`, `AiError`, `isAiError`, `redact`). Helpers that only tests need are no longer exported from the adapter entries (`ai-shared.ts`, `ai-image.ts`, `providers/*-util.ts`).
13. **Start-up visibility without eager work.** *(Superseded 8 December 2026 by ruling 61.)* The editor no longer resolves `providers()` or reads storage at start-up (about 110 B of eager code). The Generate tool shows when `ready` is true, or after Main menu › Generate with AI resolves the providers and finds a usable one (`auth` `"host"` or `"none"`, or a saved key); otherwise that row opens setup.
14. **OpenAI-compatible services and sources.** `openAi({ baseURL, id, label, models? })` offers every id the service lists (or `models`), never the GPT Image seeds; GPT Image fields go only to `gpt-image-*` ids, others get `response_format: "b64_json"` and `image`. Every `baseURL` must be https (http only on localhost). OpenAI, Gemini and the AI SDK bridge box-downscale sources over 1024 px (§15.10). The bridge sends the nearest common aspect ratio, or `info.size(target)` when given, never the raw document size.

Round-3 fixes (6 December 2026), from the review of the round-2 port:

15. **Compatible services and base URLs.** A `baseURL` with a query, a fragment or credentials throws; the URL is normalized (origin and path, no trailing slash). Without a `label`, a compatible service is named by its host (`llm.example.com`), never "OpenAI". With `models` given, `verify()` accepts a service that has no `GET /models` (404, 405, another 4xx or a non-JSON reply) and still reports `auth`, `forbidden` and network failures.
16. **Gemini keys that may not list models.** A 403 from `GET /models` falls back to the seed models, and Check accepts the key; a bad key (`API_KEY_INVALID`) is still `auth`.
17. **Provider text is bounded.** A provider's own message (ruling 11) is shown as its first line, at most about 200 characters (cut at a word, with "…"), and the standard text replaces it when it is empty or looks like markup. `detail` is clipped to 500 characters after redaction, for every error the runtime classifies.
18. **Malformed provider data degrades.** Definitions that are not objects or lack a string `id` or `label` are hidden. A model list that is not an array reads as empty; models, actions and options without a string `id` and `label`, and `actions` or `options` that are not arrays, are dropped, so a broken list is never reported as a network error.
19. **Transport.** `http()` calls the given `fetch` unbound, so `{ fetch: window.fetch }` works in browsers. The AI SDK bridge maps status 402 to `quota`, 404 to `unsupported` and 413 to `too-large`, like `http()`, and leaves redaction and clipping of its `detail` to the runtime.
20. **Keep with the target layer gone.** When the captured layer was deleted and no other commit mode is allowed, Keep reports `stale` ("The layer this result was for was deleted.") rather than a policy refusal.

Round-3 runtime fixes from the live PixelLab run (6 December 2026):

21. **Background warnings are truthful.** A provider that can't make a transparent background warns with code `background`, stating only its limit ("PixelLab can't make the background transparent at this size."); core finishes the sentence with what its key-out did: ", so Pixiful removed it instead.", ", so it was kept." (no plain background, as in a full scene) or ", so Pixiful removed it where it could." (some of several images). A trailing ", so …" clause in the provider's text is replaced.
22. **Results from the whole picture go above it.** When the source is the visible picture (an image action with no layer scope, or a box edit), a kept new layer goes above the topmost visible layer with pixels in the window, so it is above every layer it came from. A result from one layer goes directly above that layer. New frames made from the whole picture start blank, so no copy of the art covers the result.
23. **No prompt for actions without one.** An action whose `prompt` is `"none"` sends `prompt: ""` and records `provenance.prompt` as `""`, whatever the field still holds. A new layer from an action without words is named after the action ("Remove background"), like its undo step.
24. **Keep never overwrites what the person drew during the run.** The target layer's pixels in the window are captured at submit when a commit could overwrite them (`replace`, Edit all frames). If any pixel that commit would write has changed, Keep puts the result on a new layer instead (across the same frames for Edit all frames) and returns `warning`: "The layer changed since the AI started, so the result went on a new layer." With new layers not allowed, Keep is refused as `stale`: "The layer changed since the AI started, so Pixiful didn't replace it."
25. **New frames are appended.** Frames output that adds frames goes after the last frame, never into the middle of an animation, and the first new frame is selected.
26. **Minimum area.** `limits.minArea` is the smallest width × height a provider accepts; smaller areas are refused as `too-large` before paying.

Round-4 port changes (6 December 2026), from the API challenge ([public-api §9](public-api.md#writing-a-provider-pixifulaihttp)):

27. **Downloads and cookie sessions.** `http(o, url, { as: "blob" })` resolves a 2xx reply as a `Blob`, with the same safe fetch defaults, status mapping and redaction, so a provider whose result is an image URL or raw bytes needs no hand-rolled `fetch`. `credentials: "same-origin"` sends the page's cookies to its own origin for a host provider whose session is a cookie; the default stays `"omit"`.
28. **Host sign-in failures.** For `auth: "host"` or `"none"`, an `auth` error shows the provider's own message (bounded as in ruling 17), or "{P} needs you to sign in again.", and never a **Fix key** button: there is no key to fix.
29. **Unknown error codes.** A provider error whose code this version doesn't know (from a newer port) becomes `unavailable`, in the run and in `onActivity`, with the original code at the start of `detail`. There is no port version number: the port is experimental until 1.0, and older cores ignore fields they don't know.
30. **Provider text is bounded and plain.** Model, action, option and choice labels and the key field's label (60 characters; a choice without a string value and label is dropped), descriptions, hints and notice lines (300), warnings (200), and taglines, origins, cost text and account summaries (100) are clipped with "…", and have control and bidirectional control characters turned into spaces. `key.getUrl` and `links.*` must be `https:`; any other link is dropped. Redaction also covers the `Key <token>` header form (fal) and `r8_`, `hf_` and `xai-` keys.
31. **The AI SDK bridge never hides other providers.** A model with a spec version the bridge doesn't know still yields a definition; its `connect` throws `unsupported`, so only that row breaks, visibly. `fromAiSdkImageModel((key) => model, { ..., origin })` is a BYOK form (`auth: "key"`) that builds the model from the user's key when the provider connects.
32. **Progress.** `AiProgress.fraction` is clamped to 0–1; a value that is not a number is dropped. `AiProgress.preview` is a picture of the result so far (PixelLab's `edit-image-pixen` job sends one while it works). Core decodes it and cleans it up as it does a result (fit, background, box and palette), drops it after the provider returns, on Stop or on an error, and never offers it to keep; a newer preview replaces an older one.
33. **Action hints for PixelLab's newer endpoints.** `AiActionInfo` gains `insert: "between"` (only the current and next frame are sent; the result frames go between them; refused on the last frame), `commit: "new-layer"` (Keep defaults to a new layer), `maxPromptLength` (overrides the model's) and `group` (`"Fix"`, `"Redraw"` or `"Frames"` in the More list). `AiRequest.current` is the index of the person's frame in `frames`.
34. **One context for every provider call.** `models(ctx)` and `verify(ctx)` take a required `AiReadContext`, `{ signal, fetch }`, and `run(request, ctx)` takes `AiRunContext`, which extends it with `codec` and `progress`. A provider never needs the page's global `fetch`, so the built-in factories no longer take a `fetch` option. `estimate` is gone: nothing called it.
35. **`connect` matches `auth`.** `AiProviderDefinition` is a union: `auth: "key"` definitions have `connect(key: string)`, and `"host"` and `"none"` definitions have `connect()`, so TypeScript catches a host provider that waits for a key, or a BYOK provider that forgets it.
36. **No request seed.** `AiRequest.seed` is removed: the editor never set it. A provider may still return `AiOutputImage.seed`, which is recorded in the kept result's provenance. PixelLab's Pro Flash sends a seed itself, because that endpoint needs one: a new random whole number each run (round 5; a fixed 0 made Try again return nearly the same image), recorded as the image's `seed`.
37. **Keyless OpenAI-compatible servers.** `openAi({ baseURL, auth: "none" })` skips the key dialog and sends no `Authorization` header; without `baseURL` it throws. Compatible means the OpenAI Images API (`/images/generations`, `/images/edits`, `GET /models`); OpenRouter's `/api/v1/images` is not supported this way.
38. **Stored prompts.** The `prompts` preference (the last 20 prompts sent, a JSON array) holds the person's own words; `AiStorage` documents that hosts should store it no more durably than keys, or not at all.
39. **A picture action changes the art's own layer.** An image → image action run with no box while the active layer is empty but other layers have art (Remove background, Clean up, Reduce colors, Convert, Turn to face, Redraw at a new size, Fix upscaled) works on the visible layer with the most pixels in this frame, the topmost on a tie (`AiRuntime.artLayer`; round 5: the topmost could be a small patch a kept box edit left above the drawing): the run makes it the active layer, the bar names it first ("On: Layer 2"), the scope is `layer` in `onActivity`, and Keep replaces that layer as one undo step. `commit: "new-layer"` actions (Make a normal map) still add a layer, now on top of the stack and whole. Words without an action keep the picture source and a new layer on top. Redraw at a new size replaces too: the window is cleared and the redraw is centered in it.
40. **Truthful requirements and prices.** A size refusal names what has the limit, the action or else the model, never the provider ("Pixel art can change up to 256 × 256 pixels at once."), with one sentence per kind of limit; `AiRuntime.limits()` returns the limits `check()` uses, so a suggested model or box size always fits. PixelLab's cost hints are the measured, size-dependent ranges; a provider that bills in generations (Make a normal map) states its hint in generations too. Try again shows Generate's price when Generate does. An action runs on one press ("Runs now") only when it takes no words and has no options; those rows are buttons with their price.
41. **Snapping keeps the art's own colors.** When art was sent (a source, or frames), palette snapping targets the palette plus the colors already in that art, up to 256, so the person's own off-palette colors are never recolored. Actions with `palette: "keep"` are never snapped, and always receive the palette, whatever Colors says, so Reduce colors' My palette decides for itself.
42. **Options can depend on another option.** `AiOptionInfo.when: { option, values }` shows an option only while another option of the same model or action has one of `values` (Reduce colors' Number of colors with Pick a number, Dithering strength with dithering on). An older editor shows it always. Action option values last for the session, across runs and Keep.
43. **Model options only where the endpoint takes them (round 5).** `AiOptionInfo.scopes` limits a model option to the requests whose endpoint takes it: `"create"` (nothing sent), `"selection"` (a box with its mask) or `"layer"` (a layer or the whole picture without a box). The runtime drops the others from `AiRequest.options`, and the popover shows only the options of the request Generate would make now. PixelLab: Style on create and box edits, Color limit on create, Keep colors on layer edits.
44. **A rate limit holds every start (round 5).** While a 429's countdown runs for the chosen provider, Enter, Generate and quick actions say the wait instead of sending.
45. **A create is fitted around its subject (round 5).** `AiOutputImage.fit: "subject"` is for something new drawn on a canvas padded past the request: core keys the background out, then scales what was drawn into the request size, instead of a center crop that cut a 17 × 9 heart. A create on a canvas under 4 × 4 is refused before sending: "Drawing something new needs a canvas of at least 4 × 4 pixels. Make the canvas bigger first."
46. **Session state is per model and goes with Turn off AI (round 5).** Each model keeps its own option values for the session. Turn off AI also forgets this session's action words, option values, More's open state and the armed action, as its confirmation says. *(8 December 2026: that action is now **Remove all keys…** (ruling 61) and still forgets them; turning off Use AI keeps them.)*
47. **A picture action reads the layer with the most art (round 5).** See ruling 39: the visible layer with the most opaque pixels in this frame, so a small patch a kept box edit left on top is not mistaken for the drawing.
48. **Reduce colors with My palette is exact (round 5).** When a palette strip was sent, PixelLab's adapter snaps the result onto it, so no near color survives; Pixiful's own snapping still never touches `palette: "keep"` actions.
49. **Long animations run in parts (round 5).** `AiActionInfo.framesPerRun` lists, by longer side, how many frames one run changes; `reference: "current"` marks Copy look's reference frame, which is sent with every part and not counted. The editor shows the price of every part ("16–30¢ · 2 parts"), the Generate label says "runs in N parts", the runtime's timeout covers every part, and the adapter sends the parts one after another and returns the frames in order with their costs added.
50. **An armed action that every model runs alike shows its options in the model chip's place (round 5).** The chip reads "Options" (`aria-label` "<action> options"); with no options there is no chip. Round 6: the model chip is a label, not a button, so an action that every model runs alike shows no chip; its options are in the tool's ▾, the one door to the settings.
51. **Labels keep their first word (round 5).** The action chip, the model chip and the status may shorten only after their first word; while it runs or results show, the read-only words shrink to 120 px first, so Stop and Keep stay inside the bar.
52. **Frame extras on an empty frame (round 5).** On an empty frame of an animation with art in other frames, More still lists the actions that work across frames (Edit all frames, Copy look, Reduce all frames).
53. **Failures say what went wrong and what they cost (round 5).** `bad-response`, `empty`, a different drawing, the area limit and a job PixelLab lost (404 while polling: `unavailable`, "PixelLab lost track of this job. Try again.") each have their own words; Details lead with "HTTP <status>"; other words are asked for only after `refused` or `empty`. `AiFailure.cost` and the `error` activity's `cost` carry what a failed paid job cost, and the card ends with "It cost 2¢." A stopped run and a long animation in parts show no actual cost (PixelLab gives none), only the price shown before.
54. **A create on a blank drawing goes into its one layer (round 5).** With one visible, unlocked layer that is empty in every frame and active, a create's Keep replaces into it instead of adding a layer above an empty Layer 1; the layer keeps its name and the undo step names the words.
55. **Pro Flash gets a new seed each run (round 5).** A random whole number, recorded as the image's `seed` and so in provenance; a fixed 0 made Try again return nearly the same image.
56. **An action's provenance names its endpoint (round 5).** `AiResult.model` (and so `provenance.model`) is the PixelLab endpoint that answered an action (`edit-animation-v2`), because many actions use one endpoint whatever model is picked.
57. **Nothing to keep (round 5).** A Keep that would change no pixel records nothing, emits no `commit`, says "No changes to keep." and closes the results.
58. **A rejected replacement key (round 5).** With a key saved, a new key that fails its check shows *New key rejected*, and the field says the saved key is kept.

Host access rulings (7 December 2026), from the host-supplied access review ([§8.3](#83-host-supplied-access-decision-record)):

59. **A host provider follows the host's current access.** `auth: "host"` and `"none"` definitions are connected again for every run and every model list, never cached, so `connect` reads the host's credentials as they are now. A run keeps the provider it started with (its polls and cancel).
60. **`signIn()` on a host definition** is offered as **Sign in** where an `auth` failure would otherwise leave the person stuck, and the providers are read again when the promise it returns settles.

AI visibility rulings (owner, 8 December 2026):

61. **Generate shows by default; Use AI is the person's off switch.** *(Supersedes ruling 13 and the visibility part of ruling 1.)* With the `ai` option (either form), the Generate tool is in the rail from the start; no provider code loads and no host storage is read for it. `ready` is deprecated in the option (both forms) and ignored; TypeScript still accepts it, so typed hosts keep compiling. The editor no longer writes the `ready` preference, and the app's `pixiful:ai:ready` flag is gone (Remove all keys still clears a leftover one).
    - **Main menu › AI** (after Palette, before Help) replaces the top-level "Generate with AI…" row: **Generate…** (P while the tool shows; it turns Use AI back on and selects the tool), **AI providers** (when a listed provider takes a key, or in the loader form, which can't tell before `load`), a separator, and the checkmark **Use AI** ("On this device").
    - **Use AI off** hides the tool, frees P for host tools, drops it from the shortcut sheet and toasts "AI is off on this device. Turn it back on in **Main menu › AI › Use AI**." (the path shows as one chip) The editor saves it itself as `localStorage["pixiful-ai-off"] = "1"` (removed when turned on), read synchronously once at mount and only when `ai` is set. No host option, `providers()`, key check or sign-in changes it. Blocked storage keeps the choice for the page. It is shared by every editor on the origin in that browser profile, and open editors don't sync live. Session state is kept, and a result that finishes while it is off waits without the "AI result ready" offer until AI is on again.
    - **Why the editor stores it** (amending ruling 6 in §0): `AiStorage` is async and, in the loader form, absent until `load`, so the tool would flash in and out at start, or the editor would have to load provider code to decide. A host option would let a host override the person's choice, and every host would have to wire it; PixelDoll recreates the editor per image and passes no storage. A host settings hook was considered and deferred until a host asks.
    - **First use without a provider** has no dead end: the bar shows the field and Generate with "Generate asks for an AI key first." (key providers) or the host's own signed-out message (host-only with `signIn`). Generate with words opens the key dialog titled "Generate with AI", whose main button reads **Save and generate** under the billing notice; one press saves the key and runs those words once. Without words it only opens setup; Cancel keeps the words and runs nothing. Host-only: Generate calls `signIn()` (one at a time) and runs the words if a provider is then ready. Enhance stays hidden until a provider is ready. If AI can't start (the loader or provider code fails), the bar says "AI couldn't start." with Retry.
    - **Remove all keys…** replaces the dialog's "Turn off AI" (confirm "Remove all keys?", button **Remove**, toast "Keys removed."). It clears keys and AI choices as before but no longer hides Generate, which asks for a key again.

Not done in round 5: `getState().tool` still reports the last built-in tool while Generate is active. `ToolId` is a closed union returned by `getState()` and accepted by `setTool`; adding `"generate"` would break hosts that switch over it, so it waits for a separate, explicitly additive field.

### Breaking changes on 8 December 2026

- `ready` is deprecated in `AiEditorOption` (both forms) and ignored; typed hosts that still pass it compile, so a host following `main` never breaks on it. Delete it when convenient. The Generate tool now shows whenever `ai` is given (ruling 61).
- The editor no longer writes the `ready` preference through `AiStorage`; a host that read it to pass `ready` can drop that code.
- Not API, but visible: the key dialog's "Turn off AI" is now **Remove all keys…** and keeps Generate shown; turning AI off is Main menu › AI › Use AI.

### Breaking changes in round 4

The port stays experimental until 1.0, so round 4 breaks code written against rounds 2 and 3:

- `models(signal, ctx?)` and `verify?(signal, ctx?)` are now `models(ctx)` and `verify?(ctx)` with a required `{ signal, fetch }` (ruling 34). Use `ctx.fetch`, never the global one.
- `AiProvider.estimate` is removed.
- `AiProviderDefinition` is a union on `auth`: `"key"` has `connect(key: string)`, `"host"` and `"none"` have `connect()`; `connect(null)` no longer type-checks (ruling 35). The parts are exported as `AiProviderDefinitionBase`, `AiKeyProviderDefinition` and `AiKeylessProviderDefinition`.
- `AiRequest.seed` is removed (ruling 36).
- `createOpenAiProvider`, `createGeminiProvider` and `createPixelLabProvider` no longer take a `fetch` option; the editor's fetch arrives in every context. `createOpenAiProvider(null, …)` makes a keyless provider.
- `fromAiSdkImageModel()` no longer throws at creation for an unknown spec version; `connect` rejects with `unsupported` instead (ruling 31). Its host form returns `AiKeylessProviderDefinition` and its BYOK form `AiKeyProviderDefinition`.
- A provider error with an unknown code now reaches `onActivity` as `unavailable` (ruling 29), and provider text, links and progress are bounded (rulings 30 and 32).

Additions in round 4, not breaking: `http(…, { as: "blob" })` and `credentials` (ruling 27), `openAi({ auth: "none" })` (ruling 37), the BYOK form of the AI SDK bridge (ruling 31) and the action hints (ruling 33).

### Breaking changes in rounds 2 and 3

The AI port is experimental until 1.0 ([public-api §7](public-api.md#7-stability)); these changes from rounds 2 and 3 break code written against the first port:

- `AiModelInfo.output` is now `kind` (`"pixel"` | `"image"`).
- `fail()`, `sleep()` and `poll()` no longer take a provider label; the runtime writes every message from the code.
- A host provider (`auth: "host"`) no longer shows the Generate tool at start-up by itself: pass `ready: true`, or the tool appears after Main menu › Generate with AI finds it (ruling 13). *(Reversed 8 December 2026: the tool shows by default and `ready` is ignored; ruling 61.)*
- `allow.commit` without `"frames"` now hides frame-output actions and refuses them before any request.
- The AI SDK bridge no longer sends the document size as `size` when `info.model.limits` is set, and sends the nearest common `aspectRatio` rather than the exact reduced ratio; pass `info.size(target)` for a model that takes exact sizes.
- A `baseURL` with a query, fragment or credentials now throws, and `openAi({ baseURL })` without a `label` is named by the service's host.


## 0. Decisions in one screen

1. **One port, owned by Pixiful, with no vendor names in it.** It contains types only (`src/ai/types.ts`) and has zero runtime bytes. Providers are plain objects. There is no registry, no loader and no plugin system.
2. **Core decides *what*, the provider decides *how*.** Core chooses the scope, the target size, the source pixels, the mask, the background, the palette and the count. The provider chooses the endpoint, padding, upscaling, mask encoding, prompt wrapping, polling and cancellation. The port has **no `operation` enum**: the mode follows from which inputs are present (§3.1).
3. **Core normalizes every result once** (key out the background, fit to size, threshold alpha, snap to the palette, clip to the mask), then commits it as **one undo step** through `writeCels` or `CelEdit`. Host policy therefore always applies.
4. **Built-in adapters for PixelLab, OpenAI and Gemini.** Each is one file of raw `fetch` with no dependencies, about 1–1.5 KiB gzip, and loads lazily. Host providers (`auth: "host"`) are equals and use the same port.
5. **No AI SDK runtime.** A structural bridge, `fromAiSdkImageModel()`, ships in v1 on its own subpath `pixiful/ai/ai-sdk`. It never imports the SDK, so no other entry pays for it. It is built last and does not block anything.
6. **The editor stores no keys and no AI choices.** Keys and preferences go through an optional host-supplied `AiStorage`. Without one, they live in memory for the life of the workspace. The one exception (ruling 61, 8 December 2026) is the non-secret Use AI flag `localStorage["pixiful-ai-off"]`, which the editor reads synchronously at mount so a turned-off tool never flashes in and no provider code loads to decide. The standalone app supplies `sessionStorage` by default and `localStorage` only behind "Remember on this device".
7. **Near-zero eager bytes.** The editor chunk gains only a menu row, a selection action, a shortcut, one `import()` and a destroy hook, budgeted at ≤ 0.5 KiB gzip. A size check **fails the build** if any module under `src/ai/` or `src/ui/ai/` reaches the first-interaction graph.
8. **No automatic retries of paid calls.** Free, idempotent reads (job polls, the key check) may be retried. Nothing loops over `count`.
9. **No new capability flag and no project-format change in v1.** A host enables AI by passing `ai` and restricts it through `ai.allow`. Provenance goes to the host through `onActivity`. Storing provenance in the project file is a separate card.

## 1. Data flow

```
 user: Generate (selection action / Edit menu / shortcut)          [eager: ~0.4 KiB in mount chunk]
   │  import("./ai/ai-surface.js")                                  [lazy UI chunk]
   ▼
 AiSurface (src/ui/ai/)  ── resolves options.ai (object or async thunk)
   │  first use of a provider: key dialog (auth:"key") ─► AiStorage.setKey (host/app owns storage)
   │  first run with a provider: notice toast ─► AiStorage.setPreference("notice:<id>")
   ▼
 AiRuntime (src/ai/ai-runtime.ts)
   1. capture   { doc, sessionId, layerId, frameId, scope, window, mask, source } — commitFloating() first
   2. request   AiRequest { model, prompt, size, source?, mask?, background, palette?, count }
   3. guard     model limits, prompt length, host allow-list  → refuse before any paid call
   4. run       provider.run(request, ctx{ signal(user ∪ timeout ∪ destroy), progress, fetch, codec })
   │                │  provider: choose endpoint, pad/upscale, encode mask, wrap prompt, POST, poll, DELETE on abort
   │                ▼
   │             AiResult { images[{image, fit}], cost?, warnings?, sentPrompt? }
   5. normalize  decode → key background → fit (crop/resample, or around the subject) → binary alpha → palette snap → clip to mask
   6. stale?     doc identity, layer/frame existence, canvas size  → discard or fall back
   7. preview    candidate strip + viewport overlay (no history)
   8. commit     Done → one undo step: new layer (batch addLayer+writeCels, origin "user") or replace (CelEdit through mask)
   9. report     onActivity({ type: "commit", provenance })  — no key, no pixels
```

## 2. Module layout and chunking

| Path | Contents | Loaded |
|---|---|---|
| `src/ai/types.ts` | The whole public port (§3). Types only. | Never: erased |
| `src/ai/index.ts` | **Entry `pixiful/ai`**: the `pixelLab()`, `openAi()` and `gemini()` definition factories (each `connect` is an `import()`), `AiError`, `isAiError`. Target ≤ 0.6 KiB. | When a host or the app imports it |
| `src/ai/providers/pixellab.ts` | **Entry `pixiful/ai/pixellab`**: `createPixelLabProvider(key, opts?)`. Target ≤ 1.5 KiB. | On first use of that provider |
| `src/ai/providers/openai.ts` | **Entry `pixiful/ai/openai`**: `createOpenAiProvider(key, opts?)` with an optional `baseURL`. Target ≤ 1.5 KiB. | Same |
| `src/ai/providers/gemini.ts` | **Entry `pixiful/ai/gemini`**: `createGeminiProvider(key, opts?)`. Target ≤ 1.2 KiB. | Same |
| `src/ai/ai-sdk.ts` | **Entry `pixiful/ai/ai-sdk`**: `fromAiSdkImageModel()`. Target ≤ 0.6 KiB. | Only when a host imports it |
| `src/ai/ai-http.ts` | Shared by the adapters: `request()` (fetch defaults, status → `AiError` mapping, `redact()`), `AiError`. | Shared lazy chunk `ai-http-*` |
| `src/ai/ai-codec.ts` | `createCodec()` (PNG and mask encoding, base64, scale and pad), built over the `encodePng`/`decodeImage` passed in from `src/io/browser.ts`. | In the UI chunk; reaches adapters through `ctx.codec` |
| `src/ai/ai-runtime.ts` | `AiRuntime`: provider connection cache, capture, guard, run, timeout, stale check, `onActivity`. | Lazy UI chunk |
| `src/ai/ai-normalize.ts` | The pure pipeline over `PixelBuffer` (§5). No DOM. | Lazy UI chunk |
| `src/ai/ai-commit.ts` | `commitNewLayer()` and `commitReplace()` (§6.2). | Lazy UI chunk |
| `src/ui/ai/ai-surface.ts` | The lazy entry the workspace imports: prompt bar or compact sheet, candidate strip, overlay. | Lazy UI chunk `ai-surface-*` |
| `src/ui/ai/ai-dialogs.ts` | Key dialog ("AI providers"), with what leaves the editor, built on `Workspace.dialog`. | Lazy UI chunk |
| `src/ui/ai/ai-styles.ts` | CSS adopted as a second constructable stylesheet, so it stays out of `STYLES`. | Lazy UI chunk |
| `app/ai-storage.ts` | The standalone app's `AiStorage` (§8.2). | App only, loaded inside the `ai` thunk |

Rules:

- `src/ui/workspace.ts` and `src/types.ts` may use `import type` from `src/ai/types.ts`. **No eager module may import a value from `src/ai/` or `src/ui/ai/`.** If eager code and AI code both import a module, Rolldown hoists it into the eager chunk ([codebase-integration §1.2](../research/ai/codebase-integration.md#12-how-scriptssize-checkmjs-measures)). Keep every AI-only helper under `src/ai/`.
- **The mount chunk never imports a provider.** Vendor code is reached only through `AiProviderDefinition.connect`, which the host or the app supplies. The editor bundle stays vendor-neutral.
- Adapters import only `ai-http.ts` and the types. They must not import `core.js` or the mount chunk, so a host can import `pixiful/ai/pixellab` without loading the editor. Image work goes through `ctx.codec`.
- The editor changes stay tiny. `Editor.canPaint` becomes public by dropping `private`, which costs 0 bytes. The commit code lives in `ai-commit.ts`, not in `Editor`. Overrule: the research put `replaceSelection` and `addLayerWithPixels` in the eager `Editor`.
- In `src/core/gif.ts`, export the existing private `nearest()` as `nearestColor`, so palette snapping reuses it (AGENTS.md: reuse existing logic). It costs a few bytes in `core.js`.

`vite.lib.config.ts`:

```ts
entry: {
  index: "src/index.ts", core: "src/core/index.ts", version: "src/version.ts",
  ai: "src/ai/index.ts", "ai-pixellab": "src/ai/providers/pixellab.ts",
  "ai-openai": "src/ai/providers/openai.ts", "ai-gemini": "src/ai/providers/gemini.ts", "ai-sdk": "src/ai/ai-sdk.ts",
},
```

`package.json` `exports` (types come from `tsc -p tsconfig.build.json`, which mirrors `src/`):

```jsonc
"./ai":          { "types": "./dist/ai/index.d.ts",              "import": "./dist/ai.js" },
"./ai/pixellab": { "types": "./dist/ai/providers/pixellab.d.ts", "import": "./dist/ai-pixellab.js" },
"./ai/openai":   { "types": "./dist/ai/providers/openai.d.ts",   "import": "./dist/ai-openai.js" },
"./ai/gemini":   { "types": "./dist/ai/providers/gemini.d.ts",   "import": "./dist/ai-gemini.js" },
"./ai/ai-sdk":   { "types": "./dist/ai/ai-sdk.d.ts",             "import": "./dist/ai-sdk.js" },
```

`src/index.ts` adds **type-only** exports of everything in §3, and the loader stays byte-identical. `PixelEditorOptions` gains `ai?: AiOptions | (() => Promise<AiOptions>)`.

## 3. The port (`src/ai/types.ts`)

### 3.1 Why there is no `operation` field

The UX decision is no verb chips: scope is inferred and there is one adaptive Generate button ([ux-research §8.3](../research/ai/ux-research.md#83-the-prompt-bar-desktop)). An `operation: generate | edit | inpaint` enum would push a UI verb into every provider, and different providers would need different verbs, which is how PixelLab ended up with about 50 tools. The request carries **inputs** instead:

| Inputs present | Meaning | PixelLab picks | OpenAI picks | Gemini picks |
|---|---|---|---|---|
| no `source` | create `size` from the prompt | `create-image-pixen` (sides padded to multiples of 4, area ≤ 512²; core matches a strict palette afterwards) | `POST /images/generations` | `generateContent` with text |
| `source`, no `mask` | change the whole source | `edit-image-pixen` job (≤ 256/side, padded to multiples of 4) | `POST /images/edits` with `image[]` | `generateContent` with text and an image part |
| `source` + `mask` | change only the masked pixels | Fast: `edit-image-pixen` on the window (≤ 256/side, no mask; core clips to the box); Better and Best inpaint (white = change) | `/images/edits` with no mask sent (GPT Image ignores masks, §4.2); core clips (§5) | same as the row above, with no mask sent; core clips (§5) |
| `action` set | a one-shot action declared by the model | e.g. `pixelate` → `image-to-pixelart`, `remove-background` → `remove-background` | none in v1 | none in v1 |

Actions extend the vocabulary **from the provider side**, as data on `AiModelInfo.actions`. Core never names them. The UI lists them under "Other actions" in the scope menu.

### 3.2 Interfaces

```ts
// ───────── pixels ─────────
/** Straight (non-premultiplied) RGBA, row-major; the same layout as CelWrite.data. */
export interface AiRaster { readonly width: number; readonly height: number; readonly data: Uint8ClampedArray }
/** One byte per pixel, width × height; 1 = may change. Always the same size as the request. */
export interface AiMask { readonly width: number; readonly height: number; readonly data: Uint8Array }

// ───────── what a model can do (data, not code) ─────────
export interface AiModelInfo {
  readonly id: string;                         // sent to the provider; unique within the provider
  readonly label: string;                      // "Pixel art", "GPT Image", "Nano Banana"
  readonly description?: string;               // one line shown in the picker
  /** "pixel": returns a real pixel grid at (about) the requested size. "image": a general image model; core resamples. */
  readonly output: "pixel" | "image";
  /** Accepts a source image. "mask": also honors a mask natively. Core clips to the mask in every case. */
  readonly edit: "none" | "source" | "mask";
  readonly transparency: "native" | "none";    // "none" → core keys out a plain background when transparency is wanted
  readonly palette: "enforce" | "hint" | "none";
  /** Pixel models only: the largest source and output in document pixels. Core refuses larger edits before paying. */
  readonly limits?: { readonly maxWidth: number; readonly maxHeight: number; readonly maxArea?: number; readonly minSide?: number; readonly minArea?: number };
  // minSide: the shortest side the provider accepts; minArea: the smallest width × height. Core refuses smaller areas (`too-large`) before paying.
  readonly maxCount: number;                   // images per call
  readonly maxPromptLength?: number;           // default 1000
  readonly actions?: readonly AiActionInfo[];
  readonly options?: readonly AiOptionInfo[];  // advanced settings (seed, guidance…), behind the Options disclosure
  readonly costHint?: string;                  // display text only, e.g. "≈ $0.01 per image"; never a promise
  readonly timeoutMs?: number;                 // default 120 000 (sync) — adapters with jobs declare 600 000
  readonly attachments?: AiAttachmentInfo;     // pictures it takes beside the prompt (7 December 2026); absent: none
  readonly tiers?: readonly AiTierInfo[];      // up to 3, cheapest first (Fast, Better, Best): the one tier control; absent: hidden
  readonly enhance?: AiEnhanceInfo;            // Enhance prompt for this model's own requests (§4.5); absent: none
}
/** Enhance prompt for a model's requests (`scopes`: only these kinds; default all) or one action. */
export interface AiEnhanceInfo {
  readonly scopes?: readonly AiScope[];
  readonly costHint?: string;                  // display text only, e.g. "under 0.1¢"
}
/** A tier runs another model of the provider (PixelLab: its models are its tiers) or this model with option values (OpenAI: quality). */
export interface AiTierInfo {
  readonly label: string;
  readonly model?: string;
  readonly options?: Readonly<Record<string, boolean | number | string>>;
  readonly costHint?: string;
}
/** Read by core and the Generate bar only from here, never from the editor's own tables. */
export interface AiAttachmentInfo {
  readonly max: Readonly<Partial<Record<AiScope, number>>>; // the most pictures per request kind, with words; absent or 0: none (capped at 16)
  readonly wordless?: Readonly<Partial<Record<AiScope, number>>>; // the most with an empty prompt, where it differs (a restyle)
  readonly roles?: { readonly scopes: readonly AiScope[]; readonly look: number; readonly content: number | Partial<Record<AiScope, number>>; readonly editsFrom?: number }; // kinds where each picture is a look or content, with the most of each; on an edit only from `editsFrom` pictures (then the first is a look, the rest content, unless chosen)
  readonly as?: { all?: string; look?: string; content?: string; kinds?: Partial<Record<AiScope, string>>; wordless?: Partial<Record<AiScope, string>> }; // the chip's word for a sent picture ("Look", "Reference", "Restyle", "Context")
  readonly note?: string;                      // one plain sentence, shown on pictures an edit can't use
  readonly efforts?: boolean;                  // the provider's models are efforts in listed order: the bar may move up to one that uses the pictures
}
export interface AiAttachment {
  readonly image: AiRaster;                    // sized by the editor: ≤ 512 px, tiny pixel art scaled up whole
  readonly role?: "look" | "content";          // where `roles` lists the kind (default: a look; on an edit, all but the first are content); else absent
  readonly note?: string;                      // the person's caption, ≤ 120 characters
}
export interface AiActionInfo {
  readonly id: string; readonly label: string; readonly needsSource: boolean; readonly needsPrompt: boolean;
  // … (src/ai/types.ts has every field). Round 5:
  readonly framesPerRun?: readonly { readonly side: number; readonly frames: number }[]; // runs in parts past this many frames
  readonly reference?: "current";              // the current frame is the look to copy, sent back as it was
  readonly pictures?: { readonly max: number; readonly use: string; readonly as?: string }; // attached pictures it takes ("the last frame"; the chip says `as`); absent: none
  readonly perFrame?: boolean;                 // each new frame is its own paid run (its `frames` option counts them): price and timeout × that
  readonly enhance?: AiEnhanceInfo;            // Enhance prompt for this action's words (§4.5); absent: none
}
export interface AiOptionInfo {
  readonly id: string; readonly label: string;
  readonly type: "boolean" | "number" | "choice";
  readonly choices?: readonly { value: string; label: string }[];
  readonly min?: number; readonly max?: number; readonly default?: boolean | number | string;
  readonly when?: { readonly option: string; readonly values: readonly (boolean | number | string)[] }; // round 4
  readonly scopes?: readonly AiScope[];        // round 5: only these requests show and send it; default all
}

// ───────── request / result ─────────
export interface AiRequest {
  readonly model: string;
  readonly prompt: string;                     // the user's words, trimmed, ≤ maxPromptLength
  readonly action?: string;                    // an AiActionInfo.id
  /** Target in document pixels. `source` and `mask` match it exactly. */
  readonly size: { readonly width: number; readonly height: number };
  readonly source?: AiRaster;
  readonly mask?: AiMask;
  /** "transparent": empty pixels wanted around the subject. "opaque": fill the frame. */
  readonly background: "transparent" | "opaque";
  /** #rrggbb. strict = the document palette must win (core snaps afterwards in any case). */
  readonly palette?: { readonly colors: readonly string[]; readonly strict: boolean };
  readonly count: number;                      // 1 ≤ count ≤ maxCount; v1 UI sends 1
  readonly options?: Readonly<Record<string, boolean | number | string>>;
  /** Attached pictures: the first `attachments.max[kind]` the person attached (an action: its `pictures.max`). Session-only. */
  readonly attachments?: readonly AiAttachment[];
}

export interface AiOutputImage {
  readonly image: Blob | AiRaster;             // PNG/WebP/JPEG blob or raw pixels
  /** "exact": already `size` (the provider padded and cropped back itself). "resample": any size; core fits it.
   *  "subject": something new drawn on a padded canvas; core fits it around what was drawn. */
  readonly fit: "exact" | "resample" | "subject";
  readonly seed?: number;                      // recorded in the kept result's provenance
}
export interface AiCost {
  readonly usd?: number;                       // only when the provider reports money (PixelLab usage.usd)
  readonly units?: { readonly amount: number; readonly unit: string };  // "generations", "tokens"
  readonly estimated?: boolean;
  readonly note?: string;                      // "Billed by OpenAI"
}
export interface AiWarning { readonly code: string; readonly message: string }  // plain English, shown on the strip
export interface AiResult {
  readonly images: readonly AiOutputImage[];   // ≥ 1, or the provider throws "bad-response"
  readonly model?: string;                     // the model that actually answered
  readonly cost?: AiCost;
  readonly warnings?: readonly AiWarning[];
  readonly sentPrompt?: string;                // the exact text sent, when the adapter wrapped the prompt
}

export interface AiProgress {
  readonly stage: "sending" | "queued" | "running" | "receiving";
  readonly queuePosition?: number;
  readonly etaSeconds?: number;
  readonly fraction?: number;                  // only when trustworthy; PixelLab's is not (omit it)
  readonly preview?: AiOutputImage;            // the result so far, when sent mid-run; cleaned up like a result, shown faintly, never kept
}

// ───────── execution context the runtime gives every provider ─────────
export interface AiCodec {
  png(r: AiRaster, o?: { scale?: number; pad?: { width: number; height: number } }): Promise<Blob>;   // nearest-neighbor ×scale, centered transparent pad
  maskPng(m: AiMask, o: { change: "white" | "transparent"; scale?: number; pad?: { width: number; height: number } }): Promise<Blob>;
  base64(b: Blob): Promise<string>;            // raw base64, no data: prefix
  blob(base64: string, type?: string): Blob;
  decode(b: Blob): Promise<AiRaster>;
  crop(r: AiRaster, x: number, y: number, w: number, h: number): AiRaster;
}
export interface AiReadContext {
  readonly signal: AbortSignal;                // user Stop ∪ timeout ∪ workspace destroy
  readonly fetch: typeof fetch;                // always set; tests inject
}
export interface AiRunContext extends AiReadContext {
  readonly codec: AiCodec;
  progress(p: AiProgress): void;
}
export interface AiEnhanceContext extends AiReadContext {
  readonly codec: AiCodec;
  readonly maxLength: number;                  // the most characters the rewrite may have (longer is trimmed by core)
}
export interface AiEnhanceResult { readonly prompt: string; readonly cost?: AiCost }

// ───────── a connected provider ─────────
export interface AiAccount { readonly summary?: string }  // "$24.21 credits" — shown in the key dialog
export interface AiProvider {
  /** Static data, or a free read (e.g. filter GET /v1/models). Must not bill. */
  models(ctx: AiReadContext): readonly AiModelInfo[] | Promise<readonly AiModelInfo[]>;
  /** Free key check. Resolves with account info or throws AiError("auth"). */
  verify?(ctx: AiReadContext): Promise<AiAccount | void>;
  /** The paid call. Must honor ctx.signal, cancel remote jobs on abort, never retry a submit. */
  run(request: AiRequest, ctx: AiRunContext): Promise<AiResult>;
  /** Optional: Enhance prompt (§4.5). One short paid call that rewrites request.prompt; never makes a picture. Absent: the button hides. */
  enhance?(request: AiRequest, ctx: AiEnhanceContext): Promise<AiEnhanceResult>;
}

// ───────── how a host or app offers a provider ─────────
export interface AiProviderDefinitionBase {
  readonly id: string;                         // stable, /^[a-z0-9-]{1,32}$/
  readonly label: string;                      // "PixelLab", "PixelLab via PixelDoll"
  readonly origin: string;                     // shown before the first send: "api.pixellab.ai", or the host's name
  readonly links?: { readonly terms?: string; readonly privacy?: string; readonly console?: string };
  readonly notice?: readonly string[];         // provider-specific lines for the setup dialog's notice (§9.2)
  readonly costLabel?: string;                 // "Uses Studio credits"; overrides cost display
  readonly costHint?: string;                  // first-run price on "Save and generate" (ruling 11)
}
/** Lazily import and construct in `connect`. Must not make network requests. */
export interface AiKeyProviderDefinition extends AiProviderDefinitionBase {
  readonly auth: "key";
  readonly key?: { readonly label?: string; readonly getUrl?: string; readonly format?: RegExp };
  connect(key: string): Promise<AiProvider>;
}
export interface AiKeylessProviderDefinition extends AiProviderDefinitionBase {
  readonly auth: "host" | "none";             // the host holds the credentials, or there are none
  connect(): Promise<AiProvider>;
}
export type AiProviderDefinition = AiKeyProviderDefinition | AiKeylessProviderDefinition;

// ───────── host options (PixelEditorOptions.ai) ─────────
export type AiScope = "create" | "selection" | "layer";
export type AiCommit = "new-layer" | "replace";
export interface AiOptions {
  /** Read each time the AI surface opens or the menu renders. Return [] to hide AI for now. */
  providers: readonly AiProviderDefinition[] | (() => readonly AiProviderDefinition[]);
  /** Where keys and AI preferences persist. Absent → memory only, for the life of this editor. */
  storage?: AiStorage;
  allow?: {
    readonly scopes?: readonly AiScope[];      // default all
    readonly commit?: readonly AiCommit[];     // default both
    readonly actions?: boolean;                // default true
    model?(providerId: string, model: AiModelInfo): boolean;
  };
  readonly defaultModel?: { readonly provider: string; readonly model: string };
  /** false: the host shows its own notice and terms. A string replaces Pixiful's paragraph and follows "Generating with {label}." in the first-run toast (§9.2). */
  readonly notice?: false | string;
  /** Lifecycle and provenance. Never receives keys or pixels. A throw is reported and ignored. */
  onActivity?(event: AiActivity): void;
}
export type AiKeyPersistence = "session" | "device";
export interface AiStorage {
  getKey(providerId: string): string | null | Promise<string | null>;
  setKey(providerId: string, key: string, persistence: AiKeyPersistence): void | Promise<void>;
  removeKey(providerId: string): void | Promise<void>;
  /** Choices offered in the key dialog; the first is the default. Default ["session"]. */
  readonly persistence?: readonly AiKeyPersistence[];
  getPreference?(name: string): string | null | Promise<string | null>;   // "model", "notice:<providerId>", "palette"
  setPreference?(name: string, value: string | null): void | Promise<void>;
}
export interface AiProvenance {
  readonly provider: string; readonly model: string; readonly prompt: string; readonly sentPrompt?: string;
  readonly action?: string; readonly seed?: number; readonly cost?: AiCost; readonly createdAt: string; // ISO
}
export type AiActivity =
  | { type: "start"; runId: string; provider: string; model: string; scope: AiScope }
  | { type: "result"; runId: string; images: number; cost?: AiCost; warnings: readonly AiWarning[] }
  | { type: "error"; runId: string; code: AiErrorCode | AiCoreRefusal; cost?: AiCost }
  | { type: "cancel"; runId: string }
  | { type: "commit"; runId: string; mode: AiCommit; layerId: string; frameId: string; label: string; provenance: AiProvenance };

// ───────── errors ─────────
export type AiErrorCode = "auth" | "forbidden" | "quota" | "rate-limit" | "refused" | "too-large" | "unsupported"
  | "invalid" | "network" | "timeout" | "cancelled" | "unavailable" | "bad-response";
export type AiCoreRefusal = "stale" | "policy" | "memory" | "busy" | "empty";
export interface AiFailure {
  readonly code: AiErrorCode;
  readonly message: string;                    // user-facing, already redacted
  readonly status?: number;
  readonly retryAfterMs?: number;
  readonly detail?: string;                    // redacted provider text for "Details"; never shown by default
  readonly cost?: AiCost;                      // round 5: what a failed paid request cost, when the provider says
}
// Runtime (src/ai/ai-http.ts, re-exported by pixiful/ai):
//   class AiError extends Error implements AiFailure { name = "AiError" }
//   isAiError(e): e is AiFailure   — duck-typed on name + code, so third parties need no import
```

### 3.3 Contract rules (normative)

- `connect` is pure construction with no network. `models` and `verify` are free reads. Only `run` may bill.
- `run` resolves with at least one image, or throws an `AiFailure`. It never retries a submit. It may retry a **free, idempotent read** (a job poll) up to 3 times with backoff on `network` or 5xx, because the job is already paid for.
- On `ctx.signal` abort, a provider with a remote job sends `DELETE` best effort, without the aborted signal and without `keepalive`, then throws `cancelled`.
- `fit: "exact"` means the provider padded to its size step and cropped back itself. If an "exact" image has the wrong size, core treats it as `"resample"` and adds a warning.
- `fit: "subject"` is for something new drawn on a canvas padded past the request (PixelLab's creates). Core keys the background out first (or, for an opaque request, only to find the subject), then cuts the request size out around the subject's bounding box. A subject larger than that is framed whole at the request's aspect and downscaled by dominant color. A center crop cut subjects drawn off center (round 5, live at 17 × 9). Creates on a canvas under 4 × 4 are refused before any request.
- A provider must not keep `request.source` or `mask` after `run` settles, must not log, and must not put the key in a URL, an error, a warning or `sentPrompt`.
- Every string a provider returns (labels, warnings, messages) is rendered with `textContent`. Never as HTML.

## 4. The three built-in adapters

Shared transport defaults (`ai-http.ts` `request()`): `mode: "cors"`, `credentials: "omit"`, `cache: "no-store"`, `redirect: "error"`, `referrerPolicy: "no-referrer"`. JSON bodies only, except OpenAI edits, which are multipart. Never attach a `Request`, `Headers` or init object to an error, because they carry the key.

### 4.1 PixelLab (`api.pixellab.ai/v2`, `Authorization: Bearer`)

- **Models (static data):** three, all `kind "pixel"`, `edit "mask"`, `transparency "native"`, `palette "enforce"`, `timeoutMs 600000`.
  - `pixel-art` ("Pixel art", the Fast tier): create ≤ 768 per side and ≤ 262,144 px in all with `create-image-pixen`, edits ≤ 256 with `edit-image-pixen` (a box is the edit of its window, no mask; core keeps the box), prompt ≤ 500. Options: Outline, Detail, View, Facing.
  - `pixel-art-pro-flash` ("Pixel art Pro Flash"): ≤ 256, prompt ≤ 2000. Options: Color limit (`target_palette.max_colors`, create) and Keep its colors (`use_color_palette_correction`, edit).
  - `pixel-art-pro` ("Pixel art Pro"): create ≤ 792×688 and ≤ 262,144 px, edits ≤ 512, `maxCount 64`, prompt ≤ 2000. Option: Color limit.
- **Actions (the same list on every model; Convert to pixel art follows the model):**

  | Id | Label | Group | In → out | Prompt | Endpoint | Limits |
  |---|---|---|---|---|---|---|
  | `remove-background` | Remove background | Fix | image → image | none | `remove-background` | ≤ 400 |
  | `pixelate` | Convert to pixel art | Fix | image → image | none (Pixel art), optional style hint (Pro, Pro Flash) | `image-to-pixelart`; `image-to-pixelart-pro`, `-pro-flash` (size chosen by PixelLab, `fit: "resample"`) | ≤ 2048 |
  | `animate` | Make it move | Frames | image → frames (appended); Fast 4–16 (even), Better and Best 4–40 (steps of 4) | required, ≤ 1000 | Fast: `animate-with-text-v3` (w·h·frames ≤ 524,288); Better and Best: `animate-pixminimax` (beta; a 402 or 403 shows PixelLab's own words). One action since 7 December 2026 (it merged Make a long animation): the tier picks the route. One attached picture is the pose it ends on: `last_frame`, fit inside the first frame's size (nearest neighbor, centered on transparency), its caption a line after the words. | ≤ 256 |
  | `rotations` | Turn to 8 directions | Frames | image → 8 frames | optional | `generate-8-rotations-v3` | ≤ 256 |
  | `rotate` | Turn to face | Redraw | image → image | none | `rotate` (legacy) | ≤ 128, square 16/32/64/128 |
  | `resize` | Redraw at a new size | Redraw | image → image (`size: "options"`) | required | `resize` | 16–200 |
  | `reduce-colors` | Reduce colors | Fix | image → image | none | `reduce-colors` (count, automatic or `palette_image`) | ≤ 262,144 px |
  | `clean-up` | Clean up | Fix | image → image | none | `correct-pixelart` | ≤ 1,048,576 px |
  | `unzoom` | Fix upscaled pixel art | Fix | image → image (resample) | none | `unzoom` (`quantize`) | 65,536–4,194,304 px, sides ≥ 32 |
  | `match-style` | Draw in this style | Redraw | image → image (resample) | required | `generate-with-style-v2` | ≤ 512 |
  | `normal-map` | Make a normal map | Redraw | image → image, `commit: "new-layer"` | none | `normal-map` | 8–512 |
  | `edit-frames` | Edit all frames | Frames | frames → frames (written back) | required | `edit-animation-v2` (2–16 frames: 16 ≤ 64 px, 9 ≤ 80, 4 ≤ 256); a lone frame `edit-images-v2`; a reply with another frame count is `bad-response` | ≤ 256 |
  | `fill-between` | Fill in between | Frames | 2 keyframes → frames inserted between (`insert: "between"`); an attached picture is the end instead of the next frame (then the last frame is enough) | required, ≤ 500 | `interpolation-v2` (14 frames ≤ 64 px, 2 above) | ≤ 128 |
  | `copy-look` | Copy this frame's look to all frames | Frames | frames → frames (written back; this frame unchanged) | optional | `transfer-outfit-v2` (this frame is the reference; 15 others ≤ 64 px, 8 ≤ 80, 3 ≤ 256); one image per frame sent, optionally after the echoed reference, else `bad-response` | ≤ 256 |
  | `reduce-colors-frames` | Reduce colors in all frames | Frames | frames → frames (one shared palette) | none | `reduce-colors` | ≤ 262,144 px across all frames |

- **Size handling (HOW):** pixen pads the requested size to multiples of 4, squares it below 32, crops back and returns `fit: "exact"`. A target over an endpoint's maximum (pixen area > 512², Pro beyond its aspect limits, Pro Flash > 256) is **refused with `too-large` before any request**, never generated smaller and scaled up: refusing before paying is the rule. `no_background` is sent only when the area is ≤ 65,536. Otherwise the adapter warns, and core keys out the background.
- **Palettes:** `target_palette.colors` is sent only with 2–256 colors (the API's range); otherwise it is left out and core snaps afterwards. The Color limit (2–64) is sent as `target_palette.max_colors` on its own or with the colors. Legacy action endpoints get `color_image`, a 1×N strip of the palette. Fast creates with Pixen whatever the palette, so every Fast result looks alike; core matches the colors afterwards.
- **Masked edit:** Fast sends the box's window (the box plus core's margin, ≤ 256 per side) to `edit-image-pixen` without a mask, and core keeps only the box's pixels (7 December 2026: the legacy `/inpaint` was dropped so Fast is Pixen only). Better uses `inpaint-image-pro-flash` (with a picture: the picture beside the window as `context_image`) and Best `inpaint-v3` (with words and pictures: the reference edit or the redraw on the window, below), with `mask_image` (`ctx.codec.maskPng(mask, { change: "white" })`). Test fetches fail on `/inpaint`, pixflux and bitforge (the unit and end-to-end mocks). **Pro Flash is not used as a silent fallback:** it costs about 3×, saves to the user's PixelLab gallery and has a different privacy footprint.
- **Legacy endpoints kept (PixelLab marks them LEGACY; none is deprecated in the schema or scheduled for removal):**
  - `POST /rotate`: Rotate, kept while it works. Fallback: `generate-8-rotations-v3`, keeping the one frame wanted (≤ 256, no square rule, `ceil(w·h·8/65536)` gen).
- **Not covered, on purpose:** characters, objects and their libraries, tilesets, rooms, UI asset templates, VFX (results are download links saved to PixelLab), music and sound effects, fonts, talking GIFs and lip sync, portrait ↔ sprite (`portrait-character-pro`) and `generate-ui-v2` (niche, cost undocumented), the inline "Improve my prompt" flag (`enhance_prompt` rewrites the person's words out of sight; Enhance prompt uses the standalone enhancers and `image-to-text` instead, §4.5), the 8-direction `view` (the spec uses it only with `direction_images`) and API v1. See [the coverage table](../research/ai/pixellab-api.md#coverage-of-the-v2-api).
- **Jobs:** detect a job by `background_job_id`, not by status code. Poll `GET /background-jobs/{id}` at 2 s, then ×1.5 up to 8 s. Report `queue_position` and `estimated_wait_seconds`, never `progress`. Read results as `last_response.images ?? [last_response.image]` as base64, **never `image_url`** (it has no CORS). Charge: the final job's `usage`.
- **Cost:** `usage.type === "usd"` → `{ usd }`; `"generations"` → `{ units: { amount, unit: "generations" } }`. `verify` = `GET /balance`, which yields "$24.21 credits · 0 generations left". `estimate` is omitted in v1, because `/pro-flash/cost` covers only Pro Flash.
- **Model in provenance:** a model run reports the picked model (`pixel-art`, …). An action reports the endpoint that answered (`edit-animation-v2`, `remove-background`, …), because many actions use one endpoint whatever model is picked (round 5).
- **Errors:** 401 → auth, 402 → quota, 403 → forbidden, 400/422 → `invalid` (keep `detail[0].msg` in `detail`), 429/529 → rate-limit, 5xx → unavailable. Make it move on Better and Best (`animate-pixminimax`) alone passes PixelLab's 402/403 text through as the message (≤ 200 characters, redacted), because its refusal names the plan it needs.

- **Attached pictures (7 December 2026; fields from `openapi.json`, recorded in docs/research/ai/pixellab-api.md):** what each tier takes is one table of data (`PICTURES` in `src/ai/providers/pixellab.ts`, read through `AiModelInfo.attachments`). A box always sends its window; core keeps only the masked pixels, so an endpoint without a mask still changes only the box.

  | Tier | Request | Without pictures | With pictures (field) | Most |
  |---|---|---|---|---|
  | Fast | create | `create-image-pixen` | none (the bar moves up) | 0 |
  | Fast | layer, box | `edit-image-pixen` | none (the bar moves up) | 0 |
  | Better | create | `create-image-pro-flash` | same, `style_image: { image, size, usage_description }` (the look), shrunk to fit inside the output on both sides | 1 look |
  | Better | layer, with words | `edit-image-pro-flash` (`text`) | `edit-image-pro-flash`, `method: "reference"`, `reference_image` fitted inside the window, `description` | 1 |
  | Better | layer, empty prompt | — | `edit-image-pro-flash`, `method: "reference"`, no description (a restyle) | 1 |
  | Better | box, with or without words | `inpaint-image-pro-flash` | same, `context_image` = the picture (nearest-neighbor, fit to the window's height, at most twice its width) left of the window, `bounding_box` = the window in it, `description` + "Picture: shown on the left of the context image" (with the caption) | 1 |
  | Best | create | `generate-image-v2` | same, `reference_images` (content) and `style_image` (the look), each with `usage_description` | 4 content + 1 look |
  | Best | layer, box, words, 1 picture | `edit-images-v2` (`edit_with_text`) / `inpaint-v3` | `edit-images-v2`, `method: "edit_with_reference"`, `reference_image: { image, width, height }`, `description` + "Picture: {caption, or "use the reference picture"}" | 1 |
  | Best | layer, box, words, 2+ pictures | as above | `generate-image-v2` redraw: `reference_images` = [the window, "the existing art to keep exactly", then up to 3 content pictures], `style_image` (the look), `description`. The first picture is the look and the rest content unless chosen (`roles.editsFrom: 2`), so two pictures go here without touching Use as | 3 content + 1 look |

  Best takes no picture without words on an edit (`edit_with_reference` alone returns the picture). A **caption** (`AiAttachment.note`) replaces the fixed `usage_description` of its picture; the art slot keeps its phrase. Where a picture has no text field (the reference edits, OpenAI, Gemini) each caption is a line after the prompt, `Picture: …` (numbered when more than one is sent; `src/ai/ai-captions.ts`). `generate-with-style-v2`, bitforge and `inpaint-v3`'s `context_image` (deprecated, ignored live) are not used. Captions on the Pro and Pro Flash endpoints stay within their 2,000-character prompt. Actions take pictures only where they declare `pictures`: Make it move (the last frame) and Fill in between (the end frame). The Generate bar moves to the lowest later tier that uses every picture attached, says so with Undo, and goes back when they are removed or the request changes to one that can't use them (`pickEffort` in `src/ai/ai-attach.ts`); the price and Try again are the tier that runs. A tier picked by hand with pictures attached is the choice: no switch, the pictures it can't use dim, until the pictures or the kind of request change. Tiers that can't use the pictures stay pickable; their tip says why.

  **Each picture's chip says what it is used as** for the request (`PicturePlan.as`, from `attachments.as` or the action's `pictures.as`): PixelLab Better "Look" on a create, "Reference" on a layer, "Restyle" without words, "Context" on a box; Best "Look" / "Content" (a create or a redraw) or "Reference"; Make it move "Last frame"; Fill in between "End"; OpenAI and Gemini "Reference"; a picture not sent "Not used", dimmed, why in its tip. Where the role is choosable (a create, or an edit Best redraws) the tag is the Look / Content menu.

- **A box over nothing draws something new (all providers):** when no pixel of the active layer lies inside the box's mask (other layers aren't context), Generate is a create at the box's bounds, with no margin: the tier's create route, transparent background, the result kept only inside the mask (a Same color shape too). The create's size limits and messages apply, its tiers and picture caps too. One pixel inside the mask makes it a box edit again. Actions keep a box as a box.

- **Tiers (7 December 2026, `src/ai/ai-tiers.ts`):** Fast, Better and Best are `AiModelInfo.tiers` (labels from the data). For each request the bar keys what every tier would run (the model and tier options for a prompt, the action as declared for an action); adjacent equal keys show as one choice: 3 → Fast / Better / Best, 2 → Fast / Best (the cheapest and the dearest name), 1 → no control. A tier that can't run the request (too large, too small, not offered) stays a choice of its own, disabled with why; one that can't use the attached pictures stays pickable, with why in its tip. The stored choice is the tier (PixelLab: the model id, as before, so saved preferences and the host API are unchanged; others: preference `tier:{provider}`, 0–2, default Better). A press keeps the stored tier when it is inside the choice, else stores the choice's cheapest; going back to a request with three choices shows it again. Each choice shows its own price; Try again reruns what ran.

  | Request | Fast | Better | Best | Choices |
  |---|---|---|---|---|
  | create, layer, box | Pixen | Pro Flash | Pro | 3 |
  | Make it move | `animate-with-text-v3` | `animate-pixminimax` | `animate-pixminimax` | 2 (Fast / Best) |
  | other actions | same on every tier (Convert to pixel art differs by model) | | | 1 (hidden), Convert to pixel art 3 |
  | OpenAI (any request) | `quality: low` | `medium` | `high` | 3, under the model picker |
  | Gemini | no tiers | | | hidden |

### 4.2 OpenAI (`api.openai.com/v1`, `Authorization: Bearer`, optional `baseURL` for compatible services)

- **Models:** seed data plus a live filter. `models()` calls `GET /v1/models` (a free read, and its 401 is readable) and keeps the seed ids it lists, then any other undated `gpt-image-*` id, skipping any whose `shutdown_date` (every listed model has one, a date or null) has come. Unknown `gpt-image-*` ids get default capabilities: `output "image"`, `edit "source"`, `transparency "none"` (core keys out the background), `palette "hint"`, `maxCount 4` (the UI sends 1), sizes `1024x1024`, `1536x1024`, `1024x1536`. Seeds, confirmed live on 9 December 2026 (`GET /models`, free validation errors and paid calls): `gpt-image-2.6-sunburst`, `gpt-image-2.6-flare`, `gpt-image-2.5-sunburst`, `gpt-image-2.5-flare` (all four: `background: "transparent"` returns real alpha, and any `WIDTHxHEIGHT` with sides in multiples of 16, aspect 1:3 to 3:1, longest side ≤ 3840 and 655,360 to 8,294,400 pixels) and `gpt-image-2` (the same sizes, but "Transparent background is not supported for this model."; deprecated, shutdown 10 February 2027). `gpt-image-1`, `gpt-image-1.5` and `gpt-image-1-mini` are shut down and never offered, even if the model list still names them without a date. The default is the first seed id the key can access. Flexible sizes use OpenAI's fewest pixels (655,360, so 816×816 for a square), or the canvas's own count up to 1024² when it has more, sides rounded up to multiples of 16: output tokens follow the pixel count and core resamples to the canvas anyway (live on 9 December 2026, GPT Image 2.6 Flare at low: 719 output tokens at 816², about $0.022, against 824 at 1024², about $0.025, and the same sprite at 32–64 px). `complexity` (`low`, `medium`, `high`; default `high`) is not sent: a masked edit at `low` changed 5% of the art outside the mask, where the default changed none.
- **Create:** `POST /images/generations` with JSON `{ model, prompt, n, size, quality: "low"|"medium"|"high" (the tier: Fast, Better, Best; default "medium"; a host's own `options.quality` is still sent when no tier sets one), background: "transparent"|"opaque", output_format: "png" }`. Pick the size whose aspect is closest to the target.
- **Edit:** `POST /images/edits` (multipart). The source is upscaled by the largest integer factor that fits the chosen canvas (box-downscaled first if it is over 1024 px), then padded, transparent and centered, onto the chosen canvas. GPT Image models are `edit: "source"` and are never sent a mask: a box edit sends its window whole, as on Gemini, and core clips the result to the box. Live on 9 December 2026, "make the leaf blue" with a box over the leaf and OpenAI's documented mask (alpha 0 = change, opaque black = keep) came back with the box area blank and the leaf outside it blue, on GPT Image 2.5 Flare (three runs in the app and two raw calls, one with the source flattened onto an opaque backdrop), 2.6 Flare and 2; an inverted mask also blanked its alpha-0 area, and OpenAI says GPT Image masks are only prompt guidance. The same call without a mask turned the leaf blue and kept the rest. Only another service's model that a host marks `edit: "mask"` (through `models`) is sent one, with the same transform and `change: "transparent"`, as a PNG with alpha. The adapter crops the content box back out of the result and returns `fit: "resample"`.
- **Fill in between (GPT Image; Gemini the same through `generateContent`):** `FILL_BETWEEN` in `src/ai/ai-shared.ts`, the same id as PixelLab's. It makes 2–6 frames (default 3), one call per frame, each sent the current frame, the end (an attached picture, else the next frame) and the frame made before it, with "Frame k of N of a smooth animation from the first picture to the second; same character, palette, pixel style, size. Draw the subject only once, partway between where it is in the first and second pictures, not at both places." and the person's words. `perFrame`: the bar shows the price × N and the timeout covers every call; the cost is the tokens of all calls. Make it move with an end picture is not offered on OpenAI or Gemini: without a pose model, frames drawn one at a time from a single frame drift. A transparent model is sent no backdrop clause (`betweenPrompt`'s `plainBackground`), since it is sent `background: "transparent"`. OpenAI tested live on 9 December 2026 (2 frames on GPT Image 2.6 Flare, about $0.09): the frames have real alpha, but with the plain wording each drew the disc twice, at the start and the end; adding "draw the disc only once, partway between" gave one disc per frame, moving right. With the shared sentence above, a rerun (2.6 Flare, 2 frames) and Gemini 3.1 Flash-Lite Image (2 frames) each drew one disc per frame.
- **Attached pictures (GPT Image, up to 4 in every kind):** further `image[]` parts after the source on `/images/edits`, each upscaled whole like the source. A create with pictures goes to `/images/edits` with only the pictures and no mask; without pictures it stays on `/images/generations`. Each picture is billed as input tokens, which the model's note says; there is no USD estimate to change. Tested live on 9 December 2026 (a create with one captioned picture on GPT Image 2.6 Flare).
- **Prompt wrapping:** `"{prompt}\n\nPixel art, {w}×{h} pixels, hard edges, no anti-aliasing, flat colors[, only these colors: …][, plain single-color background]."` It is recorded as `sentPrompt`, so provenance shows exactly what was sent.
- **Cost:** `usage` tokens → `{ units: { amount: total_tokens, unit: "tokens" }, note: "Billed by OpenAI" }`. **No USD figures**, because prices churn and a stale price is worse than none.
- **Errors:** a 401 on a POST carries no CORS headers, so it arrives as `TypeError`. The runtime then calls `verify()` once (free) to turn `network` into `auth` when the key is bad (§10). Other mappings: `moderation_blocked` → refused; 403 organization verification → forbidden; 429 with `insufficient_quota` → quota; other 429s → rate-limit; a 400 whose `param` is `model` (the Images API's answer to a model it doesn't know) → unsupported, never "a Pixiful bug".

### 4.3 Gemini (`generativelanguage.googleapis.com/v1beta`, header `x-goog-api-key`, never `?key=`)

- **Models:** seeds `gemini-nano-banana-3` (Google's pick for new work), `gemini-nano-banana-2.1`, `gemini-3.1-flash-image` (deprecated in its favor), `gemini-3.1-flash-lite-image`, `gemini-3-pro-image` and `gemini-2.5-flash-image` (shutdown 15 March 2027), all listed by a live key's `GET /v1beta/models` on 9 December 2026 with these display names, filtered by that free call (CORS verified 6 December 2026: the preflight from `https://pixiful.app` allows `x-goog-api-key`, and an invalid key returns a readable 400). If the list loads but holds no seed, the listed `*image*` models that support `generateContent` are offered instead. Google now recommends its Interactions API, but `generateContent` remains supported, so v1 keeps it. All: `output "image"`, `edit "source"` (no mask), `palette "hint"`, `maxCount 1`; `transparency "native"` on Nano Banana 3, else `"none"`. Nano Banana 3, 2.1, 2 and 2 Lite take the ratios up to 8:1 (4:1 and 1:8 checked live; 2 Lite's 4:1 came back 2064×512 on 9 December 2026), Pro and Nano Banana up to 21:9.
- **Request:** `POST /models/{id}:generateContent` with `{ contents: [{ parts: [{ text }, { inlineData: { mimeType: "image/png", data } }?] }], generationConfig: { responseModalities: ["IMAGE"], imageConfig: { aspectRatio, background?: "transparent" } } }`. The aspect ratio is the supported value closest to the target. The source is upscaled as for OpenAI, with no padding. The prompt is wrapped as for OpenAI and asks for a plain background when `background === "transparent"`, except on Nano Banana 3, which is sent `imageConfig.background: "transparent"` instead and answers with an alpha PNG (about 70–84% fully transparent pixels live on a create, 66% on a selection edit that kept the art; without it, it answers JPEG). With `background: "opaque"` no model gets the field or the clause, and core keys nothing out. The newer `AQ.` keys work in the same header; nothing checks a key's shape.
- **Attached pictures (up to 3 in every kind; 2 on a Nano Banana edit):** further `inlineData` parts after the source, or alone after the text for a create, each fitted like the source. Vertex AI's model pages cap images per prompt at 14, but at 3 for `gemini-2.5-flash-image` (the Gemini API guide: "works best with up to 3"), so its edits take 2 beside the art. Tested live on 9 December 2026 (a selection edit with one captioned picture on Nano Banana 2 Lite).
- **Restricted keys:** a key that may not call `GET /models` (403) still gets the seed models, and `verify()` accepts it; `API_KEY_INVALID` (a bad classic key, 400) and a bad `AQ.` key's 401 `ACCESS_TOKEN_TYPE_UNSUPPORTED` stay `auth`.
- **Billing errors:** used-up prepaid credit is a 402 `RESOURCE_EXHAUSTED` (seen live) → quota. A 429 whose quota is 0 (a free-tier key on an image model, which has no free tier) → quota without a wait; other 429s → rate-limit with `RetryInfo.retryDelay`.
- **Live tests:** `test/live/gemini.live.test.ts` (about $0.29: the model list, both bad-key shapes, an unknown model, stops, a create, a layer edit, a selection edit with a picture, a native-alpha create and selection edit, Fill in between and Enhance prompt) and `test/live/gemini-all.live.test.ts` (about $0.34: every other seed once, and Nano Banana 2 Lite at 4:1). Run in Node on 9 December 2026, so CORS of the paid calls is still unverified.
- **Response:** take the first `candidates[0].content.parts[].inlineData`. A `promptFeedback.blockReason` or `finishReason` in `SAFETY`, `IMAGE_SAFETY` or `PROHIBITED_CONTENT` → refused. No image part → bad-response, with the text part kept as `detail`. `usageMetadata.totalTokenCount` → token units.
- **Notice lines:** "Gemini is for ages 18 and over. In the EEA, Switzerland and the UK, use a paid key." and "Gemini images carry Google's invisible SynthID watermark. Image models need billing on your key's Google Cloud project; Google doesn't use paid requests to improve its products."

### 4.4 AI SDK bridge (`pixiful/ai/ai-sdk`)

```ts
export interface AiSdkImageModelLike {                    // structural mirror; never imports "ai"
  readonly specificationVersion: "v2" | "v3" | "v4";
  readonly provider: string; readonly modelId: string;
  readonly maxImagesPerCall?: number | unknown;
  doGenerate(o: {
    prompt: string; n: number; size: `${number}x${number}` | undefined; aspectRatio: `${number}:${number}` | undefined;
    seed: number | undefined; files?: { type: "file"; mediaType: string; data: Uint8Array }[]; mask?: { type: "file"; mediaType: string; data: Uint8Array };
    providerOptions: Record<string, Record<string, unknown>>; abortSignal?: AbortSignal; headers?: Record<string, string | undefined>;
  }): PromiseLike<{ images: string[] | Uint8Array[]; warnings: unknown[]; usage?: { totalTokens?: number } }>;
}
export function fromAiSdkImageModel(model: AiSdkImageModelLike, info: {
  id: string; label: string; origin?: string; model?: Partial<AiModelInfo>;
  mask?: "transparent" | "white";              // opt in only when the host knows the model's convention
  providerOptions?: Record<string, Record<string, unknown>>;
}): AiProviderDefinition;                        // auth "host": the key lives in the host's SDK instance
// BYOK (round 4): fromAiSdkImageModel((key) => model, { ...info, origin, key?, links? }) is auth "key".
// An unknown spec version no longer throws here; connect throws "unsupported".
```

**Decision: ship it in v1, on its own subpath, built last.**

- **Why it is worth it:** it answers the owner's AI SDK question at zero cost to everyone who doesn't use it. It turns "any AI SDK image provider" (fal, xAI, Together and community providers) into a one-line host integration. And it is about 60 lines.
- **Churn:** a new spec version arrives about every 6 months. The mirror accepts `v2` to `v4` and **throws at creation** for any other version ("This AI SDK image model uses spec vN. Update Pixiful."), so a mismatch is loud, never silent. A type-level test compiles real `ImageModelV2`, `V3` and `V4` values against the mirror (§12.1).
- **Behavior:**
  - `edit` is `"none"` for v2 models (no `files`), otherwise `"source"`. It becomes `"mask"` only if `info.mask` is set. Overrule: the research's sketch sent the mask whenever possible, but the mask convention per SDK provider is unverified, and core clips anyway.
  - `size` is sent only when the host passes `info.size(target)`. Otherwise the nearest common `aspectRatio` (shared with the Gemini adapter) is sent; the raw document size never is (ruling 14).
  - Results come back without `fit` (core infers it). There is no progress.
  - A thrown `statusCode` maps to 400/422 `invalid`, 401 `auth`, 402 `quota`, 403 `forbidden`, 404 `unsupported`, 413 `too-large`, 429 `rate-limit` or other 5xx `unavailable`; anything else is rethrown for the runtime to classify.
  - The AI SDK's own `maxRetries` does not apply, because `doGenerate` is called directly.

### 4.5 Enhance prompt (8 December 2026)

A sparkles button at the end of the Generate words (also in the folded ▾ sheet) rewrites them with more detail. It is never automatic and never sends a picture run: the rewrite replaces the words in sight, as one step Ctrl+Z in the field takes back, and a notice offers Undo. Generate then sends whatever the field holds.

- **Port:** the optional `AiProvider.enhance(request, ctx)`. A provider without it (a host's, the AI SDK bridge, an OpenAI-compatible `baseURL`) shows no button. `AiModelInfo.enhance` (optionally limited to `scopes`) and `AiActionInfo.enhance` say which requests it serves; the button is aria-disabled, its tip saying why, for others, with no words, with the same words it just wrote, and while a run works. The request is exactly what Generate would send (`AiRuntime.enhance` shares `start`'s guard and capture), so the provider sees the art, box, frames and pictures.
- **Core (`AiRuntime.enhance`):** one at a time, never during a run, 60 s timeout, Esc or the button stops it (a double-click or a press within 600 ms of the start never stops it, as with Stop). Its result races the abort, as a run's does, so Stop, Esc and the timeout settle even when a provider ignores the signal or `connect` never answers. It reports to `onActivity` (`start`, `result` with `images: 0`, `error`, `cancel`, each with `enhance: true`), and its first use with a provider shows the same notice as a run ("Enhancing the words with {Provider}.", or the host's `options.notice`). A bad answer says "{Provider} didn't send back usable words. Try again.", unless the provider gave its own sentence (Gemini or OpenAI running out of room). The limit `ctx.maxLength` is the request's prompt limit (and the field's 1,000) less the caption lines a run adds. Core cleans the answer to one line (`cleanEnhanced`: no control characters, Markdown, "Prompt:" lead or wrapping quotes) and trims a longer one with `fitWords`: after the last sentence that fits, else before the last clause break, else at the last space, never inside a word (a break counts only if it keeps half the limit; CJK 。！？ end sentences and ，、；： break clauses; text with no space is cut at the last whole character, never inside a surrogate pair or grapheme). The limit never exceeds the field's 1,000 characters. Trimmed, the field shows the whole rewrite then the trimmed one (so Ctrl+Z steps through both), flashes the warning color once (no motion under reduced motion) and says "Shortened to fit N characters", whose Undo restores the whole rewrite. A rewrite that arrives after the words, the provider, model or action, the drawing, frame, layer, box, kind of request or attached pictures (or captions) changed is dropped and said so; switching to another tool stops it. Where the field or the button has focus, the rewrite goes in as one Ctrl+Z step; elsewhere it is set without taking focus (no phone keyboard opens), and the notice's Undo brings the words back. "Already enhanced" clears when the provider or model changes. Failures use the usual taxonomy (§10) without Try again.
- **Tip:** "Sends your words to {Provider}", or "…your words and the art…" when the request carries art (an edit, an action's input, attached pictures), with the `costHint`.
- **PixelLab (`enhanceBody` in `pixellab-util.ts`; probes on 7–8 December 2026, $0.0003–0.001 each from `usage.usd`):**

  | Request | Endpoint | Sent |
  |---|---|---|
  | create (every tier) | `POST /v2/enhance-pixen-prompt` | `description`, `image_size` (the size fitted to the enhancer's range), `no_background` for transparent, and only the style options the person set (`outline`, `detail`, `view`, `direction`; unset facing is left out, because the enhancer invents one) |
  | layer or box edit, Edit all frames | `POST /v2/image-to-text` | `image` (the art, the box's window, or the current frame), `prompt`: an instruction to rewrite the words as one edit describing only the change, ≤ min(limit, 450) characters |
  | Fill in between | `POST /v2/image-to-text` | the two frames side by side (`sideBySideFrames`), an instruction to describe the motion from left to right |
  | Make it move | `POST /v2/enhance-animation-v3-prompt` | `first_frame`, `last_frame` (an attached end picture), `action` ≤ 500, `engine` (`v3` on Fast, `pixminimax` on Better and Best), `frame_count` |

  The Pixen enhancer ends a transparent create with "on a solid color background"; that clause is removed (`enhancedText`). Shown no art, it turned "add a red hat" into a whole new character, which is why edits use `image-to-text`. Cost hint "under 0.1¢" (Make it move "about 0.1¢"); the notice shows `usage.usd`.
- **OpenAI:** `POST /v1/responses` with `gpt-6-luna` (fallback `gpt-5.6-luna` on 404), `reasoning: { effort: "none" }`, `store: false`, a system `instructions` text (`enhanceInstruction` in `ai-shared.ts`: keep the intent, add concrete detail, only the change for an edit, motion for frames, be brief, plain text within the limit), the words, and the art as `input_image` with `detail: "low"`. A `refusal` content item → refused, "OpenAI wouldn't rewrite these words." A 404 or `model_not_found` (also on a 403: a project that may not use the model) tries the next model; `status: "incomplete"` keeps only the whole sentences or clauses it got to (`wholeWords`), else "OpenAI ran out of room before it finished the words." Tokens as the cost.
- **Gemini:** `generateContent` on `gemini-3.1-flash-lite` (fallback `gemini-3.5-flash-lite`), the same instruction as `systemInstruction`, `responseMimeType: "text/plain"`, `mediaResolution: "MEDIA_RESOLUTION_LOW"` when art is sent (the `GenerationConfig` field in ai.google.dev/api/generate-content), and no thinking setting (Flash-Lite thinks minimally by default). A block or safety finish → refused, "Gemini wouldn't rewrite these words."; `MAX_TOKENS` keeps only the whole sentences or clauses it got to, else says it ran out of room.
- **Price (300 tokens in, 100 out):** GPT-6 Luna ≈ $0.00008, GPT-5.6 Luna ≈ $0.00018, Gemini 3.1 Flash-Lite ≈ $0.0002, 3.5 Flash-Lite ≈ $0.0003: "under 0.1¢". OpenAI's live behavior was checked on 9 December 2026 (`gpt-6-luna` with effort `none`, about $0.0001 for a create and an edit, `test/live/openai.live.test.ts`); Gemini's on the same day (`gemini-3.1-flash-lite`, 198 tokens for a create and 446 for an edit with art, no thinking tokens, `test/live/gemini.live.test.ts`). CORS for these calls is untested.

## 5. Normalization (core, `ai-normalize.ts`)

Core always runs the same pipeline, whichever provider produced the result. It works on `PixelBuffer` and is pure, so it can be unit-tested in Node.

| # | Step | Rule |
|---|---|---|
| 0 | Decode | `decodeImage(blob)` (refuses > 4096 or > 256 MB). A raster is used as is. |
| 1 | Key out the background | Only if `background === "transparent"` and (`transparency === "none"`, or the result has no pixel with alpha < 255). Done **at full resolution, before resampling**. Take the most common border color (RGB quantized to 5 bits). If ≥ 60% of border pixels lie within RGB distance 24 of it, flood-fill from every matching border pixel with tolerance 24 and set alpha 0. Otherwise leave it and warn "No plain background to remove", or, when the provider warned `background`, finish its sentence with ", so it was kept." (ruling 21). |
| 2 | Fit | `exact` at the target size → skip. Otherwise crop to the target aspect, centered, then **downscale by dominant color**: for each target pixel, the most frequent quantized color in its source block. Alpha is decided by block majority, and ties go to the color nearest the block mean. **Upscale by nearest neighbor** when the result is smaller. This keeps flat pixel-art blocks crisp where an average would blur them. |
| 3 | Alpha | Threshold at 128 → 0 or 255. |
| 4 | Palette | `"document"` (default when `output === "image"` or `palette.strict`): snap each opaque pixel to `editor.paintPalette ?? doc.palette` with `nearestColor` (the weighted RGB from `gif.ts`). `"limit N"`: `medianCut` and then snap. `"keep"`: skip. The strip has a one-tap toggle. The palette itself never changes as a side effect. |
| 5 | Clip | If `mask` is set, pixels outside the mask become alpha 0 for `new-layer` and are left untouched for `replace`. **This runs for every provider, including those that mask natively.** OpenAI's GPT Image is sent no mask (§4.2), and the cost is one pass. |

- Candidates are stored **as PNG blobs** (at most 6 per scope) and decoded on preview, so a 2048² candidate does not hold 16 MB of raw pixels.
- Normalization runs on the main thread. At 1024² input it takes a few milliseconds. A worker is rejected (§14).

## 6. Scope, capture, commit

### 6.1 What core sends (WHAT)

| State at Generate | Scope | `size` (window) | `source` | `mask` | `background` | Default commit |
|---|---|---|---|---|---|---|
| Selection exists | `selection` | Selection bounds plus a margin of `clamp(round(0.5·max(bw,bh)), 4, 64)`, clamped to the document. Pixel models are also clamped to `limits`, shrinking the margin first. | The **visible composite** of the frame in the window (the model needs context) | The selection, cropped to the window | `transparent` if the source has any alpha < 255, else `opaque` | `new-layer` holding only the masked pixels |
| No selection, active layer has pixels | `layer` | The whole document | The active layer's cel (`readRect` with `committed: true`) | none | as above | **`replace`**, one undo step, previewed first. Overrule: the UX default of a new layer would show the old layer through the new layer's transparent areas. |
| No selection, empty layer, or the user picks "New layer" | `create` | The whole document (or the selection bounds, if chosen from the scope menu) | none | none | `transparent` | `new-layer`, except on a blank drawing (one visible, unlocked layer, empty in every frame): `replace` into that layer, so a first create doesn't leave an empty Layer 1 below it (round 5) |

- **Before capture:** `editor.cancelStroke()`, then `editor.commitFloating()`. A pending Move becomes its own earlier undo step and never leaks into the request.
- **Guard (free, before the paid call):**
  - prompt empty (unless an action does not need one) → disabled with a reason;
  - prompt longer than `maxPromptLength`;
  - pixel model and the window exceeds `limits` → `too-large`, which names the limit;
  - `allow` filters;
  - one run already active → `busy`.
- **Captured:** the `doc` object, `doc.sessionId`, `layerId`, `frameId`, `{ width, height }` of the document, the window, a mask copy and a source copy. These copies are the only pixels that leave the editor, and they are released when the run settles.

### 6.2 Commit (one undo step, policy-checked)

- **`new-layer`** (`commitNewLayer`):
  1. Call `cancelStroke()` and `commitFloating()` again, then check `doc.can("layers")`.
  2. In `doc.batch(label, …)`, call `addLayer(uniqueName, index above the captured layer, or the top if it is gone)`, then `writeCels([{ layerId, frameId, x, y, width, height, data }], { label, origin: "user" })`. A result made from the visible picture goes above the topmost visible layer with pixels in the window instead (ruling 22).
  3. If every pixel is transparent, write nothing → `empty`.
  4. Set `activeLayerId` and emit `state`.
- **`replace`** (`commitReplace`):
  1. Check `editor.canPaint()`, then `doc.beginEdit(layerId, frameId, label)`.
  2. Write the result through the mask (or over the whole window for `layer` scope) **onto the current cel**, not the captured copy. This keeps edits the user made during the run outside the mask.
  3. Call `touch(window)`, then `commit()`. If `commitRefused`, the result is `policy`. If no pixel changed, nothing is recorded and the result is `empty` with "No changes to keep."
- **`frames`** (`commitFrames`): Edit all frames writes into the captured frames. An action with `insert: "between"` (Fill in between) inserts its frames right after the captured frame, before the next one, and overwrites nothing, so it skips the changed-pixels check. Otherwise new frames are appended after the last frame. Each new frame is a copy of the captured frame (blank when the source was the visible picture), with the result in the captured layer.
- **Nothing to keep (round 5):** a `replace` or Edit all frames that would change no pixel records no undo step and emits no `commit`; it returns `empty` with "No changes to keep." Edit all frames writes and reports only the frames that change. The surface says it as a plain notice and closes the results, since they match the drawing.
- **Names:** the label and the layer name are both "Generated: «first 4 words, ≤ 24 chars»", cut between words with "…", made unique the way `uniqueLayerName` does. An action run without words is named "Generated: «action label»" and its undo step is the action's label; the undo label for words also marks words left out with "…".
- **Host policy:** under `fixed-structure` (`layers: false`), `new-layer` is unavailable. The surface offers `replace` only, or explains: "This app doesn't allow new layers here." Write boundaries, `writable` and `preflight` apply through `writeCels` and `CelEdit`. A refusal keeps the candidates and shows the refusal's own reason.
- **Budgets:** `MemoryBudgetError` or an oversize history group → `memory`. The batch reverts and the candidates are kept.

### 6.3 Stale results

Checked when the results arrive and again at Done:

| Change since capture | Behavior |
|---|---|
| `editor.doc !== captured.doc`: New, Open, project load or a host `load()` | Discard the run. Toast: "A different drawing is open, so the AI result was dropped." (the one wording for it, round 5) Code `stale`. |
| Document width or height changed (resize, crop) | Discard (`stale`): "The canvas size changed since the AI started." |
| Target frame deleted | Discard (`stale`). |
| Target layer deleted | `new-layer`: insert at the top. `replace`: unavailable, so offer New layer. |
| Pixels changed under the window | Allowed. A new layer never overwrites anything, and `replace` writes onto current pixels only inside the mask. If a pixel `replace` or Edit all frames would write changed, the result goes on a new layer with a warning, or is refused as `stale` when new layers aren't allowed (ruling 24). |
| Workspace destroyed (element removed or re-inserted, `editImage` closed) | `Workspace.destroy()` calls `aiSurface?.destroy()`: abort all runs (PixelLab sends `DELETE`), drop connected providers and keys, and remove overlays. |

## 7. Progress, cancellation, timeouts, cost

- **One run per editor.** The surface shows the stage, elapsed seconds against the model's usual time, the queue position or ETA when known (on the canvas tag since round 6), and **Stop**.
- **The signal is composed manually** (`AbortController` plus listeners) from Stop, the timeout (`model.timeoutMs`) and destroy. Do not depend on `AbortSignal.any`.
- **Messages after aborting:**
  - user Stop → "Stopped. {Provider} may still bill for this request." For a PixelLab job that was still queued: "Stopped before it started; PixelLab doesn't bill queued jobs."
  - timeout → `timeout`, with the same billing caveat.
- **Cost display:**
  - **Before the click:** the host's `costLabel`, or the model's `costHint`, or "Billed by {Provider}".
  - **After the result:** `AiCost` formatted as "$0.006", "1 generation" or "4,160 tokens · billed by OpenAI".
  - There is no per-run confirmation dialog (principle 5), and the first-run notice (§9.2) is a toast, not a question.
- **No automatic retries.** A rate-limit message shows `retryAfterMs` when known. "Try another" is an explicit, paid click.

## 8. Host API and the standalone app

### 8.1 Hosts

`auth: "host"` means the host app supplies access, so the editor shows no key dialog. It does not need a server: a host that already holds the user's key in the browser passes it in, and every request still goes from the browser to the provider.

```ts
import { createPixelEditor } from "pixiful";
import { AiError, pixelLab, type AiProviderDefinition } from "pixiful/ai";
import { app } from "./lib/app.svelte";                      // PixelDoll: app.key is the key in use now, saved or for this tab only

// PixelDoll, client-side only: Pixiful's own PixelLab adapter, with the key PixelDoll holds now.
const lab = pixelLab();
const pixelDollLab: AiProviderDefinition = {
  id: lab.id, label: lab.label, origin: lab.origin, ...(lab.links && { links: lab.links }),
  auth: "host",                                                 // no key dialog, no Remove all keys in the editor
  connect: async () => {                                        // called for every run: a sign-out or another account is followed
    if (!app.key) throw new AiError("auth", "Connect PixelLab to generate.");
    return lab.connect(app.key);                                // lazy: the adapter loads on first use
  },
  signIn: () => openConnectSheet(),                             // PixelDoll's own Connect; settles when it closes
};
await createPixelEditor(el, { ai: {
  providers: [pixelDollLab],                                    // Generate shows from the start; signed out, it calls signIn
  onActivity: (e) => activity.record(e),                        // start, result and error (with cost), cancel, commit
}});
```

Build these options once, outside any reactive tracking: `connect` reads the key at each run, so a key change needs no new options, and a framework that re-creates the editor whenever `app.key` changes would close the editor on every sign-in and sign-out (seen in PixelDoll before its options were read untracked).

A host with its own PixelLab client can instead return `{ models, run }` from `connect` and call that client in `run`, keeping its own queue, activity log and cost records; a host that bills its users can call its own server there. Either way Pixiful only shows the prompt and the results.

- **No AI by default in embeds.** Without `ai`, the editor shows no row, no action and no shortcut, and makes zero bytes of AI requests. This overrules the UX proposal of a `capabilities.ai` policy flag: presence of `ai` is the switch, and `providers()` returning `[]` turns it off per session.
- **BYOK in an embed** is enabled only when the host lists an `auth: "key"` definition (for example `pixelLab()` from `pixiful/ai`). To disable user keys, don't list any. Host and user keys can coexist in one list by design, because they are separate definitions with separate labels. Overrule: the UX research said "never mix". Mixing is harmless when each row says who bills.
- **Restricting models:** `allow.model(providerId, model)`. **Restricting what AI may change:** `allow.scopes` and `allow.commit`. The host's `EditPolicy` still applies on top.
- **Chrome:**
  - `"full"`: Edit menu row, selection action and shortcut. *(Now the Generate rail tool, Main menu › AI and P; ruling 61.)*
  - `"minimal"`: selection action and shortcut only.
  - `"none"`: no AI surface. Such hosts call providers themselves and write through `controller.execute({ type: "transaction" … })`.
- **No new element or controller method in v1.** The thunk covers runtime changes, and the loader stays under 3 KiB. Add `controller.setAi()` only if a host needs push updates (§8.3 rejected it again for access changes).

### 8.2 Standalone app (`app/main.ts`)

```ts
el.options = { /* … */,
  ai: async () => {
    const [{ pixelLab, openAi, gemini }, { appAiStorage }] = await Promise.all([import("../src/ai/index.js"), import("./ai-storage.js")]);
    return { providers: [pixelLab(), openAi(), gemini()], storage: appAiStorage };
  },
};
```

`app/ai-storage.ts`:

- `persistence: ["session", "device"]`, where `"session"` is the default (Ruling 4).
- `"session"` → `sessionStorage["pixiful:ai-key:<id>"]`. This survives the PWA's update reload in the same tab and dies with the tab.
- `"device"` → `localStorage`, and removes the session copy. It is the opt-in "Remember on this device" option, unchecked by default.
- `getKey` checks the session copy first, then the device copy. `removeKey` clears both.
- Preferences (`model`, `notice:<id>`, `palette`) go to `localStorage["pixiful:ai:<name>"]`. They are not secret.
- Recent prompts (`prompts`) are the person's own words, kept no more durably than the keys (ruling 38): in `localStorage` only while a key is remembered on this device, else in `sessionStorage`; they move when a key is remembered or removed.
- Use AI is not one of them: the editor keeps it itself in `localStorage["pixiful-ai-off"]` (ruling 61), in the app and in every embed.
- No IndexedDB. The autosave and recovery databases never see AI data.

The key dialog ("AI providers", the only other modal):

- one row per definition, with a status: *Not set*, *Checking…*, *Ready · $24.21 credits* or *Rejected* (*New key rejected* when a key is already saved: the field then says "That new API key didn't work with PixelLab. The saved key is kept.", round 5);
- the flow is paste → **Check** (`verify`) → Save;
- **Remove**, plus "Get a key" (`key.getUrl`), Terms and Privacy links;
- the input is `type="password"`, `autocomplete="off"` and `spellcheck="false"`, and sits in no `<form action>`. It is cleared after saving. A saved key is displayed only as "••••" plus its last 4 characters.

### 8.3 Host-supplied access: decision record

7 December 2026. Question: can any embedding app supply and manage AI access (a key or token and its lifecycle) with what the port already has? PixelDoll, the first real host, keeps the user's PixelLab key in the browser (`app.key`: saved in `localStorage['pixellabApiKey']`, or for this tab only), signs out and in from any tab (`BroadcastChannel 'pixellab-auth'`), and has its own Connect sheet. Each candidate was kept only with a real host need that the port could not meet.

Prior art: Supabase's `accessToken: async () => token` and the OpenAI SDK's function-valued `apiKey` re-read a token per request; Stripe Connect's `fetchClientSecret` is called again when a session expires and `logout()` drops it; Google Maps reports a bad key to a host-defined `gm_authFailure()` but has no recovery affordance; Mapbox and Stripe.js take a fixed key; tldraw and Excalidraw leave auth wholly to the host. The common shape is pull, not push: the SDK asks the host when it needs credentials, and reports failure to the host.

| Candidate | Decision | Purpose, or why not |
|---|---|---|
| Key changes mid-session (sign-out, sign-in, another account, another tab) | **Accepted, as runtime behavior: no new API.** Host and keyless providers are connected again for every run and model list (ruling 59). | The runtime cached the first connection per id for the editor's life, so after a sign-in with another account Pixiful kept sending the first key: the wrong account billed, or a 401. This was a bug, not a missing feature. Pull, like Stripe's `fetchClientSecret`; `connect` stays the one place a host reads credentials. |
| An explicit refresh call (`controller.ai.refresh()`, `setAi()`) | Rejected | The providers thunk and `connect` are already read when needed; a push call costs eager controller bytes and hosts would have to remember to call it. |
| Auth failure reported to the host | **Covered by `onActivity`**: `{ type: "error", code: "auth" }` with its `runId`. | No new event. A host marks its key rejected from it. |
| A way back from an auth failure into the host's own sign-in | **Accepted: `signIn?()` on `auth: "host"` definitions** (ruling 60). | Without it a host provider's auth failure was a dead end ("needs you to sign in again", no button), the host-provider equivalent of a missing Fix key. Google Maps' `gm_authFailure` only reports; a host would then have to open a modal unasked. A promise that settles when the host's sign-in closes lets the editor read the providers again. |
| Hiding Pixiful's key setup when the host owns access | Rejected: already true | The setup dialog lists only `auth: "key"` providers; with only host or keyless providers, the Generate tool shows and its Generate calls `signIn` when signed out, and there is no Remove all keys (8 December 2026, ruling 61). |
| Short-lived or refreshing tokens: a `getToken()` per request | Rejected | `connect` is async and now runs per run, so a host awaits a fresh token there. A per-request getter would let a job's polls switch accounts mid-run, and none of the built-in providers' keys expire within a run (10 minutes at most). A provider a host writes can fetch a token per request in its own `run`. |
| Host-side spend or credit tracking | Rejected: covered | `onActivity` `result` and `error` carry `cost`, paired with `start` by `runId`. |
| Host approval or budget gate before a paid run (`beforeRun`) | Rejected | Wrapping the provider's `run` in the host's definition does it (throw `AiError("quota", "<the host's words>")` before calling the adapter); see `test/types/host-access.ts`. The editor already shows the price before Generate. |
| Sign-out clears in-flight work | Rejected | A sent run is already paid for; cancelling may not refund it, and its result belongs to the person who asked. It finishes on the access that started it, then the next run uses the new state. A host that must stop everything removes the editor (destroy aborts every run). |
| A host-supplied label for the Sign in button | Rejected | The card's sentence names what to do (the host's own `auth` message); the editor's English chrome stays one wording. |

Verified in the e2e test *a host's own access* (`test/e2e/ai.spec.ts`) and live with PixelDoll embedding a local build (team report, 7 December 2026).

## 9. Keys, network and legal notice

### 9.1 Key handling rules

| Rule | How it is enforced |
|---|---|
| The editor stores no keys | Keys live only in `AiRuntime`'s connected-provider closures, are never reachable from element or controller state, and are dropped on destroy. Persistence happens only through the host or app `AiStorage`. The editor's only own write is the non-secret Use AI flag `localStorage["pixiful-ai-off"]` (ruling 61): no key, prompt or choice, and only when `ai` is set. |
| Never in URLs | Gemini uses `x-goog-api-key`. Keys are never accepted from query strings or `postMessage`. A unit test asserts that every request URL in the adapter fixtures is key-free. |
| Never in project files, exports, autosave or recovery | The document model has no AI fields in v1. E2E: save the project, export, read IndexedDB, and assert the key's marker string is absent. |
| Never echoed | `redact(text, key)` runs on every message, `detail` and warning. It removes the literal key and the patterns `Bearer\s+\S+`, `Key\s+[\w:.-]{16,}` (fal's header form), `sk-` and `xai-` keys, `r8_` and `hf_` keys, `AIza[\w-]{30,}` and `x-goog-api-key\S*`. Errors never hold a `Request` or `Headers` object. There is no `console` logging in `src/ai/`, and a lint test greps for it. |
| XSS | Any script running in the page can read the key, whatever the storage, because it can wrap `fetch`. Mitigations: everything renders through `textContent` (`h()`'s `html:` only takes vendored icons), keys are never in attributes, `localStorage` needs an explicit opt-in, and the standalone origin `pixiful.app` must stay single-purpose (no user content, no third-party scripts, no other apps on the origin). |
| Service worker | `app/pwa-worker.js` already ignores non-GET requests and cross-origin GETs fall through (`:163-181`). Add an explicit first line, `if (url.origin !== self.location.origin) return;`, so job polls and `/v1/models` can never be cached, even if the scope logic changes. E2E asserts that `caches` holds no provider URL. |
| Host CSP | Document in `docs/project/known-issues.md` and the embedding guide: `connect-src https://api.pixellab.ai https://api.openai.com https://generativelanguage.googleapis.com` (only those used), plus the host's own endpoint for `auth: "host"`. The lazy AI CSS uses constructable stylesheets, so it needs no `unsafe-inline`. |
| Standalone CSP | `app/index.html` limits scripts to this origin and the hashed inline install script. Connections can reach this origin, the three built-in AI providers, and the two Discord image hosts used for drops. `test/unit/ai-app-csp.test.ts` checks the script hash and the exact connection allowlist. |

### 9.2 First-run notice

Information, not a warning, and never a question: nothing asks before a paid call. The key setup dialog says, for the selected provider, in about 25 calm words:

> Your prompt, any pictures you attach and the part of your drawing the request needs, which can include nearby pixels and other frames, go straight from this browser to **{origin}**. {label} bills your own account under its terms. Pixiful isn't affiliated with {label}.
> {definition.notice lines}

"its terms" links to `links.terms` when the definition has one. The host's `notice` string replaces the paragraph. Saving a checked key records `setPreference("notice:<id>", "1")`.

When a run starts with a provider whose notice isn't recorded yet (a key saved by an older version, a host or keyless provider, a store that can't be read), the run starts at once and a toast in the editor's message lane says it once, announced, then records the preference:

- `auth: "key"`: "Generating with {label}. Your prompt, any pictures you attach and the part of your drawing the request needs go straight to {label}." with a **Terms** link to `links.terms` (new tab, `rel="noopener noreferrer"`) when the definition has one.
- `auth: "host"` and `"none"`: "Generating with {label}.", followed by the host's `notice` string when it set one.

`notice: false` shows neither: the host shows its own notice and terms.

Provider lines:

- **PixelLab:** "Results may also appear in your PixelLab gallery."
- **OpenAI:** "If you're under 18, OpenAI requires a parent or guardian's permission." (Services Agreement 3.3(c), checked 16 December 2026) and "OpenAI may keep requests for a short time for abuse checks."
- **Gemini:** "Gemini is for ages 18 and over. In the EEA, Switzerland and the UK, use a paid key." (checked 16 December 2026; Enhance prompt's text models have a free tier, so a key without billing is possible) and "Gemini images carry Google's invisible SynthID watermark. Image models need billing on your key's Google Cloud project; Google doesn't use paid requests to improve its products." Checked 7 December 2026 against the Gemini API Additional Terms (effective 23 March 2026) and pricing: no Gemini image model has a free tier, so every image request is a Paid Service, which Google does not use to improve its products and which may serve users in the EEA, Switzerland and the UK (unpaid services may not). The terms require users to be 18 or older; the setup dialog links them. Every generated image carries SynthID.

The "AI providers" dialog shows, under the list: "Pixiful is not affiliated with these providers. Each provider's terms and privacy policy apply." Each row carries its links. Provider names appear as plain text: no logos and no implied endorsement.

### 9.3 Provider permissions and terms

- **PixelLab terms §2.2** ask developers building "your own service" to contact PixelLab. The owner has PixelLab's permission for the built-in client-only, bring-your-own-key adapter (no relay, resale, key custody or Pixiful account) and for naming "PixelLab" in the picker. Hosts that call PixelLab with their own agreement are unaffected.
- **OpenAI:** the key-safety guidance warns developers against shipping *their own* key in client code. Here the user's own key is entered by the user, which is the accepted BYOK pattern. The notice makes billing and data flow explicit.
- **Google:** Gemini API Additional Terms: 18 or older; unpaid use may be used to improve Google products and reviewed by people, and may not serve users in the EEA, Switzerland or the UK; paid use is not. Image models have no free tier, so Pixiful's image requests are always paid (checked 7 December 2026).
- **Output rights** come from each vendor, not Pixiful. PixelLab forbids using outputs to train other models. README, "AI providers" section: "Generated images can resemble existing work; you are responsible for how you use them."
- **Design-principle amendments** (with the code, not before):
  - Principle 7: "…no globals, **no network of its own: the editor only fetches image URLs the host passes in and, when the user asks, calls an AI provider the user or host configured**, host-owned data."
  - Principle 5: "No confirmation dialogs except before discarding unsaved work **or before the first request to each AI provider**."
  - `known-issues.md:52`: "The editor makes no network requests of its own; AI requests go only to a provider the user or host configured."

## 10. Error taxonomy

The runtime classifies anything a provider throws:

1. A duck-typed `AiFailure` is used as is.
2. `AbortError` becomes `cancelled`, or `timeout` when the timeout fired.
3. `TypeError` becomes `network`. If the provider has `verify`, it is called once, and an `auth` result replaces `network`.
4. Anything else becomes `unavailable`, with its redacted `String(e)` as `detail`.

| Code | Typical source | Message shown (`{P}` = provider label) |
|---|---|---|
| `auth` | 401, failed `verify` | "{P} didn't accept the key. Check it in AI providers." |
| `forbidden` | 403, organization not verified, model not enabled | "Your {P} account can't use this model yet. {detail}" |
| `quota` | PixelLab 402, OpenAI `insufficient_quota` | "Your {P} account is out of credit. Add credit in your {P} account, then try again." |
| `rate-limit` | 429, 529 | "{P} is busy or you've hit its rate limit. Try again in {n} seconds." (omit the time if unknown) |
| `refused` | Content policy or safety block | "{P} declined this prompt or image. Try different words." |
| `too-large` | Guard or adapter | "{P} can change at most {W}×{H} pixels at once. Select a smaller area." |
| `unsupported` | Missing model capability | "{model} can't do this. Choose another model." |
| `invalid` | 400, 422 | "{P} rejected the request. This is likely a Pixiful bug. Details: {detail}" |
| `network` | `TypeError`, CORS, offline | "Couldn't reach {P}. Check your connection; if this keeps happening, check your key in AI providers." |
| `timeout` | Run exceeded `timeoutMs` | "{P} took too long and Pixiful stopped waiting. {P} may still bill for this request." |
| `cancelled` | Stop | "Stopped. {P} may still bill for this request." |
| `unavailable` | 5xx, unknown | "{P} didn't finish. Try again in a minute." |
| `bad-response` | No image, undecodable | "{P} didn't return a usable image. Try again." (round 5: other words are asked for only after a refusal or an empty result) |
| `stale` (core) | §6.3 | As in §6.3 |
| `policy` (core) | Host refusal, locked or hidden layer | The refusal's own reason (the existing `refused` toast) |
| `memory` (core) | Memory or history budget | The existing `MemoryBudgetError` message |
| `busy` (core) | A second run | Generate is disabled, with the tooltip "Already generating" |
| `empty` (core) | Result fully transparent after clipping | "The result was empty. Try again or rephrase." |

Messages never include the key, request headers or URLs that contain parameters. `detail` is hidden behind a "Details" disclosure.

## 11. Eager integration (the only bytes in the editor chunk)

1. `Workspace` keeps `aiSurface?: AiSurface` (type-only import) and `loadAi()`, which runs `import("../ui/ai/ai-surface.js")` once and passes a small `AiHost` object: `{ editor, viewport, root, app, notify, announce, dialog, openPopover, options: this.opts.ai }`, following the `ControllerHost` pattern.
2. Edit menu row "Generate…" (shown when `opts.ai` is set).
3. A selection action "Generate…" (shown when a selection exists and `opts.ai` is set).
4. The shortcut. **Not ⇧⌘A**, because it conflicts with `selectAll` at `workspace.ts:1551` and with Chrome's tab search. The UX card chooses the key after an audit.
5. `destroy()` calls `aiSurface?.destroy()`.

Target: ≤ 0.5 KiB gzip added to `mount-*.js`, measured as a before/after delta in the PR.

## 12. Testing plan

### 12.1 Unit (Vitest, Node)

- **Adapters:** `test/unit/ai-pixellab.test.ts`, `ai-openai.test.ts`, `ai-gemini.test.ts` with an **injected `fetch`** and a fake `ctx.codec` (Node has no canvas). Fixtures are recorded, sanitized responses under `test/unit/fixtures/ai/`, with base64 PNG data taken from the 32×32 samples in the research scratchpad. They assert:
  - endpoint choice per input combination (§3.1);
  - golden request bodies (padding to multiples of 4, mask polarity, `no_background` area rule, palette strip, prompt wrapping);
  - result parsing (`images ?? [image]`, ignoring `image_url`, Gemini `inlineData`);
  - cost mapping;
  - the full error table (§10);
  - job polling with fake timers: queue then progress then done, poll retry on 503, no retry on submit;
  - **abort sends `DELETE`** with the auth header and without the aborted signal.
- **Security:** the key marker `sk-TESTKEY-DO-NOT-LEAK-0123456789` (or the vendor-shaped equivalent) must be absent from every URL, error `message`, `detail`, warning and `sentPrompt` across all fixtures. The `redact()` patterns are tested directly. A grep test finds no `console.` in `src/ai/**`.
- **Normalization** (`ai-normalize.test.ts`, pure):
  - background keying: plain border keyed, busy border warns, a subject touching the border stays;
  - dominant-color downscale on synthetic 8×-scaled art, which must round-trip exactly;
  - nearest-neighbor upscale;
  - alpha threshold;
  - palette snap through `nearestColor`;
  - mask clip for both commit modes;
  - an "exact" image with the wrong size becomes resample plus a warning.
- **Commit and runtime** (Editor harness, `test/unit/ai-commit.test.ts`):
  - one history entry for each mode, with exact undo and redo;
  - a pending floating block becomes its own earlier step;
  - `fixed-structure` → `new-layer` is refused and `replace` works;
  - `writable` and `preflight` refusals keep the candidates;
  - an all-transparent result writes nothing;
  - stale document, deleted frame and deleted layer (§6.3);
  - `destroy` aborts;
  - `origin: "user"` in the host commit feed;
  - the guard refuses `too-large` with no `fetch` call;
  - `TypeError` plus a failing `verify` → `auth`.
- **Bridge types:** `test/types/ai-sdk-bridge.ts` compiles under `npm run typecheck`. It assigns declared `ImageModelV2`, `V3` and `V4` values from `@ai-sdk/provider` to `AiSdkImageModelLike`. This needs a **types-only devDependency** (Apache-2.0, never bundled) and **owner approval** to install. Runtime test: an unknown `specificationVersion` throws.

### 12.2 End-to-end (Playwright, `test/e2e/ai.spec.ts`)

- **Setup:**
  - `test.use({ serviceWorkers: "block" })`;
  - routes for `https://api.pixellab.ai/**`, `https://api.openai.com/**` and `https://generativelanguage.googleapis.com/**`;
  - **`OPTIONS` answered** with `Access-Control-Allow-Origin` (reflected), `-Methods` and `-Headers` (`authorization, content-type, x-goog-api-key`), and every response carries ACAO;
  - one negative case leaves ACAO off an OpenAI 401 and expects the `network` → `verify` → `auth` path.
- **Run with:** `npm run build:app` first; each concurrent run gets its own `PE_TEST_PORT_BASE`, `--output` and `--reporter=list`.
- **Cases:**
  - Empty state: no `ai` option means no row, no action and **no request to any provider origin** (route spy).
  - Key dialog: paste → Check → Save. Session by default; "Remember on this device" writes `localStorage` only when checked; Remove clears both.
  - Notice: shown once per provider; Cancel sends nothing.
  - Create (PixelLab sync) → candidate → Done → one new layer; Undo removes it.
  - Selection edit (PixelLab inpaint, OpenAI edit): pixels outside the selection are byte-identical after Done.
  - Gemini: background keyed out, warning shown, SynthID line in the notice.
  - PixelLab job: queue position shown, then Stop → `DELETE /background-jobs/{id}` observed, then the Stop message.
  - Errors: 402, 429 and a safety block each show their §10 message.
  - Stale: New document during a slow route → result discarded with a toast.
  - Host: a fixed-structure host page under `/lib/` with an `auth: "host"` provider. Replace only, a preflight refusal shown, `onActivity` commit received with provenance and no key field.
  - Key leak sweep: after a run, the key marker is absent from every request URL, `console` messages, downloaded project JSON, exported PNG metadata, IndexedDB contents and `caches`.
  - Compact 280×280 host: sheet layout and Stop reachable.
- **Accessibility:** add the prompt bar (idle, running, results, error), the key dialog and the notice to `test/e2e/a11y.spec.ts`.
- **Integration** (`scripts/integration.mjs`): the strict TypeScript consumer imports `pixiful/ai`, `pixiful/ai/pixellab` and `pixiful/ai/ai-sdk` from the packed tarball, and a Node import of `pixiful/ai` does not touch the DOM at import time.

### 12.3 Live smoke test (opt-in, never in CI)

- `test/live/pixellab.live.test.ts` runs through a new `vitest.live.config.ts` and `npm run test:live`. It reads `PIXELLAB_API_KEY_AGENT_DEV` from the repo-root `.env` (`test/live/agent-key.ts`, the convention shared with PixelDoll and pixellab-gallery) and skips without it.
- Calls: `GET /balance`, one `create-image-pixen` at 32×32 (about $0.006), then one deliberately bad key whose error must not contain it.
- It asserts a 32×32 RGBA image and that `usage` was parsed.
- The secret is read once into a local variable. It is **never logged, never in snapshot or reporter output and never in a test title.** On failure, only `code` and `status` are printed.
- `test/live/pixellab-enhance.live.test.ts` (same guard and rules): one Pixen enhancer call for a create and one `image-to-text` call for an edit, each under 0.1¢, asserting words and a parsed `usage.usd`.
- `test/live/openai.live.test.ts` (`OPENAI_API_KEY_AGENT_DEV`, same rules, about $0.40 a run): the model list, a bad key, an unknown model, a create on every seed at Fast, count 2, a layer edit, a box edit (its mask not sent), a create with a picture, Fill in between, Enhance prompt and a stop in flight. It runs in Node, so it does not close the success-path CORS question for OpenAI (§15): that needs a real browser origin. A Gemini equivalent follows the same rules.

## 13. Size plan

| Part | Target (gzip) | Enforcement |
|---|---|---|
| Loader (`index.js`) | Unchanged (types only) | Existing ≤ 3 KiB check |
| Eager delta in `mount-*.js` | ≤ 0.5 KiB | PR before/after; existing soft editor target |
| AI surface chunk (UI, runtime, normalize, commit, codec, styles) | ≤ 12 KiB | New soft target "AI surface (lazy)" |
| Each adapter entry (`ai-pixellab.js`, …) including `ai-http` | ≤ 2 KiB | New soft target per entry |
| First AI use (surface plus one adapter) | ≤ 14 KiB | Reported |
| `ai-sdk.js` | ≤ 0.8 KiB | Reported |

Additions to `scripts/size-check.mjs`:

1. **Hard check:** for every file in `firstInteraction`, read `<file>.map`. If any `sources` entry matches `/src[\\/](ai|ui[\\/]ai)[\\/]/`, print `FAIL AI code is in the initial graph`. This is the same technique as the existing GIF codec report, and it is robust to chunk naming.
2. **Hard check:** the static graph of each `dist/ai-*.js` entry must not contain a `mount-*` chunk or `core.js`, so adapters stay standalone.
3. **Report:** the lazy AI surface is the `dynamicImports(mount)` entry whose map lists `src/ui/ai/ai-surface.ts`. Report `sum(graph(aiSurface) − firstInteraction)` as "AI surface (lazy)", and each `dist/ai*.js` graph as "AI adapter …".

The PWA precaches the AI chunks (`app/pwa-build.ts:18-25`). That is acceptable for offline use, and the total is reported in release notes.

## 14. Rejected alternatives

| Alternative | Why rejected |
|---|---|
| Vercel AI SDK runtime (lazy) | About 139 KiB on first use against about 1.5 KiB for Pixiful's own adapters. It adds seven transitive runtime packages, breaking ADR-0001. It retries paid calls by default (`maxRetries: 2`) and always bundles the gateway. It has no PixelLab provider, no progress, no jobs and no palette or cost concepts ([tech-stack §1–2](../research/ai/tech-stack.md)). |
| TanStack AI | 107 KiB for OpenAI alone (it wraps the `openai` SDK), and has no PixelLab support. |
| `operation: generate | edit | inpaint` in the port | It puts a UI verb inside providers, and the UX rejects verb chips. The inputs present already determine the mode, and provider-declared `actions` cover the rest. |
| Provider registry, global plugin loader or catalog URL | `PRODUCT.md` excludes plugins, and [host-controller §1](host-controller.md#1-decision) rejected a registry. Plain objects in `options` suffice. |
| A Pixiful relay, proxy or backend | The owner rules it out permanently. All three v1 providers are browser-callable ([tech-stack §3](../research/ai/tech-stack.md#3-can-each-provider-be-called-directly-from-the-browser)). |
| PixelLab MCP from the browser | JSON-RPC and SSE framing, a 158-tool surface, and no gain over REST. MCP belongs to hosts and agents. |
| `capabilities.ai` policy flag | A public `Capabilities` change for something `ai` presence and `providers()` already control. |
| Keys inside the editor's storage, IndexedDB, URL import or `postMessage` | They break the persistence boundary and widen exposure. Storage is the host's or the app's job. |
| `localStorage` by default | Persists the key on shared machines and in profile backups. It is opt-in only. |
| Automatic retries, or looping calls to reach `count` | Silent spend. "Try another" is explicit. |
| Silent Pro Flash fallback for 201–256 px inpaints | About 3× the cost and saves to the user's gallery. That must be a visible model choice. |
| Fetching PixelLab `image_url` | No CORS, so it would taint the canvas. Use base64 instead. |
| Provenance in the project format (v1) | A format version bump and a migration. Hosts get it through `onActivity` now; a separate card covers the file format. |
| Commit helpers in the eager `Editor` | They would cost eager bytes for a lazy feature. Making `canPaint` public costs 0 bytes. |
| Normalization in a worker | Inputs are ≤ about 1536², so the cost is milliseconds, while a worker adds an inline-worker chunk and `worker-src` CSP friction. |
| Imagen | Its API is shut down, according to the AI SDK changelog. |
| Retro Diffusion, Replicate and BFL as built-ins (v1) | Not part of the owner's v1 set. Replicate and BFL send no CORS headers, and Retro Diffusion allowlists only localhost. Hosts can add them as `auth: "host"` providers, or through the bridge. |
| Streaming partial images (OpenAI `partial_images`) | v1.1. It needs SSE parsing and a preview path. |

## 15. Open risks and verification debt

1. **OpenAI success path from a browser:** the preflight is verified, but a successful keyed response is not. One keyed call from the pixiful.app console is needed ([tech-stack §3](../research/ai/tech-stack.md#the-definitive-answer-for-the-v1-core-set)). CORS has regressed twice before, so the release checklist gets a 60-second keyed smoke test.
2. **Gemini `GET /v1beta/models` CORS:** verified on 6 December 2026 (preflight allowed; an invalid key's 400 is readable). If it ever fails, `models()` falls back to the seed list.
3. **PixelLab §2.2 permission:** granted for the built-in adapter (§9.3).
4. **Gemini terms** (free-tier data use, age, any regional limits): checked 7 December 2026; image models have no free tier, and the notice line says so.
5. **Model churn:** OpenAI and Gemini ids change monthly. The seed tables are data, filtered by a live list. Budget a quarterly check.
6. **AI SDK spec v5** will break the bridge loudly (by design). Updating it is one file plus the type test.
7. **Same-origin exposure:** anything ever served on `pixiful.app` can read remembered keys. Keep the origin single-purpose, and consider the meta CSP (§9.1).
8. **OpenAI mask leakage and general-model pixel quality:** core clipping and dominant-color resampling contain them, but quality on 16–32 px targets is unproven. Compare against PixelLab with fixed prompts before marketing OpenAI or Gemini as "pixel art".
9. **Best-effort `DELETE`:** if the tab closes mid-job, PixelLab may finish and bill the job. The Stop message already says so.
10. **Large documents:** a 2048² `replace` scope sends up to 16 MB of raw pixels, encoded as PNG and upscaled for general models. Downscale the source to ≤ 1024 for `kind: "image"` models (done: `fitSource` in the OpenAI and Gemini adapters and the AI SDK bridge, tested with a 2048² source) and keep pixel models within `limits`. Watch memory on mobile.
11. **Shortcut and discoverability:** owned by the UX card. This spec reserves no key.
12. **Devices:** the compact sheet with an on-screen keyboard needs real hardware.

## 16. Build order

1. Write `types.ts`, the runtime, normalization, commit and the eager hooks with a **test-only fake provider**. Add size-check guards and unit tests.
2. Build the host provider path (`auth: "host"`), with an e2e host page, as the card's "prove the host path first".
3. Build the PixelLab adapter, then OpenAI, then Gemini, each with fixtures, mocks and an e2e case.
4. Wire the standalone app (`app/ai-storage.ts`, key dialog, notice), with PixelLab gated on §9.3.
5. Build the AI SDK bridge, its type test and the integration import.
6. Update the docs: public-api §4 (`ai` row) and a new §9, embedding guide (CSP), known-issues, the design-principle amendments and a README "AI providers" section.

# Embedding guide

Five ways to put Pixiful in your app, from least to most code. Working versions of each live in [`examples/`](../../examples/) and are tested from a clean install on every integration run.

## Updating an embedded editor

Ship Pixiful with your app by pinning a tested [release](../project/releasing.md#installing-and-updating-pixiful). Your app owns caching, saving work, and deciding when to load the next build. The package leaves service workers and page reloads to the host. If you load the standalone page in an iframe, its standalone updater is disabled there.

Read `pixifulVersion` or `pixifulVersionDetails` from `pixiful/version` to report the editor build shipped with your app, including in cached copies of your app. This entry imports no other modules, so an About screen can read it before the editor opens. The main `pixiful` entry exports the same values. Without a bundler, use `dist/version.js` from the same package or pinned CDN tag as `dist/index.js`.

To defer downloading the editor, call `import("pixiful")` from your Edit action, then call `createPixelEditor()` or await the mounted element's `ready` promise. Keep any loading indicator visible through that step and handle a failed download in your own UI. In an offline-capable host, the service worker can cache editor files as they are requested. Features with their own lazy files, such as GIF export, need those files cached before they can run offline.

An open editor stays on its current build for the session. Keep that build's files available to open pages and update new sessions through your app's update flow so you can protect in-progress edits.

## 1. Edit one image, get the result back

```js
import { editImage } from "pixiful";

button.onclick = async () => {
  const result = await editImage(currentImage.src, { title: "Avatar", saveLabel: "Use this avatar" });
  if (!result) return;                   // user closed without saving
  currentImage.src = URL.createObjectURL(result.png);
  await upload(result.png);              // your storage, your API
};
```

- Nothing heavy loads until `editImage` is called.
- The editor fills the viewport in a modal `<dialog>`; Esc or the close button cancels; with unsaved changes it first asks to save (Done), not save, or keep editing.
- Everything is released when the promise settles.

## 2. A persistent editor in your layout

```ts
import { createPixelEditor } from "pixiful";

const container = document.querySelector("#editor")!;   // give it a height
const editor = await createPixelEditor(container, {
  project: await loadSavedProject(),          // or image: blobOrUrl, or width/height for a blank sprite
  title: "Hero",
  theme: "light",
  onSave: async (result) => {
    await api.saveSprite({ project: result.project, preview: result.png });
    // resolve → marked saved; throw → the user sees the error and keeps their work
  },
  onDirtyChange: (dirty) => setUnsavedBadge(dirty),
});
```

Later:

```ts
await editor.open(fileFromInput);                         // replace the document
const gif = await editor.exportImage({ format: "gif", scale: 4 });
const project = await editor.getProject();                // persist whenever you like
editor.markSaved();
```

Remove it with `editor.remove()`; the editor tears down its listeners, timers and buffers on disconnect.

## 3. Declarative HTML (no bundler needed)

Copy the package's `dist/` folder next to your page (or serve it from your CDN):

```html
<pixiful-editor width="32" height="32" name="Tile" save-label="Save tile"></pixiful-editor>
<script type="module">
  import { definePixelEditor } from "./vendor/pixiful/index.js";
  definePixelEditor();
  document.querySelector("pixiful-editor").addEventListener("save", (e) => {
    e.detail.waitUntil(fetch("/tiles/1", { method: "PUT", body: e.detail.png }));
  });
</script>
```

## 4. Frameworks

The element works in any framework that renders DOM. Set `options` before the element is connected (or use attributes).

**React** — see [`examples/react/src/PixelEditor.tsx`](../../examples/react/src/PixelEditor.tsx): create the element in an effect, keep callbacks in a ref, remove it on cleanup. Works under StrictMode.

**Vue**

```vue
<script setup>
import { onMounted, ref } from "vue";
import { definePixelEditor } from "pixiful";
definePixelEditor();
const el = ref();
onMounted(() => el.value.addEventListener("dirtychange", (e) => (dirty.value = e.detail.dirty)));
const dirty = ref(false);
</script>
<template>
  <pixiful-editor ref="el" src="/sprite.png" save-label="Save" @save="(e) => e.detail.waitUntil(save(e.detail))" style="height: 480px" />
</template>
```

(Configure Vue to treat `pixiful-editor` as a custom element: `compilerOptions.isCustomElement = (tag) => tag === "pixiful-editor"`.)

**Svelte**

```svelte
<script>
  import { definePixelEditor } from "pixiful";
  definePixelEditor();
</script>
<pixiful-editor src="/sprite.png" save-label="Save" on:save={(e) => e.detail.waitUntil(save(e.detail))} style="height:480px" />
```

Vue and Svelte snippets follow those frameworks' documented custom-element support; they are not part of the automated integration suite (vanilla, TypeScript, React and static pages are).

## 5. A host-controlled editor

Use this when your app owns the structure (which layers and frames exist), the storage and the save flow, and wants its own toolbar or tools on the same canvas. For "open an image, get a PNG back", sections 1 to 3 are simpler.

| You need | Use |
|---|---|
| A drawing surface with the editor's own UI | `createPixelEditor` / `<pixiful-editor>` |
| The same UI, but fixed structure, protected layers and your own save | `getController()` plus `load` and a policy, with `chrome="full"` or `"minimal"` |
| Your own toolbar and panels around a bare canvas | `getController()` with `chrome="none"` |
| Pixel algorithms with no DOM (workers, Node, tests) | `pixiful/core` |

The full walkthrough is [`examples/host-controller/`](../../examples/host-controller/). It is generic and uses synthetic pixels. It shows:
- a short host toolbar and frame and layer pickers;
- a **Guides** tool (named, draggable markers, with an accessible inspector and keyboard nudges);
- a read-only preview presentation, playback, Undo and Redo;
- a save that states where the result lives.

The same file runs bundled with Vite and as a no-build page (`examples/static-site/host.html`, which names the package with an import map).

```js
const editor = await createPixelEditor(container, { chrome: "none" });
const ctl = await editor.getController();
const ids = ctl.load({ width, height, layers, frames, cels, drafts: { guides: [] } });
ctl.setPolicy({
  preset: "fixed-structure",                        // layers, frames, timing, size and the document are fixed
  tools: ["pencil", "eraser", "picker", "move"],
  writable: (a) => a.layerId !== ids.layers.body || "The body is reference context.",
  moveGroup: (a) => [{ layerId: ids.layers.front, frameId: a.frameId }, { layerId: ids.layers.back, frameId: a.frameId }],
});

// A host tool on the same canvas, sharing Undo with pixel edits.
const guidesTool = {
  label: "Guides",
  begin(sample, ctx) {
    const g = hitTest(sample.document, 14 / ctx.zoom);   // hit radius in screen pixels
    if (!g) return;                                       // empty taps stay inert
    const start = sample.document;
    return {
      update(samples) { /* move a preview; ctl.invalidateOverlays() */ },
      commit(s) {
        ctx.execute({ type: "draft", label: `Move guide ${g.name}`,
          set: { guides: moved(g, s.document.x - start.x, s.document.y - start.y) } });
      },
      cancel(reason) { /* clear the preview */ },
    };
  },
};
ctl.setInteraction(guidesTool);
ctl.addOverlay({ render(o) { for (const g of guides()) drawMarker(o.ctx, o.documentToCanvas(g)); } });

// Give that tool a button in the editor's own rail, dock and tools popover (path data on a 24 × 24 grid).
ctl.setHostTools([{ button: { label: "Guides", icon: ["M12 3v18", "M3 12h18"], key: "J" }, interaction: guidesTool }]);

// Several animations in one document: the timeline, stepping, playback and onion skin follow the active clip.
const f = ids.frames;
ctl.setClips([
  { key: "walk", name: "Walk · east", occurrences: [{ frameId: f.w1 }, { frameId: f.w2 }, { frameId: f.w1 }, { frameId: f.w3 }] },
  { key: "punch", name: "Cross punch", occurrences: [{ frameId: f.p1 }, { frameId: f.p2, duration: 200 }] },
]);
ctl.setActiveClip("walk");

// Save exactly what was captured; newer edits stay dirty. Ctrl/⌘+S arrives as "save-requested".
ctl.subscribe((e) => { if (e.type === "save-requested") void save(); });
// Onion skin is off by default; ctl.setOnionSkin(true) turns it on, and a user toggle arrives as { type: "onion-skin", on }.
const snap = ctl.capture();
await myStorage.put(snap.cels, snap.drafts);       // your storage: never let an older save overwrite a newer one
const ack = ctl.acknowledgeSaved(snap.token);       // "saved" | "superseded" | "stale-session" | "invalid"
```

**Inputs and outputs.**
- Pixels are straight-alpha RGBA bytes in R, G, B, A order, row-major.
- Each cel has an integer placement (`x`, `y`) and its native `width × height`. That rectangle is also where the cel may hold pixels.
- Document coordinates are pixel edges: (3.5, 4.5) is the centre of pixel (3, 4).

**Expected errors.**
- `load`, `setTarget`, `setTool` and `restoreView` throw `EditRefusedError` with a `reason.code`.
- `execute`, `undo` and `redo` return `{ ok: false, reason }` and never throw for a refusal.
- After the element is removed, every method throws `InvalidStateError`.

**Readiness and disposal.**
- `getController()` resolves after `ready`.
- Removing the element disposes the controller, its overlays and its tool. The document, its Undo history and its drafts survive a re-insert; call `getController()` again.
- Calling `load` again replaces the session. Old ids and tokens stop working.

**Escape in a host dialog.** When the editor uses an Escape, it consumes it with `preventDefault()`, so a host `<dialog>` (or any outer handler) does not also close. That covers:
- closing one of its menus, popovers or dialogs;
- leaving a field;
- cancelling a gesture, stroke, floating selection or selection;
- closing a zen mode peek, or leaving zen mode.

When nothing is open or live in the editor, Escape is left to the host, for example to close its sheet. Focus returns to the control that opened the closed menu.

**Ownership.**
- The editor owns the working draft and its Undo history for the session.
- Your app owns keys, storage, the meaning of draft records, any preview compositor, and every button and inspector around the canvas.
- `chrome` controls what is shown. The policy controls what is allowed, everywhere: pointer, keyboard, paste, drop, menus, element methods and controller calls.

## AI (optional)

AI is off in every embed until you pass the `ai` option. Without it, or with `ai: false`, the editor shows no AI controls, loads no AI code, stores nothing for AI and makes no AI requests; if you also never import `pixiful/ai`, your build names no AI provider. See [Turning AI off](../architecture/public-api.md#turning-ai-off). With it, the user gets a **Generate** tool in the rail from the start (shortcut P) and a **Main menu › AI** submenu: describe a picture, preview the results, and keep one as a single undo step. The full API is in [public-api.md §9](../architecture/public-api.md#9-ai-providers-optional).

Pick one of three set-ups, or mix them in one `providers` list (each row says who bills):

| You want | List |
|---|---|
| Users bring their own PixelLab, OpenAI or Gemini key | `pixelLab()`, `openAi()`, `gemini()` from `pixiful/ai`, plus an `AiStorage` for the keys |
| Your app already signs users in and holds their provider key in the browser | An `auth: "host"` definition whose `connect` passes your current key to a built-in adapter, with `signIn` opening your sign-in ([public-api §9](../architecture/public-api.md#9-ai-providers-optional)) |
| Your server holds the key and bills your users your way | Your own definition with `auth: "host"`; its `run` calls your endpoint |
| Any [Vercel AI SDK](https://ai-sdk.dev) image model you already use | `fromAiSdkImageModel(model, { id, label })` from `pixiful/ai/ai-sdk` |

```ts
import { createPixelEditor } from "pixiful";

const editor = await createPixelEditor(container, {
  ai: {
    load: async () => {
      const { pixelLab, openAi, gemini } = await import("pixiful/ai");
      return { providers: [pixelLab(), openAi(), gemini()], storage: myKeyStore };
    },
  },
});
```

The `{ load }` form keeps provider code out of your first load: `load` runs when the user first opens AI. Either form shows Generate from the start; until a provider is ready, its bar says what is missing, and pressing Generate asks for a key (or calls your `signIn()`), then runs the words once. Earlier builds had a `ready` hint; it is gone (TypeScript rejects it, JavaScript ignores it). [`examples/ai-host/`](../../examples/ai-host/) is a no-build page with a host provider that runs in the page itself, with no network and no key.

**Use AI, the user's off switch.** Main menu › AI › Use AI hides Generate and frees P on that device. The editor saves it itself in `localStorage["pixiful-ai-off"]` (`"1"` while off), read once at mount and only when you pass `ai`; it is the only thing the editor stores without your `AiStorage`, and it is not secret. Your options never change it; to keep AI from a user, leave out `ai`. Every editor on your origin in that browser profile shares it, and open editors pick up a change at their next start.

**Your app's own sign-in.** With `auth: "host"` the editor shows no key dialog and no Remove all keys; your app owns access. `connect` is called again for every run, so a sign-out or another account in any tab is followed at the next run, with no refresh call. When `connect` or a run fails with `auth`, the editor offers **Sign in**, which calls your definition's `signIn()`, and `onActivity` reports the `auth` error. A run already sent finishes on the access that started it.

**Keys are your job.** The editor never stores a key. It holds one in memory while the editor is open, and persists it only through the `AiStorage` you pass: `getKey`, `setKey(id, key, persistence)` and `removeKey`. `persistence` lists what the key dialog offers (`"session"`, `"device"` or both); offer `"device"` only if your origin serves no untrusted content or third-party scripts, because any script on the page can read a stored key. Without `storage`, keys and preferences last until the editor is removed. Keys never enter the project, exports, autosave, URLs or `onActivity`.

**Privacy and billing.**
- Requests go from the user's browser straight to the provider's `origin`, or to your endpoint for a host provider. Pixiful has no server in between.
- What is sent: the prompt, and, when the user edits, the pixels of the selection or the whole picture, plus the palette colors. Nothing else from the document.
- Bring-your-own-key providers bill the user's account under that provider's terms. For a host provider you bill, so set `costLabel` (for example "Uses Studio credits") and report costs in `AiResult.cost` if you want them shown.
- Generated images can resemble existing work, and some providers keep copies or watermark results. Each built-in definition lists its own terms, privacy link and notice lines.
- `onActivity` reports each run's start, result, error, cancel and commit, with provenance (provider, model, prompt, seed, cost, time) for the results the user keeps. It never receives keys or pixels.

**The first-send notice.** Before the first request to each provider, the editor asks **Send to {label}?** and says what goes where: "Your words, your colors and the part of the picture being changed go straight from this browser to **{origin}**, never to Pixiful." For a provider that uses the person's key, it adds that the provider bills their account, that its terms apply and that Pixiful isn't affiliated with it. A host provider's notice says only where the request goes. The answer is remembered through `setPreference("notice:<id>", "1")`. If your app already shows its own notice and terms, pass `notice: false` to remove it. A string replaces the editor's generic paragraph; the provider's own lines still follow.

**Limits and policy.** `allow.scopes` (`create`, `selection`, `layer`), `allow.commit` (`new-layer`, `replace`), `allow.actions` and `allow.model(providerId, model)` restrict what AI may do. Your controller policy still applies to every result: a `fixed-structure` document never gets a new layer from AI, and `writable` and `preflight` can refuse a commit like any edit. Requests above a model's size limits are refused before anything is sent or billed.

**Content Security Policy.** Add each provider origin you list to `connect-src`, as described under [Content Security Policy](#content-security-policy).

## Packages and deployment

Pixiful is on npm as `pixiful`. Each release is also a GitHub tag with the same built `dist/` folder. See [releasing](../project/releasing.md#installing-and-updating-pixiful) for source refs, lockfiles and updating.

- **Bundlers (Vite, webpack, Rollup and others).** Install a release: `npm install pixiful`. Import `pixiful` for the element and the controller types, and `pixiful/core` for DOM-free code. Lazy chunks resolve relative to the entry, so no copy step or asset configuration is needed.
- **No build step.** Load a release from the jsDelivr CDN: `https://cdn.jsdelivr.net/npm/pixiful@X.Y.Z/dist/index.js`. Or serve the package's whole `dist/` folder with relative paths and JavaScript MIME types. The GIF encoder is a lazy chunk with an inline worker. Import `./vendor/pixiful/index.js`, or name it in an import map as `examples/static-site/host.html` does.
- **Local tarball.** `npm pack` in a checkout produces an installable tarball; `scripts/integration.mjs` installs it into fresh example apps.

## Sizing

The element is `display: block` and fills its own box; give it (or its container) a height. It adapts its layout to its own size with container queries and measurement: below 1000 px the Layers, Animate and Export labels become icons; at 640 px and below the tools move to a bottom dock with the palette row above it, tool options open from one Options button, and panels become full-width sheets; below 440 px the document title collapses. On short or tiny hosts the dock shows only the current tool and shares one row with the colors. All chrome stays inside the element.

**Short hosts.** The layout measures the room left for the artwork rather than using fixed breakpoints. The artwork always keeps at least 48 px of height clear of the chrome, and it is always fitted and on the canvas, including after a live resize in either direction.
- **The timeline** steps back while there is not enough room for it, whoever opened it. It returns when the host grows. Pressing Animate there shows a notice instead of covering the artwork.
- **On very short compact hosts** (640 px wide or less), the swatch strip steps back. The current tool, the color well and Tool options stay at the bottom left, and the artwork sits beside them.

**Tested minimums for full chrome** (with Save and Close, measured with a mouse pointer; touch sizes are larger):
- 320 × 300 with the timeline;
- 280 × 200 without it;
- wide hosts (over 640 px) need at least 180 px of height, because the tool rail can overflow below that (a known issue).

Down to 273 × 142 nothing overlaps and the artwork stays visible, but that is not a size for editing. For panels that short, give the editor more room, or use `chrome="minimal"` or `chrome="none"` with your own controls.

The e2e suite checks, in Chromium, Firefox and WebKit, that every visible control is a real click target, that the artwork is clear of controls, and that no group leaves the editor. It covers 425 × 142, 273 × 221, 320 × 240, 280 × 280 and 665 × 420, cold and after live resizes, with Animate pressed on a short host and with a 128 × 32 document.

## Theming

```css
pixiful-editor {
  --pixiful-accent: #ff375f;           /* selection, focus */
  --pixiful-accent-fill: #c9184a;      /* filled buttons; keep ≥ 4.5:1 with white */
  --pixiful-matte: #101418;            /* stage behind the artwork */
  --pixiful-font: "Inter", system-ui;  /* UI font (the editor ships none) */
}
```

`theme="light"`, `"dark"` (default) or `"auto"`. All tokens: [design-system.md](../design/design-system.md).

## Language

The editor has ten languages (`en`, `de`, `es`, `fr`, `id`, `ja`, `ko`, `pt-BR`, `tr`, `zh-Hans`). Pass yours with `locale`, and call `setLocale()` when it changes; without one, the editor follows the browser.

```js
editor.options = { locale: app.language };            // "de-AT" shows German, an unknown language shows English
app.onLanguageChange((id) => editor.setLocale(id));   // live: the drawing, undo history and view stay
```

The editor never touches your page's `lang`, your storage or your own translation setup: each mounted editor has its own language, kept on the container inside its shadow root. English ships in the editor's file; every other language is a small file of its own, fetched when it is first shown. The words you pass in (`saveLabel`, host tools, host chrome, menu items) are shown as given, so pass them in your language. To let the person choose inside the editor, set `languageMenu: true` and store the pick you get from `localechange`. Details: [Language](../architecture/public-api.md#language).

## Images from other origins

A URL passed as `image` or to `open()` is fetched by the browser, so the image server must send CORS headers (`Access-Control-Allow-Origin`). Without them the load fails with an `ImageLoadError` that says so, `ready` rejects, and an `error` event fires. If you cannot change the server, fetch the image on your own backend and pass it as a `Blob` or `File`.

## Server-side rendering

Importing `pixiful` is safe on the server (no DOM access at import time). Call `definePixelEditor()` / `createPixelEditor()` on the client only.

## Content Security Policy

No `eval` and no inline scripts. The editor makes no network requests of its own; it fetches only image URLs you pass to it (`src`, `open(url)`) and, if you pass the `ai` option, calls the AI providers you list when the user asks.

It works under a strict policy such as:

```
default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; worker-src blob:
```

- **Styles:** the stylesheet is adopted into the Shadow root as a constructable stylesheet and element styles are set through the CSSOM, so `style-src 'unsafe-inline'` is **not** required. (Browsers without constructable stylesheets fall back to a `<style>` element, which does need it.)
- **Images:** pixels move through `blob:` and `data:` URLs during import and export, so `img-src` needs `blob: data:`.
- **GIF worker:** GIF encoding runs in an inline worker created from a `blob:` URL. Allow `worker-src blob:` for off-main-thread encoding; without it the encoder falls back to the main thread (still cancellable).

- **AI providers:** if you enable AI, add each provider origin you list to `connect-src`, for example `connect-src 'self' https://api.pixellab.ai https://api.openai.com https://generativelanguage.googleapis.com`, plus your own endpoint if a host-run provider calls one. The lazy AI styles are constructable stylesheets too, so they need no `unsafe-inline`.
- To enable Discord image links dropped onto the editor, allow `https://cdn.discordapp.com` and `https://media.discordapp.net` in `connect-src`. Image files and clipboard pixels require no remote connection. A paste or drop claimed by the editor stays inside its element, so an enclosing page handler does not import it again.

The e2e suite loads the element under exactly this policy and fails on any violation.

## Persistence model

The editor holds the document in memory only. Your app decides when and where to save:

| You want | Use |
|---|---|
| A flattened image | `result.png` / `exportImage()` |
| An animation | `result.gif` / `exportImage({ format: "gif" })` |
| To reopen with layers and frames later | `result.project` / `getProject()` → later `loadProject()` |
| Autosave | `onChange` (debounce) + `getProject()` |
| Exact source pixels per cel, no compositing, with a save token | `getController()`, then `capture()`, your storage, and `acknowledgeSaved(token)` |

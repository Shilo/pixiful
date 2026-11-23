# Embedding guide

Four ways to put the editor in your app, from least to most code. Working versions of each live in [`examples/`](../../examples/) and are tested from a clean install on every integration run.

## 1. Edit one image, get the result back

```js
import { editImage } from "@pixeldoll/editor";

button.onclick = async () => {
  const result = await editImage(currentImage.src, { title: "Avatar", saveLabel: "Use this avatar" });
  if (!result) return;                   // user closed without saving
  currentImage.src = URL.createObjectURL(result.png);
  await upload(result.png);              // your storage, your API
};
```

- Nothing heavy loads until `editImage` is called.
- The editor fills the viewport in a modal `<dialog>`; Esc or the close button cancels (with a confirmation if there are unsaved changes).
- Everything is released when the promise settles.

## 2. A persistent editor in your layout

```ts
import { createPixelEditor } from "@pixeldoll/editor";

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
<pixel-editor width="32" height="32" name="Tile" save-label="Save tile"></pixel-editor>
<script type="module">
  import { definePixelEditor } from "./vendor/pixel-editor/index.js";
  definePixelEditor();
  document.querySelector("pixel-editor").addEventListener("save", (e) => {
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
import { definePixelEditor } from "@pixeldoll/editor";
definePixelEditor();
const el = ref();
onMounted(() => el.value.addEventListener("dirtychange", (e) => (dirty.value = e.detail.dirty)));
const dirty = ref(false);
</script>
<template>
  <pixel-editor ref="el" src="/sprite.png" save-label="Save" @save="(e) => e.detail.waitUntil(save(e.detail))" style="height: 480px" />
</template>
```

(Configure Vue to treat `pixel-editor` as a custom element: `compilerOptions.isCustomElement = (tag) => tag === "pixel-editor"`.)

**Svelte**

```svelte
<script>
  import { definePixelEditor } from "@pixeldoll/editor";
  definePixelEditor();
</script>
<pixel-editor src="/sprite.png" save-label="Save" on:save={(e) => e.detail.waitUntil(save(e.detail))} style="height:480px" />
```

Vue and Svelte snippets follow those frameworks' documented custom-element support; they are not part of the automated integration suite (vanilla, TypeScript, React and static pages are).

## Sizing

The element is `display: block` and fills its own box; give it (or its container) a height. It adapts its layout to its own size with container queries: below 1000 px the Layers/Animate labels become icons, below 640 px the tools move to a bottom dock and panels become full-width sheets, below 440 px the document title collapses. All chrome stays inside the element. Minimum useful size is about 320 × 320.

## Theming

```css
pixel-editor {
  --pe-accent: #ff375f;           /* selection, focus */
  --pe-accent-fill: #c9184a;      /* filled buttons; keep ≥ 4.5:1 with white */
  --pe-matte: #101418;            /* stage behind the artwork */
  --pe-font: "Inter", system-ui;  /* UI font (the editor ships none) */
}
```

`theme="light"`, `"dark"` (default) or `"auto"`. All tokens: [design-system.md](../design/design-system.md).

## Images from other origins

A URL passed as `image` or to `open()` is fetched by the browser, so the image server must send CORS headers (`Access-Control-Allow-Origin`). Without them the load fails with an `ImageLoadError` that says so, `ready` rejects, and an `error` event fires. If you cannot change the server, fetch the image on your own backend and pass it as a `Blob` or `File`.

## Server-side rendering

Importing `@pixeldoll/editor` is safe on the server (no DOM access at import time). Call `definePixelEditor()` / `createPixelEditor()` on the client only.

## Content Security Policy

No `eval` and no inline scripts. The editor makes no network requests of its own; it fetches only image URLs you pass to it (`src`, `open(url)`).

It works under a strict policy such as:

```
default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; worker-src blob:
```

- **Styles:** the stylesheet is adopted into the Shadow root as a constructable stylesheet and element styles are set through the CSSOM, so `style-src 'unsafe-inline'` is **not** required. (Browsers without constructable stylesheets fall back to a `<style>` element, which does need it.)
- **Images:** pixels move through `blob:` and `data:` URLs during import and export, so `img-src` needs `blob: data:`.
- **GIF worker:** GIF encoding runs in an inline worker created from a `blob:` URL. Allow `worker-src blob:` for off-main-thread encoding; without it the encoder falls back to the main thread (still cancellable).

The e2e suite loads the element under exactly this policy and fails on any violation.

## Persistence model

The editor holds the document in memory only. Your app decides when and where to save:

| You want | Use |
|---|---|
| A flattened image | `result.png` / `exportImage()` |
| An animation | `result.gif` / `exportImage({ format: "gif" })` |
| To reopen with layers and frames later | `result.project` / `getProject()` → later `loadProject()` |
| Autosave | `onChange` (debounce) + `getProject()` |

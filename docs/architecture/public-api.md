# Public API

Package name `@pixeldoll/editor` is a placeholder until the product is named. ESM only. Zero runtime dependencies.

| Entry | Size (gzip) | Contents |
|---|---|---|
| `@pixeldoll/editor` | ≈2.3 KB | `editImage`, `createPixelEditor`, `definePixelEditor`, `PixelEditorElement`, types. Loads the editor chunk (≈38 KB) on first use. |
| `@pixeldoll/editor/core` | ≈12.5 KB | DOM-free engine: `PixelDocument`, raster functions, history, selection, project (de)serialisation, `encodeGif`. Works in workers and Node. |

## 1. One-call editing — `editImage`

```js
import { editImage } from "@pixeldoll/editor";

const result = await editImage(imageUrlOrBlob, { title: "Avatar", saveLabel: "Use this avatar" });
if (result) await upload(result.png);   // null if the user closed without saving
```

Opens a full-viewport modal editor, resolves once with the `SaveResult` when the user presses the save button (or Ctrl/⌘+S), or `null` on close. The element is removed and its memory released when the promise settles. Closing with unsaved changes asks for confirmation.

## 2. Embedded editor — `createPixelEditor`

```ts
import { createPixelEditor } from "@pixeldoll/editor";

const editor = await createPixelEditor(document.querySelector("#panel")!, {
  width: 32, height: 32,
  onSave: async (r) => { await api.put("/sprites/42", r.project); }, // reject → error shown, document stays dirty
});
```

Creates a `<pixel-editor>` filling the container (give the container a height) and resolves when ready.

## 3. Custom element — `<pixel-editor>`

```html
<script type="module">
  import { definePixelEditor } from "@pixeldoll/editor";
  definePixelEditor();               // or definePixelEditor("my-sprite-editor")
</script>
<pixel-editor src="/sprite.png" save-label="Save" theme="light"></pixel-editor>
```

### Attributes

| Attribute | Meaning |
|---|---|
| `src` | Image URL to open. Changing it later opens the new image. |
| `width`, `height` | Size of a new blank document when no image is given (default 32×32). |
| `name` | Document title (shown in the bar, used for file names). |
| `theme` | `dark` (default), `light`, or `auto` (follows `prefers-color-scheme`). |
| `chrome` | `full` (default), `minimal` (canvas, tools, tool options and zoom; no document, layers or export bars), `none` (canvas only — drive it with the API). |
| `save-label` | Shows a save button with this label and enables the `save` event. |
| `closable` | Shows a close button that fires `close`. |

### Properties and methods

| Member | Description |
|---|---|
| `options: PixelEditorOptions` | Set **before** connecting the element. |
| `ready: Promise<void>` | Resolves when the UI has loaded and the initial document is open. |
| `open(source)` | Open an image: `Blob`/`File`, URL string, `URL`, `ImageData`, `ImageBitmap`, `<img>`, `<canvas>`. Replaces the document. |
| `loadProject(project)` | Open a project (`Blob`, JSON string or parsed object). |
| `newDocument(w, h)` | Blank document. |
| `exportImage({ format, scale, frame, columns })` | `png` (default, current frame), `gif` (all frames), `spritesheet`. Integer `scale` 1–64, nearest neighbour. `spritesheet` uses one row when that fits the browser's image limits, otherwise a near-square grid; pass `columns` to choose. Pass `signal` (an `AbortSignal`) to cancel a GIF encode. |
| `getProject()` | Editable project as a JSON `Blob`. |
| `save()` | Runs the save flow; resolves `true` on success. |
| `markSaved()` | Clears the unsaved flag (e.g. after you persisted `getProject()` yourself). |
| `dirty` | `true` when there are unsaved changes. |
| `info` | `{ width, height, layers, frames, dirty, title }` or `null` before ready. |
| `undo()`, `redo()`, `focus()` | |
| `getState()` | `{ tool, shapeKind, selectMode, primary, secondary, brushSize, mirrorX, mirrorY }`, or `null` until the initial load settles. |
| `setTool(tool)` | Select a tool by id (`pencil`, `eraser`, `fill`, `picker`, `line`, `rect`, `ellipse`, `select`, `wand`, `move`, `hand`). |
| `setColor(hex, which?)` | Set the `primary` (default) or `secondary` colour. |
| `setBrushSize(size)` | Brush size in pixels (1–64). |

The setters throw `InvalidStateError` (a `DOMException`) when called before `ready` resolves, and `RangeError` (or `TypeError` for a malformed hex colour) for invalid input. Nothing changes when they throw.

### Errors

`ImageLoadError`, `ProjectFormatError` and `MemoryBudgetError` are exported from the package entry for `instanceof` checks. `ready` rejects with `ImageLoadError` or `ProjectFormatError` when the initial `image` or `project` cannot be opened, and with an `AbortError` when the element is removed before it finishes loading.

### Events

| Event | `detail` | When |
|---|---|---|
| `ready` | — | UI loaded, initial document open. |
| `save` | `SaveResult & { waitUntil(promise) }` | User saved and no `onSave` option was given (requires `save-label`). Pass a promise to `waitUntil` to show the saving state; a rejection is shown to the user and the document stays dirty. |
| `dirtychange` | `{ dirty: boolean }` | Unsaved flag flipped. |
| `documentchange` | — | The document was replaced (new, open, project load). |
| `close` | — | Close button pressed (`closable`). |
| `error` | the error | The editor chunk failed to load, or the initial `image`/`project` could not be opened (`ready` rejects with the same error). |

## 4. Options — `PixelEditorOptions`

| Option | Type | Default |
|---|---|---|
| `image` | `ImageSource` | — |
| `project` | `Blob \| string \| object` | — (takes precedence over `image`) |
| `width`, `height` | `number` (1–4096) | 32 |
| `palette` | `string[]` (hex) | built-in 24-colour palette |
| `title` | `string` | `"Untitled"` |
| `theme` | `"dark" \| "light" \| "auto"` | `"dark"` |
| `chrome` | `"full" \| "minimal" \| "none"` | `"full"` |
| `saveLabel` | `string` | `"Save"` |
| `onSave` | `(r: SaveResult) => void \| Promise<void>` | — (button hidden without it) |
| `onSaveStart` | `() => void` | — called synchronously when a user-initiated save starts, inside the click's user activation (e.g. to open `showSaveFilePicker`) |
| `saveButton` | `boolean` | `true` — show the Save button when `onSave` is set; ⌘/Ctrl+S and the Document menu still save |
| `projectDownload` | `boolean` | `true` — show "Download project file" in the Document menu |
| `onClose` | `() => void` | — (button hidden without it) |
| `onChange` | `() => void` | — called after every edit/undo/redo; debounce before heavy work |
| `onDirtyChange` | `(dirty: boolean) => void` | — |
| `onDocumentChange` | `() => void` | — called when the document is replaced (new, open, project) |
| `historyLimitMB` | `number` | 128 |

## 5. `SaveResult`

```ts
interface SaveResult {
  png: Blob;            // flattened current frame
  gif: (() => Promise<Blob>) | null; // encodes the animation on demand, when there is more than one frame
  project: Blob;        // editable JSON (layers, frames, palette)
  width: number; height: number; frames: number; layers: number; title: string;
}
```

## 6. Theming

Every visual token is a CSS custom property on the host, prefixed `--pe-`, so hosts can restyle without piercing the shadow root:

```css
pixel-editor { --pe-accent: #ff375f; --pe-accent-fill: #c9184a; --pe-font: "Inter", sans-serif; }
```

The full token list is in [DESIGN.md](../../DESIGN.md). Theme changes (the `theme` attribute, or token changes followed by a theme change) apply at runtime without reloading.

## 7. Stability

The public contract is this document plus the exported TypeScript types. Anything under `chunks/`, `ui/`, `editor/` and `io/` in `dist/` is internal and may change in any release. The project format carries a version number; newer editors open older projects, and older editors refuse newer projects with a clear message.

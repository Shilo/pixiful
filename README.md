<h1 align="center">
  <a href="https://pixiful.app/">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="app/public/brand/stacked.svg">
      <img src="app/public/brand/stacked-light.svg" width="224" alt="Pixiful">
    </picture>
  </a>
</h1>

**Full of pixels, not tools.** A high-performance, minimalistic pixel art editor for the browser: draw and animate with just the controls you need, or embed it in any web app as a web component.

**[Open Pixiful](https://pixiful.app)** · [npm](https://www.npmjs.com/package/pixiful) · [Performance charts](docs/performance/benchmarks.md) · [Embedding guide](docs/guides/embedding.md) · [API reference](docs/architecture/public-api.md) · [Brand assets](docs/brand.md)

> `npm install pixiful`. Every release on [npm](https://www.npmjs.com/package/pixiful) is also a [version tag](https://github.com/Shilo/pixiful/tags); to follow development, use `npm install github:Shilo/pixiful#main`.

## What it does

- **High-performance editing.** Pixiful redraws edited regions and reuses artwork while you pan. On a Pixel 8 Pro, handling a 32 px brush movement took a median 0.63 ms after warmup, down from 0.83 ms in 0.5.70. We tested long strokes on a four-layer HD drawing at 25% zoom. See the [brush measurements](docs/research/stack-refactor/30-brush-frame-work.md) and [desktop and phone benchmarks since November](docs/research/stack-refactor/29-performance-milestones.md).
- **Draw:** pencil (pixel-perfect 1 px strokes, square/round brushes), eraser, fill (connected or every matching pixel), eyedropper, line/rectangle/ellipse (outline or filled, Shift to constrain, Alt from centre).
- **Select and transform:** rectangle and same-color selection, move with mouse or arrow keys, flip, rotate, crop to selection, cut/copy/paste (including images from the system clipboard).
- **Simple first:** you can draw the moment it opens. A bright sheet of pixel paper, a row of colors under it, and a few quiet controls that show only what you need; everything else has a plain name and a one-line explanation when you ask for it. Light and dark themes, 44 px touch targets, two-finger tap to undo.
- **Layers:** add, duplicate, delete, rename, reorder (drag or Alt+↑/↓), show/hide, lock, opacity, merge down.
- **Animation:** frames, duplicate, reorder, per-frame timing, playback, live preview, onion skin; export animated GIF or a sprite sheet.
- **Color:** primary/secondary colors (right-click paints the secondary), HSV picker with alpha and hex, editable palette, load `.hex` and GIMP `.gpl` palettes and save `.hex`, palette from image.
- **Files:** open PNG, GIF, JPEG, WebP and Aseprite (.aseprite, .ase) files (or drop them on the canvas); export PNG/GIF/sheet at 1–64× nearest-neighbour scale (within the browser's image limits); editable `.pixiful` project files that keep layers and frames (Save or Export; older `.pxproj` files still open); save Aseprite files that open again in Aseprite with their layers, frames, tags and slices; autosave in the standalone app.
- **Unlimited-feeling undo** with a memory budget: every action, including layer and frame changes.
- **Ten languages:** English, Simplified Chinese, French, German, Indonesian, Japanese, Korean, Brazilian Portuguese, Spanish and Turkish. The app follows your browser and has a language menu (Main menu › Language); an embedded editor follows its host and switches without losing your work. See [Language](docs/architecture/public-api.md#language).
- **Keyboard first:** Aseprite-style shortcuts; press `?` in the editor for the full sheet.
- **AI with [PixelLab](https://www.pixellab.ai), if you want it:** pick the Generate tool, bring your own PixelLab key (or an OpenAI or Gemini key) and describe a sprite, change what's in a box, or use PixelLab's extras (remove background, convert to pixel art, animate, 8 directions…). Results are previewed, snapped to your palette and kept as one undo step. See [AI providers](#ai-providers).

## Use it in your app

```sh
npm install pixiful
```

Pages without a build step can load a pinned release from jsDelivr. See the [embedding guide](docs/guides/embedding.md#packages-and-deployment).

The one-call version — opens a full-screen editor and gives you the result:

```js
import { editImage } from "pixiful";

const result = await editImage(imageUrlOrBlob, { saveLabel: "Use this image" });
if (result) await upload(result.png);   // null if the user closed it
```

Embedded in your own layout, with your own storage:

```js
import { createPixelEditor } from "pixiful";

const editor = await createPixelEditor(document.querySelector("#panel"), {
  width: 32,
  height: 32,
  onSave: async ({ png, project }) => { await fetch("/api/sprite", { method: "PUT", body: project }); },
});
```

Or as plain HTML:

```html
<pixiful-editor src="sprite.png" save-label="Save" theme="light"></pixiful-editor>
<script type="module">
  import { definePixelEditor } from "pixiful";
  definePixelEditor();
  document.querySelector("pixiful-editor").addEventListener("save", (e) => {
    e.detail.waitUntil(upload(e.detail.png));
  });
</script>
```

Apps that own their structure and storage can drive the same editor through a typed **host controller**:
- `await editor.getController()`;
- load layers, frames and native cels by your own keys;
- set a policy (fixed structure, protected cels, allowed tools);
- read and write exact RGBA;
- add your own tool and overlays to the canvas, sharing one Undo with pixel edits;
- save with tokens that acknowledge exactly what was captured.

See [host controller](docs/architecture/host-controller.md) and [`examples/host-controller/`](examples/host-controller/).

- **Loads only when needed:** the entry is ≈3 KiB gzip; the editor (≈84 KiB gzip plus the ≈17 KiB core, zero runtime dependencies) downloads when an editor is first shown, and the host controller (≈8 KiB) only when asked for.
- **No backend, no account:** your app owns storage; the editor loads images only from URLs you give it or from an image dropped from Discord, and contacts an AI provider only if your app turns AI on.
- **Works anywhere:** vanilla JS, TypeScript, React, Vue, Svelte, static pages. Styles are isolated in Shadow DOM; theme with `--pixiful-*` CSS variables.

Guides: [Performance charts](docs/performance/benchmarks.md) · [Embedding guide](docs/guides/embedding.md) · [API reference](docs/architecture/public-api.md) · [Examples](examples/)

## Used by

- [PixelDoll](https://github.com/Shilo/PixelDoll) - Dress up your 2D game characters with pixel-perfect paper dolling. Generate swappable, frame-aligned equipment layers with PixelLab AI and export them to any game engine.<br>
  Embeds Pixiful as its sprite editor through the host controller.

Using Pixiful in your app? See [used by](docs/project/used-by.md) to add it.

## Run the standalone editor

```sh
npm install
npm run dev          # http://localhost:5173
npm run build        # library → dist/, standalone app → dist-app/
```

`dist-app/` is a static site with relative asset paths, so it also works from a subpath such as `https://<user>.github.io/<repo>/`. Once Pages is configured, passing builds from `main` publish the library and deploy the standalone editor to `pixiful.app`. The standalone app can be installed from your browser and opened offline after it downloads. See [releasing](docs/project/releasing.md).

## Development

| Command | What it does |
|---|---|
| `npm run typecheck` | Strict TypeScript check |
| `npm test` | Unit tests (Vitest) |
| `npm run test:e2e` | Browser tests of the built app in Chromium, Firefox and WebKit (run `npm run build:app` first). Headless Chromium without a GPU (SwiftShader) is refused for `auto` and draws with Canvas 2D, while headless Firefox and WebKit pick WebGL 2; `PE_RENDERER=webgl2` runs the suite on the WebGL 2 backend (software rendering is accepted), and `PE_GPU=hardware` asks headless Chromium for the real GPU |
| `npm run test:integration` | Packs the library, installs it into five fresh example apps plus a no-build static site, builds them and tests them in three browsers; checks Node imports of the root and `/core` entries |
| `npm run size` | Checks the built package against the performance budget (run `npm run build:lib` first) |
| `ASEPRITE=<path to Aseprite> npx vitest run test/unit/aseprite-cli.test.ts` | Local only: has a real Aseprite open, draw and re-save Pixiful's .aseprite files (skipped without `ASEPRITE`; see [test/fixtures/aseprite](test/fixtures/aseprite/README.md)) |
| `npx playwright test --config test/perf/playwright.config.ts` | Performance measurements → `docs/performance/` |
| `npm run bench:browser -- --scenario blit-smoke` | Interleaved A/B browser benchmarks with bootstrap CIs → `bench/results/` (see [benchmark methodology](docs/research/stack-refactor/04-benchmark-methodology.md); `--help` for options) |
| `npm run test:all` | All of the above |

First time: `npx playwright install chromium firefox webkit`.

## AI providers

Pixiful's AI runs on [PixelLab](https://www.pixellab.ai), an image service made for pixel art, and also works with [OpenAI](https://platform.openai.com) and [Google Gemini](https://ai.google.dev). AI is optional: Main menu › AI › Use AI hides it on your device, and no AI provider is contacted until you add a key. Pixiful then contacts the provider to check the key and, where supported, your account status. Pressing Generate or Enhance prompt sends your request. Pixiful has no server and no account: your key is kept in your browser and sent only to its provider. Your prompt, any pictures you attach and the part of your drawing the request needs, which can include nearby pixels and other frames, go directly from your browser to the provider you picked, which bills your own account under its own terms. Pixiful is not affiliated with PixelLab, OpenAI or Google. Generated images can resemble existing work; you are responsible for how you use them. Google adds an invisible SynthID watermark to Gemini images.

Embeds have no AI unless the host passes the `ai` option (`ai: false` says so explicitly; see [Turning AI off](docs/architecture/public-api.md#turning-ai-off)). Embedding apps enable AI with the `ai` option and can supply their own provider (for example one that runs on their server), restrict what AI may change, or plug in any [Vercel AI SDK](https://ai-sdk.dev) image model through `pixiful/ai/ai-sdk` without Pixiful bundling the SDK. See [AI providers architecture](docs/architecture/ai-providers.md) and the [public API](docs/architecture/public-api.md).

## Project docs

- Product: [PRODUCT.md](PRODUCT.md) · Design: [principles](docs/design/design-principles.md), [design system](docs/design/design-system.md), [layout decision](docs/design/workspace-layout.md), [DESIGN.md](DESIGN.md)
- Architecture: [overview](docs/architecture/architecture.md), [ADRs](docs/architecture/adr/), [public API](docs/architecture/public-api.md), [host controller](docs/architecture/host-controller.md), [AI providers](docs/architecture/ai-providers.md)
- Research: [competitive analysis](docs/research/competitive-analysis.md), [UX research](docs/research/ux-research.md), [technology comparison](docs/research/technology-comparison.md), [licence audit](docs/research/license-audit.md)
- Quality: [testing strategy](docs/testing/testing-strategy.md), [test results](docs/testing/test-results.md), [performance budget](docs/performance/performance-budget.md), [accessibility](docs/testing/accessibility.md), [known issues](docs/project/known-issues.md), [task board](https://github.com/users/Shilo/projects/9)
- Brand: [logo and icons](docs/brand.md) · [Product name and feature naming](docs/project/naming.md) · Apps using it: [used by](docs/project/used-by.md)

## Licence

[MIT](LICENSE) · [Terms & privacy](https://github.com/Shilo/Shilo/blob/main/TERMS.md). Pixiful includes Lucide icons (ISC, some from Feather under MIT), the GitHub mark from Octicons (MIT) and code adapted from Aseprite's MIT-licensed libraries; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

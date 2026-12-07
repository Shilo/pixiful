# License audit — research sources

**Date:** 2026-11-22  
**Status:** engineering/licensing assessment, **not legal advice**.  
**Policy:** these projects are used for **research and inspiration only**. We incorporate **no third-party source code** into this MIT product. If that policy ever changes, the “may we reuse” column is a starting point, not approval.

---

## 1. Method

- Read the actual license/EULA file in each shallow clone (`research-cache/<name>`) on 2026-11-22.
- Cross-checked package metadata (`package.json` / `Cargo.toml` / `project.godot` / `CMakeLists.txt`) and, where relevant, source headers that declare a different license for a sub-module.
- Closed products were checked against public product/docs pages only.
- “Source available?” means the source is published; it does **not** mean open source.

---

## 2. Audit table

| Project | License (file read) | SPDX | Source available? | May we reuse code into MIT? | Notes |
|---|---|---|---|---|---|
| **Aseprite** | `EULA.txt` (proprietary EULA); selected modules declare MIT (`src/doc/LICENSE.txt`, `src/dio`, `src/render`, `src/undo`, `laf`, `clip`, `observable`, `ui`) | `LicenseRef-Aseprite-EULA` (app); MIT for listed modules | Yes (GitHub) | **No** for the app. Narrow MIT sub-modules can be reused with notice: Aseprite file support ports `src/doc`, `src/dio` and `src/render` (see THIRD_PARTY_NOTICES.md). Nothing from `src/app`. | EULA §2(c) prohibits reverse engineering; §2(g) permits compiling/modifying source only “for your own personal purpose or to propose a contribution”. Redistribution is not granted. Historically GPLv2 until 2016-08-26; LibreSprite forked the last GPL commit. The `.ase` *file format* is publicly documented and can be implemented independently. |
| **LibreSprite** | `LICENSE.txt` | `GPL-2.0-only` | Yes | **No** | Copyleft. Linking/deriving would force GPL-2.0 distribution of the combined work. Fork lineage documented in `README.md`. |
| **Pixelorama** | `LICENSE` | `MIT` | Yes | **Yes, with notice** | MIT permits reuse/sublicensing into MIT if copyright + permission notice are retained. We still choose independent implementation. |
| **Piskel** | `LICENSE` | `Apache-2.0` | Yes | **Yes, with notice** | Apache-2.0 is permissive and compatible with an MIT-licensed distribution, but requires retaining copyright/license notices and any `NOTICE` file, and stating changes. No `NOTICE` file found in the clone. We still choose independent implementation. |
| **Lospec Pixel Editor** | `LICENCE` | `GPL-3.0-only` | Yes | **No** | Copyleft; also deprecated upstream (last commit 2024-06-29 adds a deprecation notice). |
| **Poxi** | `LICENSE` | `BSD-2-Clause` | Yes | **Yes, with notice** | Retain copyright + disclaimer. Abandoned since 2017, so also a maintenance risk. |
| **Xprite (rhinoc/xprite)** | `LICENSE` (root also `"license": "GPL-2.0-only"`) | `GPL-2.0-only` | Yes | **No** | Active, high-quality architecture reference, but GPL-2.0 prevents reuse in MIT. |
| **xprite-editor (0b01)** | `LICENSE` | `GPL-3.0` | Yes | **No** | GPL-3.0; abandoned 2020. Algorithm ideas only. |
| **pixel-art-react** | `LICENSE.md` | `MIT` | Yes | **Yes, with notice** | MIT. Simple reference for Redux/undo and CSS export, not a scalable pixel engine. |
| **Filerobot Image Editor** | `LICENSE` (root + both packages `"license": "MIT"`) | `MIT` | Yes | **Yes, with notice** | MIT. Also check transitive deps: React, Konva (MIT), styled-components (MIT), `@scaleflex/ui`/icons (check before use). |
| **TOAST UI Image Editor** | `LICENSE` | `MIT` | Yes | **Yes, with notice** | MIT. Uses fabric.js (MIT) and `tui-code-snippet`/`tui-color-picker`; verify those before any reuse. |
| **Pintura** | Commercial license (docs describe test version and purchase; no open-source LICENSE in docs) | Commercial / proprietary | No (commercial package) | **No** | Not open source. API/docs are reference only. Do not copy code, CSS, icons or example assets. |
| **Photopea** | Proprietary hosted service (API docs; no source license) | Proprietary | No | **No** | Embedding/API use is governed by Photopea’s terms, not an open-source license. Do not treat the API docs as code permission. |
| **Uppy Image Editor** | `LICENSE` (Uppy repo, MIT) | `MIT` | Yes | **Yes, with notice** | Uppy core/plugins are MIT; the image-editor plugin depends on Cropper.js (MIT). Fine as an API-pattern reference. |

**Supporting modules/deps seen:** Aseprite’s `docs/LICENSES.md` lists Allegro 4 (gift-ware), Skia (BSD-3-Clause), Lua (MIT), libpng (libpng/zlib), etc. These are Aseprite’s dependencies, not ours. Do not infer that the whole Aseprite app is MIT from its MIT sub-modules.

---

## 3. Key license traps

1. **“Source available” ≠ open source.** Aseprite is the canonical example: public GitHub source, proprietary EULA, with a handful of MIT modules. Copying from `src/app` would be a violation even though the file is visible.
2. **GPL forks are still GPL.** LibreSprite, Lospec, Xprite and xprite-editor cannot be pasted into an MIT codebase. Reading them to understand behavior is fine; reproducing their expression is not.
3. **Apache-2.0 has notice obligations.** Piskel is reusable in principle, but any reuse must preserve notices and state modifications. The safe default remains independent implementation.
4. **Assets have separate licenses.** Fonts, icons, palettes, example sprites and UI themes may not be covered by the repo’s code license. None were copied. The product should ship its own assets or clearly licensed ones (e.g. OFL fonts) with an inventory.
5. **SDK docs are not code licenses.** Pintura is commercial; Photopea is a proprietary service. Their API shapes can inspire our API, but their code/assets/terms cannot be imported.
6. **File-format specifications are not code.** Implementing a reader/writer for `.aseprite`, PNG, GIF, etc. from public specifications is normal; copying an implementation (especially GPL/EULA code) is not.

---

## 4. Rules for this repo

- **No third-party code, snippets, shaders, CSS, icons, fonts or palettes** from `research-cache/` into `src/`, `packages/`, `docs/` examples, or tests.
- Implement algorithms from **public descriptions** (Bresenham, midpoint ellipse, scanline flood fill, PNG/zlib specs), not from memorized third-party source.
- Keep `research-cache/` git-ignored (already configured in `.gitignore`).
- Add a CI license gate for runtime dependencies; allowlist MIT/Apache-2.0/BSD-2/BSD-3/ISC/0BSD; flag GPL/AGPL/SSPL/commercial.
- Maintain an asset manifest (`docs/research` or `LICENSES/`) for fonts, icons, palettes and sample art.
- If a future decision is made to reuse an MIT/BSD/Apache component, record the exact upstream commit, license text, copyright notice, and modifications in `THIRD_PARTY_NOTICES.md`.

---

## 5. Conclusion

All eleven cloned projects were used strictly as **research inputs**. The only permissively licensed projects that could legally be reused with notices are Pixelorama (MIT), Piskel (Apache-2.0), Poxi (BSD-2), pixel-art-react (MIT), Filerobot (MIT), TUI (MIT) and Uppy (MIT). Aseprite (apart from its MIT document, file and render libraries, now ported for Aseprite file support), LibreSprite, Lospec, Xprite and xprite-editor are **not** reusable in an MIT product. Pintura and Photopea are proprietary.

**We incorporate no third-party code.** The product will be an independent, clean-room implementation under MIT.

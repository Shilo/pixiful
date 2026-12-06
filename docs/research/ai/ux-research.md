# AI in Pixiful: how real editors surface generation, and where it should live

Status: research, 2026-12-06. Written to challenge the recommendation on the board card **Add an AI prompt surface to the editor** (`PVTI_lAHOAAg2ds4BudqSzhOpu8g`). Related cards: *Let the host choose the AI provider* and *Publish the AI provider notice before the first request*.

Owner constraints in force for v1: **bring-your-own-key only** (no Pixiful service, ever), providers **PixelLab, OpenAI and Google Gemini**, and **one surface that looks the same for every provider**, with provider/model choice that feels like Photoshop's partner-model picker rather than separate features.

Sources are linked inline. Adobe's helpx pages refused automated fetches (HTTP 403), so Adobe facts come from Adobe's blog, Adobe Community threads, and press coverage. Where a fact rests on one secondary source, the text says so. Version numbers and model names change monthly; treat them as a snapshot.

---

## 1. Summary

1. **There is no industry "right answer" among mode, tool, or panel. All three ship.** Photoshop has a contextual bar *and* an Edit menu command *and*, since August 2026, an optional **AI Assisted Editor mode** ([9to5Mac](https://9to5mac.com/2026/08/27/adobe-photoshop-adds-optional-ai-assisted-editor-mode-for-fully-prompt-based-image-editing/), [Computerworld](https://www.computerworld.com/?p=4214985)). Affinity has a dedicated **Generative Fill Tool** plus a context-toolbar button ([Affinity help](https://www.affinity.studio/help/tools-tools-generative-fill/)). Photopea's Magic Replace sits **among the selection tools** ([Packt book on Photopea](https://packtpub.com/en-br/product/unlock-your-creativity-with-photopea-9781801816649/chapter/chapter-5-understanding-selection-fundamentals-6/section/making-selections-ch06lvl1sec30)). Paint puts AI under a **Copilot toolbar menu** and also as a **mode of the eraser** ([Windows Insider blog](https://blogs.windows.com/windows-insider/2025/05/22/paint-snipping-tool-and-notepad-updates-with-new-features-begin-rolling-out-to-windows-insiders/), [Microsoft Support](https://support.microsoft.com/en-us/windows/use-cocreator-in-paint-53857513-e36c-472d-8d4a-adbcd14b2e54)). The card's "no tool rail, no mode" rule is defensible for Pixiful, but it is a choice, not a finding.
2. **What *is* universal:** AI is **scoped by something the user already made** (a selection, a layer, the canvas), the **prompt appears next to that object**, results arrive as **candidates that preview in place**, and the kept result becomes a **new, removable layer** (Photoshop generative layer, Krita "Apply" → new layer, Affinity masked layer, Figma hover-to-preview, Paint "Keep").
3. **What users fight is chrome they did not ask for.** The loudest complaints are about AI entry points that float near the work, can't be hidden, or reappear: Figma's on-canvas agent icon ([forum](https://forum.figma.com/share-your-feedback-26/the-icon-for-the-new-figma-agent-is-in-the-worst-spot-54260), [forum](https://forum.figma.com/report-a-problem-6/disable-ai-sparkle-icon-show-agents-on-canvas-setting-has-been-removed-55531)), Illustrator's blue Gen AI toolbar button ([Adobe Community](https://community.adobe.com/questions-652/can-you-hide-the-gen-ai-button-in-the-toolbar-818053)), Photoshop's wandering contextual task bar ([Adobe Community](https://community.adobe.com/feature-requests-713/generate-fill-toolbar-location-is-irritating-654965)), and Canva shipping a global "turn generative AI off" switch after pushback ([TechRadar](https://techradar.com/ai-platforms-assistants/the-choice-should-always-be-yours-tired-of-seeing-ai-slop-on-canva-you-can-now-turn-most-of-it-off-with-one-simple-switch-but-some-might-still-slip-through)). The second loudest is **opaque cost** (Photoshop credits, partner-model surcharges).
4. **Pixel-art tools are the cautionary tale for scope creep.** PixelLab's own docs list ~50 separate tools across Create / Edit / Rotate / Animate / Map / Inpaint / Reduce colors ([PixelLab docs](https://www.pixellab.ai/docs)); a user who tried the Aseprite plugin found it "more work to find out how it works … than drawing it myself" ([Reddit via mirror](https://lr.eu.psf.lt/r/Unity2D/comments/1flm722/generated_suikoden_2_styled_pixel_art/lo78fj1/?context=3)). Aseprite, Pixquare, Pixel Studio, Piskel, LibreSprite and Lospec ship **no** generative AI; Procreate and Clip Studio publicly refused it ([Procreate](https://procreate.com/ai), [Celsys](https://clipstudio.net/en/news/202212/02_01)). Pixiful's audience includes people who will read any visible AI affordance as a statement.
5. **Recommendation in one line:** AI is **an action on the thing you're editing, never a place you go**. When a provider is configured it appears in exactly three spots that already exist (the selection-actions group, the Edit menu, a shortcut), opens a **prompt bar that temporarily takes over the tool-options bar** (a bottom sheet in compact), and returns results as a **floating block** using Pixiful's existing paste/"Done" semantics, committed as one new layer. When no provider is configured, it costs **one menu row** in standalone and **nothing** in embeds unless the host opts in.

---

## 2. Pixiful constraints that decide this

- **Layout** (DESIGN.md, ADR-0008, [workspace-layout](../../design/workspace-layout.md)): vertical tool rail on roomy hosts and bottom dock below ~640 px; tool name and options at top center; **selection actions appear only while a selection exists** (`src/ui/workspace.ts`, selection actions in the options bar); floating block with **Done** / Enter / Esc; Layers and Animate as panels; one main menu with Edit, Drawing, View (Panels submenu), Palette, Help.
- **Principles**: the artwork is the interface; progressive discovery; plain words; a guest in someone else's app (shadow DOM, no globals, **no network** today, host-owned data).
- **Host controller** ([host-controller.md](../../architecture/host-controller.md)): `setPolicy({ tools, capabilities, … })` hides disallowed UI; `setHostTools()` already puts host tools into the native rail; `execute()` with `transaction` gives atomic undo. PixelDoll already calls PixelLab itself.
- **Usage reality**: most users will never configure AI. Embedded users may be on a site whose owner never wanted AI in it.

---

## 3. Product-by-product findings

### 3.1 General image editors

**Adobe Photoshop (desktop 27.x, web, iPhone)**
- **Entry:** a selection summons the **Contextual Task Bar** with Generative Fill; the same command lives in **Edit › Generative Fill**, and the bar can be hidden from **Window › Contextual Task Bar** ([Adobe Community](https://community.adobe.com/feature-requests-713/generate-fill-toolbar-location-is-irritating-654965)). Separate entries: Generate Image, Generative Expand (Crop tool), Remove tool, Harmonize.
- **Model choice:** a **model picker inside the Generative Fill prompt** lists Firefly plus partner models (Gemini "Nano Banana", FLUX Kontext, later FLUX.2 and Gemini 3.x) ([Adobe blog](https://blog.adobe.com/en/publish/2025/09/25/photoshop-beta-expands-generative-fillmore-ai-models-more-possibilities), [Adobe Community announcement](https://community.adobe.com/announcements-710/more-control-smarter-results-powered-by-nano-banana-flux-kontext-adobe-firefly-1546681)). Partner models are "premium" and cost credits per generation; Firefly standard is unlimited on Pro plans ([Adobe generative credits FAQ](https://helpx.adobe.com/firefly/using/generative-credits-faq.html)). Early partner models returned **one** variation versus Firefly's three ([Adobe Community](https://community.adobe.com/questions-700/gemini-2-5-flash-image-nano-banana-and-flux-kontext-pro-models-are-in-photoshop-670268)) — so the variation count already differs per model inside one UI.
- **Results:** a **Generative Layer** with masked content; variations live in the **Properties panel**, with "Generate similar" ([Adobe Community](https://community.adobe.com/questions-712/photoshop-no-longer-creating-three-options-when-using-generative-fill-or-generative-expand-1161579)). Variations survive in the PSD.
- **Assistant and mode:** the **AI Assistant** went from web/mobile public beta (March 2026) to a desktop early beta (June 2026) ([Adobe blog](https://blog.adobe.com/en/publish/2026/03/10/image-editing-just-got-smarter-with-ai-photoshop-firefly), [Adobe Community](https://community.adobe.com/announcements-698/photoshop-desktop-ai-assistant-early-beta-1628556)). In August 2026 Adobe added an optional **AI Assisted Editor** mode: a menu-bar toggle that swaps the full workspace for a prompt-first one; the standard UI was renamed **Pro Editor**; the toggle itself can be hidden in Settings ([9to5Mac](https://9to5mac.com/2026/08/27/adobe-photoshop-adds-optional-ai-assisted-editor-mode-for-fully-prompt-based-image-editing/), [Computerworld](https://www.computerworld.com/?p=4214985), [Engadget](https://www.engadget.com/apps/adobes-new-photoshop-ai-assistant-can-automate-repetitive-tasks-120032017.html)).
- **Small screens:** on iPhone, Generative Fill is offered after confirming a selection and runs in its own **"Gen Fill room"** (a full-screen transient task) ([Adobe help, mobile](https://helpx.adobe.com/photoshop/mobile/edit-images/retouch-images/add-new-objects.html), [Adobe Community bug referencing the room](https://community.adobe.com/bug-reports-711/p-entering-gen-fill-room-tapping-the-prompt-fields-causes-photoshop-on-ios-to-freeze-crash-1615182)).
- **Complaints:** the bar jumps around and covers work, users ask to dock it or pin it ([Adobe Community](https://community.adobe.com/feature-requests-713/generate-fill-toolbar-location-is-irritating-654965)); the bar sometimes **vanishes** ([bug](https://community.adobe.com/bug-reports-711/contextual-task-bar-disappears-after-using-generative-fill-1657160)); the **model picker in the bar showed an empty list** in v27.6 while the menu route worked ([bug](https://community.adobe.com/bug-reports-699/generative-ai-model-picker-is-blank-in-the-contextual-task-bar-v27-6-when-clicking-to-choose-a-model-the-selection-window-opens-but-remains-empty-with-no-available-models-firefly-gemini-partner-models-appearing-in-the-list-1558006)); credit frustration and greyed-out Generate with credits remaining ([thread](https://community.adobe.com/questions-712/adobe-photoshop-frustration-with-ai-generative-credit-system-1656112), [thread](https://community.adobe.com/questions-404/not-unlimited-generations-with-partnermodels-generative-fill-in-ps-1631057)); requests not to be charged for failed generations ([request](https://community.adobe.com/feature-requests-713/urgent-generative-credit-system-needs-improvement-1615089)).

**Affinity Studio (Canva, Oct 2025 →)**
- Free app; Canva AI features (Generative Fill, Expand, Remove Background) require a Canva premium plan ([TidBITS](https://tidbits.com/2025/10/31/canvas-affinity-combines-photo-designer-and-publisher-into-one-free-app/), [MacRumors](https://www.macrumors.com/2025/10/31/canva-relaunches-affinity-free-app/)).
- **Entry:** a dedicated **Generative Fill Tool** (Tools panel) whose dialog has a **Prompt** and a **model pop-up**; "some models don't need a prompt"; the **context toolbar** offers a Generative Fill button for an existing selection; result is a **layer with a mask**; no variations — regenerate instead ([Affinity help](https://www.affinity.studio/help/tools-tools-generative-fill/)). The Canva AI studio button can be removed from the toolbar ([TidBITS](https://tidbits.com/2025/10/31/canvas-affinity-combines-photo-designer-and-publisher-into-one-free-app/)).
- **Complaints:** polarized reception, suspicion that features will move behind the AI paywall ([remio summary](https://www.remio.ai/post/inside-canva-s-affinity-pivot-free-software-ai-subscriptions-and-a-community-on-edge), [Notebookcheck](https://www.notebookcheck.net/Fans-up-in-arms-over-Adobe-alternative-s-mysterious-site-takedown-AI-push-and-subscription-pricing-expected-for-Affinity.1134253.0.html)).

**Canva (Magic Edit, Dream Lab, Canva AI)**
- **Magic Edit:** Edit › Magic Edit, **brush the area** (or "All"), prompt, **four candidates** ([Canva help](https://www.canva.com/help/using-magic-edit/), [MakeUseOf](https://www.makeuseof.com/canva-how-to-use-magic-edit-tool/)).
- **Model choice:** a **Model dropdown in the Canva AI prompt box** (Canva Core vs Canva Brush) ([Canva help](https://www.canva.com/help/switch-between-original-and-brush-canva-ai/)); Dream Lab moved from Leonardo Phoenix to partner models and Canva's own model ([Canva newsroom](https://www.canva.com/newsroom/news/canva-craft/)).
- **Off switch:** Settings › Permissions › "Enable generative AI features" hides most AI across Canva; some AI tools (Background Remover, Magic Grab) stay ([TechRadar](https://techradar.com/ai-platforms-assistants/the-choice-should-always-be-yours-tired-of-seeing-ai-slop-on-canva-you-can-now-turn-most-of-it-off-with-one-simple-switch-but-some-might-still-slip-through)).

**Figma (Design, Draw, Buzz, Make)**
- **Entry:** **Actions menu › Make an image**; **Edit with prompt** in the image's **secondary toolbar**; erase/isolate/expand/remove background/boost resolution in the same **image toolbar** ([Figma help](https://help.figma.com/hc/en-us/articles/24004542669463), [Figma blog](https://www.figma.com/fr-fr/blog/introducing-three-new-tools-for-precise-image-editing-in-figma/), [TechCrunch](https://techcrunch.com/2025/12/10/figma-launches-new-ai-powered-object-removal-and-image-extension)).
- **Scope:** select a layer to fill it, or nothing to create a new image layer.
- **Model picker:** a dropdown **in the prompt box**; choose **2, 4 or 6 images** from one model, or **+** up to three models for one image each, side by side ([Figma help](https://help.figma.com/hc/en-us/articles/24004542669463), [Design Compass](https://designcompass.org/en/2026/11/20/figma-ai-image-model-comparison/)).
- **Preview/commit:** **hover a candidate to preview it in place**, or "Place all on canvas"; ⌘Enter sends.
- **Cost:** shared AI credits; one user reports tools stop **silently** at the limit ([forum](https://forum.figma.com/suggest-a-feature-11/erase-isolate-copy-image-with-figma-ai-53769)).
- **Complaints:** the on-canvas agent icon near selected objects is clicked by accident while resizing; individual users cannot turn all AI off ([forum](https://forum.figma.com/share-your-feedback-26/the-icon-for-the-new-figma-agent-is-in-the-worst-spot-54260)); the preference to hide it disappeared in an update ([forum](https://forum.figma.com/report-a-problem-6/disable-ai-sparkle-icon-show-agents-on-canvas-setting-has-been-removed-55531)); "Hide Make an image" request ([forum](https://forum.figma.com/share-your-feedback-26/hide-make-an-image-feature-54795)); a model vanished from the Edit-with-prompt list ([forum](https://forum.figma.com/ask-the-community-7/edit-with-prompt-ai-model-disappeared-54567)).

**Microsoft Paint**
- **Copilot menu** in the toolbar groups Cocreator, Image Creator, Generative Erase, Remove Background, Sticker generator; features vary by device ([Windows Insider blog](https://blogs.windows.com/windows-insider/2025/05/22/paint-snipping-tool-and-notepad-updates-with-new-features-begin-rolling-out-to-windows-insiders/), [Business Standard](https://www.business-standard.com/technology/tech-news/microsoft-paint-gets-copilot-button-to-streamline-ai-image-editing-details-125020300409_1.html)).
- **Cocreator:** side pane with prompt, style menu, creativity slider; generates live from your sketch. **Generative fill:** selection → pop-up menu → prompt → **arrows to cycle** results → **Keep**. **Generative erase:** a toggle on the Eraser tool, or a selection command ([Microsoft Support](https://support.microsoft.com/en-us/windows/use-cocreator-in-paint-53857513-e36c-472d-8d4a-adbcd14b2e54)). Image Creator spends **one credit per set** ([Microsoft Support](https://support.microsoft.com/en-US/Windows/Ai/Ai-Apps/use-image-creator-in-paint-to-generate-ai-art)). Microsoft account sign-in required.

**Photopea**: Magic Replace grouped with the **selection tools** (secondary source: [Packt](https://packtpub.com/en-br/product/unlock-your-creativity-with-photopea-9781801816649/chapter/chapter-5-understanding-selection-fundamentals-6/section/making-selections-ch06lvl1sec30)); credit-metered, premium, "area too big" refusal; ad-for-a-credit fallback (secondary: [Atlas Cloud blog](https://www.atlascloud.ai/blog/photopea-alternative)). Treat details as unverified.

**Krita AI Diffusion (Acly / Interstice)**
- **Entry:** a **docker** (Settings › Dockers › AI Image Generation) that appears with a new document; a workspace toggle switches Generate / Upscale / Live / Graph / Animation ([Interstice docs](https://interstice-docs.pages.dev/basics)).
- **Scope:** no selection = whole canvas new image; a selection limits it; the **main button renames itself** (Generate → Fill at 100% strength, Refine below 100%) with a dropdown for other fills ([Interstice docs](https://interstice-docs.pages.dev/basics)).
- **Results:** preview on canvas first; a **history** of thumbnails; **Apply** or double-click adds a **new layer on top**. A **job queue** lets you **queue and cancel while you keep painting** ([README](https://github.com/Acly/krita-ai-diffusion)); cancel was later narrowed to the current document ([v1.43.0](https://newreleases.io/project/github/Acly/krita-ai-diffusion/release/v1.43.0)). Shift+Enter generates.
- **Lesson:** the best-designed open-source precedent puts AI in **one panel with an adaptive verb**, not a row of verbs.

**GIMP**: nothing native; Intel's OpenVINO plugins add a **Layer › OpenVINO-AI-Plugins** submenu with separate dialogs ([GitHub](https://github.com/locoderr/openvino-ai-plugins-gimp)).
**Clip Studio Paint**: announced an "Image Generator palette" (Nov 29, 2022) and withdrew it three days later after artist backlash ([announcement](https://www.clipstudio.net/en/news/202211/29_01/), [withdrawal](https://clipstudio.net/en/news/202212/02_01)).
**Procreate**: "No generative AI" commitment ([procreate.com/ai](https://procreate.com/ai), [TechCrunch](https://techcrunch.com/2024/08/19/procreate-takes-a-stand-against-generative-ai-vows-to-never-incorporate-the-tech-into-its-products/)).
**Pixelmator Pro**: ML Super Resolution, ML Enhance, Denoise — assistive ML exposed as ordinary commands, no prompt surface ([Apple](https://www.apple.com/ca/pixelmator-pro/)).

### 3.2 Generator-first canvases

- **Krea:** model picker is the **model name at the bottom-left above the prompt**; each entry shows a one-line strength, **speed (bolts), quality (diamonds) and compute cost**; an **Auto** option first; "not every setting is available for every model"; 2–4 images per run depending on model ([Krea docs](https://www.krea.ai/docs/image-generation)).
- **Leonardo Canvas / Realtime Canvas:** inpaint/outpaint/masking in one canvas; token cost varies by model, size and batch ([Leonardo FAQ](https://leonardo.ai/faq), [token usage](https://intercom.help/leonardo-ai/en/articles/8044033-token-usage)).
- **Midjourney editor:** Smart Select / Erase brush makes a mask, then a prompt; **Layers** panel; **Retexture** tab for whole-image restyle ([Midjourney docs](https://docs.midjourney.com/docs/the-web-editor)).
- **Scenario:** Retouch/Canvas with **model picker top-left**, brush/lasso/smart-select masks, pick a variant to keep; **Pixelate** is a separate tool; **Live** is a switchable sketch mode ([Scenario help](https://help.scenario.com/articles/2815682247-canvas-retouching-workflows)).
- **tldraw:** "Make Real" is **one button acting on the current selection** ([make-real-starter](https://github.com/tldraw/make-real-starter)); the Agent starter kit is a **right-hand chat panel** with multiple providers behind one interface ([tldraw](https://tldraw.dev/starter-kits/agent)).

### 3.3 Pixel-art specific

- **PixelLab (Aseprite extension, Pixelorama-in-browser, web creators):** a separate **"PixelLab window"** (Edit › PixelLab › Open plugin, Ctrl+Space+P) with a tool list ([install](https://www.pixellab.ai/docs/installation), [getting started](https://www.pixellab.ai/docs/getting-started)). **Inpaint adds an "Inpainting" layer** you paint black to mark what may change; size bounded by area (min 32×32, max 140²–200² by tier) ([inpaint](https://pixellab.ai/docs/tools/inpaint)). **Output method** per tool: *New layer with changes*, *Modify current layer*, *New frame*; "Paint in selection"; seed only with advanced options ([general options](https://www.pixellab.ai/docs/options/general)). ~50 tools, many with "(old)", "(new)", "(Pro)" suffixes ([docs index](https://www.pixellab.ai/docs)). PixelLab's own interface chooser labels the Simple Creator "Limited tools · Mobile support" and the editors "Advanced tools", desktop only ([select interface](https://pixellab.ai/select-interface)).
- **Retro Diffusion (Aseprite extension + web app):** menu commands under **Sprite › Text to Image / Image to Image**; one dialog with prompt, negative, style presets, size, quality, **Generations** count, model (default "pixel art" auto-picks by size), modifiers, **automatic color reduction**, seed, tiling. **A selection pre-sets width/height**; image-to-image needs a selection; inpaint opens a mask menu. Output as **frames on a new layer, a layer per image, or a grid**; optional live preview with a slider across the batch ([Retro Diffusion GitBook](https://astropulse.gitbook.io/retro-diffusion/aseprite-extension/retro-diffusion-scripts/generation-menus)). Web app is credit-based; API exposes a credits endpoint ([api-examples](https://github.com/Retro-Diffusion/api-examples)).
- **Aseprite:** no generative AI; a forum reply says none is planned ([community](https://community.aseprite.org/t/features-ai-generator/18950)); not an official statement.
- **Pixelorama:** no native AI; extension system under Edit › Preferences › Extensions ([docs](https://Orama-Interactive.github.io/Pixelorama-Docs/extension_system/extension_basics)); PixelLab ships a fork-hosted integration.
- **Pixquare, Pixel Studio, Piskel, LibreSprite, Lospec editor:** no AI features in listings ([Pixquare](https://apps.apple.com/us/app/id1659428179), [Pixel Studio](https://play.google.com/store/apps/details?id=com.PixelStudio)). itch.io carries a **"no-ai" tag** used heavily by Aseprite and pixel-art tools ([itch.io](https://itch.io/tools/tag-no-ai/tag-pixel-art)) — provenance matters to this community.
- **Sprite generators (Ludo.ai, God Mode AI, Rosebud, Sprite AI-style apps):** generator-first web apps — upload/describe a character, pick from preset actions (walk, attack, 8-direction), export sheets ([Ludo](https://ludo.ai/tools/sprite-animation), [God Mode on Product Hunt](https://www.producthunt.com/products/god-mode-ai/launches), [Rosebud](https://www.rosebud.ai/sprites-animation)). Their UIs are wizards, not editors; nothing to borrow for an editor's chrome except "pick an action from a short list" for animation.

---

## 4. Comparison table

| Product | Entry point | Scope | Prompt lives | Variations | Commit | Model choice | Cost shown | Small screen |
|---|---|---|---|---|---|---|---|---|
| Photoshop | Selection → contextual bar; Edit menu; optional AI mode | Selection | Contextual bar | 3 (Firefly), 1 (some partners) | Generative layer, variations in Properties | Picker in the prompt | Credits per model; premium flag | iPhone: transient "room" |
| Affinity Studio | Generative Fill **tool**; context-toolbar button | Selection | Tool dialog | None (regenerate) | Masked layer | Model pop-up in dialog | Canva plan gate | iPad build |
| Canva | Edit › Magic Edit; AI prompt box | Brushed area or all | Side panel | 4 | Replaces in image | Model dropdown | Plan gate | Native apps |
| Figma | Actions menu; image toolbar | Selected layer or none | Inline prompt box | 2/4/6, or 1 per model ×3 | Hover preview, place | Picker in prompt, multi-model | Shared credits | n/a |
| Paint | Copilot menu; selection pop-up; eraser toggle | Selection or canvas | Pop-up / side pane | Cycle with arrows | Keep | None | Credits (Image Creator) | Desktop only |
| Photopea | Selection-tool slot | Selection | Tool bar | ? | ? | None | Credits, ads | Web |
| Krita AI | Docker + workspaces | Selection or canvas; adaptive verb | Docker | Batch + history | Apply → new layer | Style/model presets | Local or cloud | Desktop |
| Krea | Prompt bar | Canvas/image | Bottom prompt | 2–4 by model | Results rows | Picker with speed/quality/cost | Compute units in picker | Web |
| PixelLab (Aseprite) | Plugin window, ~50 tools | Generation box, inpainting layer, selection | Plugin window | Per tool | New layer / modify / new frame | Is the tool list | Account credits | Simple Creator on mobile |
| Retro Diffusion | Sprite menu dialog | Selection sets size | Dialog | "Generations" count | Layer per image / frames / grid | Model dropdown | Credits (web) | Desktop |
| Aseprite, Pixquare, Pixel Studio, Piskel, Procreate, CSP | None | — | — | — | — | — | — | — |

---

## 5. Multi-provider pickers, BYOK keys, capabilities and cost

### 5.1 How the picker is presented

- **Inside the prompt, as a compact chip that opens a list.** Photoshop (model picker icon in the Generative Fill prompt), Figma (dropdown in the prompt box), Krea (model name at bottom-left above the prompt), Canva (Model dropdown in the prompt box), Affinity (model pop-up in the tool dialog). **No product puts providers in separate menus or separate tools.** PixelLab is the counterexample — its "models" are its tool list — and it is the hardest to learn.
- **Rows carry decision data, not specs.** Krea shows one-line strength + speed + quality + cost per model and leads with **Auto** ([Krea](https://www.krea.ai/docs/image-generation)). Photoshop marks partner models as premium with credit costs ([Adobe Community](https://community.adobe.com/announcements-710/more-control-smarter-results-powered-by-nano-banana-flux-kontext-adobe-firefly-1546681)). Figma lets you add models side by side for comparison ([Figma help](https://help.figma.com/hc/en-us/articles/24004542669463)).
- **The picker is a failure point.** Photoshop's in-bar picker came up empty for some users while the menu route worked ([bug](https://community.adobe.com/bug-reports-699/generative-ai-model-picker-is-blank-in-the-contextual-task-bar-v27-6-when-clicking-to-choose-a-model-the-selection-window-opens-but-remains-empty-with-no-available-models-firefly-gemini-partner-models-appearing-in-the-list-1558006)); Figma models disappeared between releases ([forum](https://forum.figma.com/ask-the-community-7/edit-with-prompt-ai-model-disappeared-54567)). With BYOK, models also disappear because a key lacks access (see Cursor's undocumented "model does not support custom API keys" failures, [forum](https://forum.cursor.com/t/model-picker-offers-models-that-always-fail-with-this-model-does-not-support-custom-api-keys-the-catalog-ships-no-flag-for-it/172814)). The picker must explain an empty or shrunken list.

### 5.2 How BYOK clients handle keys

- **Raycast:** Settings › AI › Models & Providers › API Keys; **one key per provider**; paste → **Verify** (checked against the provider before saving) → Save; per-key **enable toggle** without deleting; **"Manage in [Provider] Console"** link; models running on your key show a **small key icon** in the picker; billed to your provider account at their rates — "monitor your provider's console" ([Raycast manual](https://manual.raycast.com/ai/bring-your-own-keys)).
- **TypingMind:** Models sidebar → gear next to a provider → key → **enable the models you want**; custom endpoints for anything else ([TypingMind docs](https://docs.typingmind.com/manage-and-connect-ai-models/set-up-api-keys)).
- **Open WebUI:** image generation is a **separate "Images" engine setting** (OpenAI / Gemini / …) from chat connections, with per-engine model list and a model-specific endpoint pitfall for Gemini ([Open WebUI, Gemini](https://docs.openwebui.com/features/image-generation-and-editing/gemini), [OpenAI](https://docs.openwebui.com/features/image-generation-and-editing/openai)). Lesson: per-provider quirks belong in the adapter, not in user settings.
- **LobeChat / LobeHub:** per-provider key, endpoint, enabled-model list, and a **client-side request** option; models carry **ability flags** (vision, function calling, reasoning, image output…) that drive UI ([model list docs](https://lobehub.com/docs/self-hosting/advanced/model-list), [key-leak Q&A](https://www.github.com/lobehub/lobe-chat/discussions/561)). Its URL-import of keys is explicitly unvalidated and unencrypted ([settings URL share](https://lobehub.com/docs/self-hosting/advanced/settings-url-share)) — an anti-pattern for Pixiful.
- **T3 Chat:** public documentation of its BYOK flow is thin ([FAQ](https://t3.chat/faq)); no claims made here.

### 5.3 Capability differences (the v1 three)

| Capability | PixelLab | OpenAI GPT Image | Google Gemini image ("Nano Banana") | What Pixiful can do itself |
|---|---|---|---|---|
| Native pixel grid and palette | Yes (pixel-art models, target palette) ([inpaint options](https://pixellab.ai/docs/tools/inpaint)) | No | No | Downscale to doc size + palette quantize |
| Limit change to a region | Inpainting layer / paint in selection | `mask` on edit (users report masks sometimes ignored, [forum](https://community.openai.com/t/dall-e-gpt-image-1-edits-entire-image-instead-of-only-masked-area/1271182)) | Prompt-based editing; no mask parameter found in docs ([Gemini docs](https://ai.google.dev/gemini-api/docs/image-generation)) | Composite result **through the selection** client-side |
| Transparent background | Option ([general options](https://www.pixellab.ai/docs/options/general)) | `background: transparent` ([API ref](https://developers.openai.com/api/reference/resources/images/methods/edit)) | Not documented; verify | Key out a flat background (lossy) |
| Several results per call | Tool-dependent | `n` | One per call (typical); verify | Run N calls; show them as they land |
| Animation / frames | Animate-with-text, skeleton, interpolation | No | No | Hide verb |
| Size limits | Tool-specific (e.g., inpaint area 32²–200²) | Fixed output sizes | Fixed output sizes/aspects | Crop/scale to scope |
| Watermark | — | — | SynthID on all images ([Gemini docs](https://ai.google.dev/gemini-api/docs/image-generation)) | Disclose in provider notice |

Model names churn (GPT Image 1 was retired October 2026 per [OpenAI's reference](https://developers.openai.com/api/reference/resources/images/methods/edit)). **Pixiful must read a model catalog from each adapter, not hard-code names.**

**How products show unsupported capabilities:** Krea and Affinity hide or vary settings per model ("not every setting is available", "some models don't need a prompt"); Photoshop varies variation count silently; Raycast/Cursor let unsupported combinations fail at send time (complained about). Nobody does this well. Recommendation in §8.6.

### 5.4 Cost under BYOK

Credits UIs (Adobe, Krea, Figma, Leonardo, Paint) all show a **balance in the vendor's currency**. BYOK clients (Raycast) instead say **"billed to your provider account"** and link to the provider console. With BYOK, Pixiful has no balance to show for OpenAI or Gemini; PixelLab and Retro Diffusion expose balance endpoints. Two rules from the complaints: **show cost before the click** (Krea puts it in the picker row) and **never silently stop** (Figma). Variation count is a cost multiplier — a "4 variations" default quadruples a BYOK bill.

---

## 6. Anti-patterns (with the evidence)

1. **Persistent AI chrome near the work** — Figma agent icon on selected objects, Illustrator's blue Gen AI button, Photoshop's floating bar. Users want it gone or docked; the hide settings regress.
2. **AI that cannot be turned off** — Figma: individual users cannot disable all AI; Canva had to add a global switch.
3. **A tool per model or per endpoint** — PixelLab's ~50 tools with "(old)/(new)/(Pro)" suffixes.
4. **Separate dialogs outside the host editor's idiom** — PixelLab/Retro Diffusion/GIMP plugins: forms with seeds, guidance weights and LoRA strengths up front.
5. **Silent cost or silent failure** — Figma stops at credit limit silently; Photoshop greys out Generate with credits remaining; Cursor's picker offers models that always fail with custom keys.
6. **Global modes that hide the drawing tools** — Photoshop's AI Assisted Editor is the steelman, but it targets people who don't want Photoshop's tools; Pixiful's users are there to draw.
7. **Discoverability bought with a sparkle** — the sparkle icon has become a lightning rod (Figma threads), and in the pixel community a visible AI badge reads as a stance.
8. **Unvalidated key import** (LobeChat URL import).

## 7. Recurring good patterns

1. **Scope from existing state**: selection → region; selected layer → that layer; nothing → whole canvas (Figma, Krita, Photoshop, Retro Diffusion sets size from selection).
2. **One adaptive verb** instead of verb chips (Krita's Generate → Fill → Refine; Photoshop's "Generate" with empty prompt = remove).
3. **Prompt next to the object** (contextual bar, inline prompt box, selection pop-up).
4. **Candidates preview in place** (Figma hover, Krita preview, Paint arrows), **commit = Keep/Apply**, result is a **separate layer** you can mask/delete.
5. **Model chip inside the prompt**, with Auto and cost/speed hints.
6. **Non-blocking jobs with cancel** (Krita queue).
7. **A single global off switch** (Canva) and per-element hide (Photoshop bar, Illustrator button).
8. **Compact = transient full-width task** (Photoshop iPhone "room"), not a shrunken desktop panel.

---

## 8. Recommendation for Pixiful

### 8.1 Evaluating the six shapes

| Shape | Steelman | Why not as the primary entry (for Pixiful) |
|---|---|---|
| **AI mode** (app-wide toggle) | Adobe shipped exactly this in 2026; a mode makes the trade explicit, gives the prompt a big home, and lets non-AI users never see it (the toggle can be hidden). Good for "make me a sprite" newcomers. | Pixiful has ~7 tools; there is no complexity to hide. A mode splits the product into two editors to test, document and embed; it hides the pencil exactly when the user needs to fix the AI's pixels. Adobe's mode exists because Photoshop is intimidating — Pixiful's isn't. Reconsider only if a "Create from prompt" new-document flow tests well with beginners (that's a **New document** option, not a mode). |
| **Tool-rail tool** | Affinity ships a Generative Fill **tool**; Photopea places Magic Replace beside the lassos; Paint makes Generative Erase an eraser mode. A tool is the most discoverable shape, has a shortcut slot, and its "drag a region, then prompt" gesture is natural for inpainting. Pixiful already supports host tools in the rail. | Pixiful's Select tool already makes regions; an AI tool would duplicate it and hide AI behind a tool switch. It costs permanent rail space for an optional, paid, sometimes unconfigured feature — the opposite of "~zero chrome when off". **Keep it available to hosts via `setHostTools`** (PixelDoll could add "Generate" there if its users want it). |
| **Contextual bar** | Proven (Photoshop, Paint pop-up, Figma image toolbar); prompt sits at the work; appears only with a selection. | Floating bars that follow the selection are Photoshop's #1 complaint. Pixiful already has a **fixed** contextual surface (selection actions in the options bar) — use that instead of a floating one. **Adopted, in Pixiful's fixed form.** |
| **Panel / docker** | Krita's docker is the most capable design: history, queue, adaptive verb. Good for long iterative sessions. | A side panel steals the canvas share Pixiful fights for, and in a 280×280 embed there is no room. Keep history inside the prompt bar's result strip instead; offer no AI panel in v1. |
| **Dialog** | Simple to build; Retro Diffusion/PixelLab/GIMP all do it; modal = clear cancellation. | Modal dialogs cover the canvas you're trying to preview into, and Pixiful's principle 5 forbids confirmation dialogs. Use a dialog only for **key setup** and the **provider notice**. |
| **Chat** | Photoshop AI Assistant, Figma agents, tldraw agent kit: multi-step edits, chores (rename layers, set frame timings). | Different capability (tool-calling text model), different provider class, and the most-complained-about chrome. Agree with the card: separate future card, not v1. |

### 8.2 Entry points

**When AI is off (no provider, no host provider):**
- **Standalone:** **one row** in the main menu's **Edit** group: "Generate with AI…" which opens setup (§8.7). No toolbar button, no badge, no selection action, no first-run promo. Add **View › Show AI features** (default on in standalone, so the one row is discoverable; turning it off removes the row and shortcut, mirroring Canva's switch).
- **Embedded:** **nothing**, unless the host enables an `ai` capability in policy. A host page is someone else's product; asking its users to paste API keys into an embedded widget is a trust problem Pixiful should not create by default.

**When a provider is configured (or supplied by the host):**
1. **Selection actions**: a **Generate** action (icon + label "Generate…") joins Flip / Rotate / Crop / Erase in the options bar while a selection exists. This is the Photoshop/Paint/Figma convergence, in Pixiful's existing fixed location — nothing new floats.
2. **Edit menu**: "Generate…" with the shortcut. Works with no selection (whole layer or new image).
3. **Animate panel frame actions**: "Generate frames…" only when the provider can animate (PixelLab). Verbs live with their objects, not as chips.
4. **Shortcut**: one opener. **Do not use ⇧⌘A**: Chrome on macOS binds it to tab search, and Illustrator/GIMP users know ⇧Ctrl+A as Deselect/Select None. Audit candidates (e.g., ⌘/ / Ctrl+/ as Figma uses for actions, or a free single letter) against browser-reserved keys and Pixiful's map. Inside the bar: **⌘/Ctrl+Enter** to generate (Figma), Esc to close, Enter on a candidate = Keep.

No rail tool, no document-bar button, no "appears after first success" logic (chrome that appears based on hidden history is unpredictable and violates "explain refusals" in reverse).

### 8.3 The prompt bar (desktop)

Opening Generate **swaps the top-center options bar into a prompt bar** (the card's "collapses back into the tool-options bar" idea, which I agree with). Anatomy, left to right:

`[Scope chip: Selection 16×16 ▾] [ prompt field ……………………… ] [Model chip: PixelLab ▾] [Generate]  ×`

- **Scope chip** shows what will change, inferred: *Selection W×H* → *Layer "Body"* → *New layer, 64×64* (nothing selected / empty layer) → *Frame 3*. The menu lets you override (e.g., selection → "Whole layer"). The selection marquee stays visible on canvas; non-scope pixels dim slightly while the bar is open.
- **No verb chips.** The verb is implied by scope + prompt (Krita/Photoshop): new layer + prompt = create; selection + prompt = change; selection + empty prompt = **Clean up / remove** (the Generate button relabels to say so, as Krita's does). Extra one-shot actions supported by the active model (*Remove background*, *Convert to pixel art*) sit in the **scope chip's menu** under "Other actions", not in a chip row.
- **Model chip** = the partner-model picker (§8.6).
- **Advanced** (seed, guidance, negative prompt, palette lock) behind one "Options" disclosure, closed by default; never seeds up front.
- Width: the bar uses the top-center lane; at 700–1099 px it drops the model label to an icon chip.

### 8.4 Results, preview and commit

- **Variations: incremental, not "4 up front".** Default **1 result per run** for paid general models, **provider default** for PixelLab when multiple images cost the same as one. A **"Try another"** button adds a result. Show a **strip of up to 6 thumbnails** that replaces the prompt field while results exist (prompt stays editable via a "Edit prompt" affordance). Reasons: BYOK cost multiplies with count; Gemini-class models return one per call; 5–60 s per PixelLab job means four-up blocks for minutes.
- **Preview on canvas as a floating block**, reusing Pixiful's paste semantics: the selected candidate floats over the scope, pixel-exact, can be **nudged with arrows**, and shows the existing **Done** button and "Enter to place · Esc to cancel" hint. Hovering/arrowing through thumbnails swaps the floating content (Figma hover preview, Paint arrows).
- **Commit = Done**: one undo step that adds **a new layer above the target**, named "Generated: ‹first words of prompt›", clipped to the selection if there was one. Optional "Replace in layer" in the Done split-menu for users who want PixelLab's *Modify current layer*. Undo removes the layer and returns to the candidate strip (candidates are kept for the session).
- **Pixel fidelity is part of the result, not a hidden step**: for non-pixel models, Pixiful downsamples to scope size and **snaps to the document palette**; the thumbnail strip shows the snapped result, and a one-tap toggle "Palette: Document ▾ / Keep new colors" sits on the strip. (PixelLab returns native pixels and skips this.)
- **Provenance**: store prompt, provider and model on the layer in the project file; show it in the layer's details. The pixel-art community tags AI use ("no-ai" on itch.io); honest provenance is a feature, not a liability.

### 8.5 Progress, cancel, failure

- Generation is a **background job**: the bar shows a determinate-or-indeterminate bar with **elapsed seconds** and **Stop**. The user may close the bar and keep drawing (Krita's queue); scope pixels are **snapshotted at submit**.
- When results arrive with the bar closed, a toast "2 results ready · Show" reopens the bar. If the document changed under the scope, results still land as a new layer (never overwrite).
- **Stop** says what it can't guarantee: "Stopped. Your provider may still bill for this request."
- Errors in plain words with a next step: invalid key → "OpenAI rejected the key. Check it in AI settings"; quota → "Your OpenAI account is out of credit"; size → "PixelLab can change at most about 200×200 pixels at once. Select a smaller area." Never silently disable Generate.
- One concurrent job per document in v1 (queueing is future work).

### 8.6 Provider and model picker (same surface for every provider)

- **One chip in the prompt bar**, labeled with the model's friendly name (e.g., "PixelLab · Pixel art", "OpenAI · GPT Image", "Gemini · Nano Banana"), opening a list grouped by provider. Unconfigured providers show **"Add key…"** instead of models (Raycast's key-icon idea inverted: you see what's possible and what's missing).
- **Each row: name, one-line strength, and 3 small facts**: *Pixel-native* or *Converted to pixels*; *Edits a selection* (native or "outside the selection is restored"); *Est. cost* where knowable ("≈ $0.04 per image, billed by OpenAI" from a maintained table, or "Uses PixelLab credits"). No speed/quality emoji ratings — they go stale.
- **Capability gaps are normalized first, explained second.** Pixiful emulates what it can (clip to selection, downscale + palette snap, background key-out) so the bar never changes shape. If a scope needs something the model truly cannot do (e.g., *Generate frames* with OpenAI), the action is **absent** from that object's actions and the scope menu says why in one line ("Animation needs PixelLab"), with a "Switch model" link. The Generate button never greys out without a reason.
- **Model choice is remembered per browser** (standalone) and can be fixed by the host. An **Auto** entry is tempting (Krea) but premature with three providers and BYOK cost differences; skip in v1.

### 8.7 Keys and settings (standalone)

- **Where:** the model chip's "Add key…" and Edit › Generate with AI… open one **"AI providers" dialog** (the only modal): a row per provider with status (*Not set*, *Verified*, *Rejected*), **Paste key → Verify → Save**, **Off** toggle without deleting, **Remove**, and **"Get a key"** linking to the provider console (Raycast pattern).
- **Copy states the BYOK facts plainly**: the key stays in this browser; requests go **directly** from the browser to the provider; the provider bills you; Pixiful has no server. (This belongs with the *provider notice* card.) Offer "Remember on this device" (default) vs "This session only".
- Never accept keys via URL parameters (LobeChat anti-pattern) or `postMessage` from untrusted origins.

### 8.8 Host apps (PixelDoll and others)

- **Policy:** `capabilities.ai` default **false** in embeds, **true** in the standalone app.
- **Host-supplied provider:** the host registers an adapter (its own server or key) with a display name and catalog. Pixiful then shows the **same prompt bar**, the model chip reads "PixelLab · via PixelDoll", and **all key UI is hidden**. The host may lock the model, restrict actions (e.g., PixelDoll allows *Generate frames* and *Change selection* only), supply a **cost label** ("Uses 1 PixelDoll credit"), and receive the commit as a normal history step/event so it can persist provenance.
- **Host tools:** a host that prefers a rail entry uses `setHostTools` to add a "Generate" tool that calls the same surface; Pixiful's own rail stays AI-free.
- **Never mix** host and user keys in one embed session: if a host supplies a provider, user BYOK is unavailable there.

### 8.9 Compact embed (down to 280×280)

- Entry: the same **selection action** (in the compact options row) and Edit menu item.
- The prompt bar becomes a **bottom sheet that replaces the dock** while open (the Photoshop iPhone "room" pattern, but nonmodal over the canvas): row 1 = scope chip · model chip · ×; row 2 = prompt + Generate (44 px targets on coarse pointers). ~100 px tall leaves ~180 px of canvas at 280×280; the floating preview stays visible above.
- Results replace row 2 with a horizontally scrolling thumbnail strip + **Done**. Options disclosure is hidden at this size (defaults only).
- On-screen keyboards will cover most of a 280-px host; the sheet should **collapse to the prompt row** while the field is focused and restore on blur. Verify on a real phone ("Needs device").

### 8.10 Where I disagree with the card

| Card says | Disagreement | Change |
|---|---|---|
| Open via **Panels → AI…** | Panels toggles persistent panels; AI here is an action, and Panels is a submenu of View. Users look for actions in Edit or on the selection. | Edit › Generate…, selection action, frame action. |
| **⇧⌘A** | Collides with Chrome macOS tab search and with Deselect in Illustrator/GIMP muscle memory. | Audit; pick a non-conflicting key. |
| AI button **appears in the document bar after first success** | Chrome that appears based on invisible history is unpredictable; it also adds a permanent button the card says to avoid. | No document-bar button; rely on selection action + menu. Test discoverability before adding anything. |
| **Verb chips** (Create · Edit · Inpaint · Animate · Pixelate · Clean up) | A six-chip row is a toolbar inside the sheet — PixelLab's tool-list problem in miniature, and the labels are jargon (Inpaint) against "plain words". | One adaptive Generate button (Krita), scope chip menu for extra actions, frame-level "Generate frames". |
| **4 variations** | BYOK cost ×4, Gemini-class models return one per call, PixelLab jobs take up to a minute. | 1 by default, "Try another" to add, provider default where free. |
| **"Never in the tool rail", "no AI mode"** as research conclusions | The research shows tools (Affinity, Photopea) and modes (Photoshop 2026) are real and shipping. | Keep both out of Pixiful's own UI for product reasons (§8.1); allow hosts a rail tool. |
| Empty state "AI is off · Add a provider key" | Agree in standalone, but showing it in embeds would advertise AI and key entry in hosts that never chose it. | Embeds: nothing unless the host opts in. Standalone: one Edit-menu row plus a "Show AI features" switch. |
| Commit as new palette-snapped layer | Agree; add the floating-block preview, provenance, and visible palette-snap toggle. | §8.4. |
| Sheet collapses into tool-options bar | Agree. | Bottom sheet in compact (§8.9). |

### 8.11 Open questions and how to settle them

1. **Discoverability of a menu + selection-action entry.** Five first-time users, task "use AI to add a hat": measure time to find Generate with a selection and without one. If they fail without a selection, add an empty-canvas hint in the New-document flow, not a permanent button.
2. **Is a global "Show AI features" off switch needed in standalone at launch?** Cheap; recommend yes.
3. **PixelLab CORS and browser-direct calls**: architecture must confirm all three providers accept browser requests with a user key; otherwise BYOK-standalone is blocked for that provider.
4. **Gemini mask/transparency and OpenAI mask reliability**: verify against current APIs; the emulation layer (§8.6) covers gaps either way.
5. **Cost table maintenance**: a price label that goes stale is worse than none; consider "Billed by OpenAI" without numbers until a maintained source exists.
6. **Shortcut choice**: run the audit.

---

## 9. Evidence limits

- Adobe helpx pages blocked automated fetches; Photoshop details are from Adobe blog/community posts and press. Variation counts per partner model are from a 2025 beta post.
- Photopea Magic Replace placement comes from a book listing and a competitor blog.
- No PixelLab UI screenshots were reviewed; the PixelLab description is from its docs.
- Reddit was largely unreachable via search; complaints are mostly from vendor forums, which skew toward paying users.
- No usability testing was performed; §8.11 lists the tests that would falsify this recommendation.

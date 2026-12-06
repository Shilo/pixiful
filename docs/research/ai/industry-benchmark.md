# AI in Pixiful: industry benchmark

Status: research, 6 December 2026 (round 3). It measures the shipped Generate tool against the interaction details of the most-used image editors with AI, and recommends the changes that would bring it to that standard without adding visible chrome. It complements [ux-research.md](ux-research.md), which covers where AI should live, and [ux-decision.md](ux-decision.md), the spec the tool was built from.

Code evidence comes from the working tree on branch `claude/ai-integration-research-6b818e` as read on 6 December 2026. Two fixers were editing `src/**` while it was read, so line numbers can drift by a few lines. `ai-surface.ts` means `src/ui/ai/ai-surface.ts`.

**Evidence legend.** **[F]** the cited page was fetched and read. **[S]** the detail comes from a search-result summary of the cited page; Adobe helpx and Canva help pages return HTTP 403 to automated fetches, so most Adobe and Canva details are [S]. **[K]** prior product knowledge, not re-verified this session; treat it as a lead.

---

## 1. Summary

- **Score: 37 met, 15 partial, 8 missing, out of 60 standards (§3).** Pixiful already matches the leaders on the hard parts: an explicit opt-in, a visible tool, scope explained by the placeholder, honest progress, Stop, an in-place preview that equals what Keep writes, one undo step, a new layer, recoverable Discard, context-aware extras, and a provider-neutral port.
- **The gaps are all in the moments around the prompt.** There are no starter examples, no prompt history, no visual comparison of candidates, no before/after, no "more like this", and nothing remains on the layer after Keep. These are the moments where every leader spends its design effort, because they decide whether a first-time user succeeds without learning anything.
- **None of the top fixes needs a new permanent control.** Each one appears only in a state that already exists: an empty field, two or more results, a held key, or a retryable error.
- **Four findings contradict current decisions** (§5): the rejected thumbnail strip, cost display deferred to after v1, provenance in the project file, and an error-table row the code never renders.

## 2. What the leaders do (interaction details)

### 2.1 General editors

| Product | Entry and scope | Prompt help | Results and compare | Commit and non-destructive | Cost, models, trust |
|---|---|---|---|---|---|
| **Photoshop** (desktop 2025–26) | Make a selection; the **Contextual Task Bar** offers Generative Fill. Prompt to Edit works with no selection [S1][S6]. | Reference Image [S3]. No starter prompts documented. | Variations appear as **thumbnails in the Properties panel**. Editing the prompt and pressing Generate adds more [S1]. **Generate similar** sits in the "…" menu on a variation thumbnail [S2]. Adobe models return 3 per run [K]; partner models return 1 [S4]. | A **Generative Layer** is created. Its Properties keep the prompt and the variations, so the user can return to them later [S1][S6]. | A **model picker** in the Generative Fill flow offers Firefly, Gemini and FLUX Kontext [S4][S5]. Partner models cost 10 credits per generation [S4]; Firefly costs 1 [S2]. Content Credentials [K]. |
| **Photoshop AI Assistant / AI Assisted Editor** (2026 beta) | A prompt bar in an optional simplified mode; tools grouped together [F6][S7]. | Natural language; Markup lets you draw arrows or shapes to show intent [F6]. | – | Every Prompt to Edit result is a generative layer [F6]. | Credits consumed per call [S7]. |
| **Firefly web** | Prompt bar. | **Prompt suggestions as you type**; style and structure references with a **Strength** slider [S8][S9]. | **Generation history** panel. **Load all** puts the prompt and settings back in the bar. Generate similar [S10]. | – | Partner model picker [S5]. |
| **Canva Magic Studio** | Magic Edit: brush or click the area, describe, Generate. Magic Grab: click an object. Magic Expand: drag the crop handles [S11]. | Tip: "brush a larger area instead of adding size to the prompt" [S11]. | Several options to pick from [K]. | – | Premium plan [S11]. |
| **Affinity (Canva AI, 2025)** | Generative Fill from the top toolbar; paint the area; Expand by dragging the edges [F12]. | – | "Several attempts are normal". Models can be switched and compared [F12]. | – | Canva premium required [S13]. |
| **Figma** | Select an image; the secondary toolbar shows **Edit with prompt, Select area, Remove background, More › Expand, Boost resolution**. Erase and Isolate appear after Select area [F14]. | "+" adds a reference image; paste or drop also work [F14]. | Choose **2, 4 or 6 images**, or one image from each of several models. **Hover an option to preview it in place**. "Place all on canvas" compares them side by side [F14]. | – | Shared AI credits. ⌘Enter sends [F14]. |
| **Microsoft Paint** | Selection → pop-up menu → **Generative fill**. Cocreator lives in a side pane [F15]. | Cocreator: a **style drop-down** and a **Creativity slider** [F15]. | **Try again**, **arrows** to cycle through results, **Keep** [F15]. | Applied to the canvas. | Microsoft account sign-in; **C2PA manifest** marks images as AI-generated; a **Feedback** button reports results [F15]. |
| **Pixelmator Pro** (2026) | Layers › Add › **Generate Image**, with style, view and aspect choices [F16]. | Edits: pick a category (Details, Background, Mood…) and then **a suggested phrase**, or type your own [F16]. | – | **Insert** creates a new layer [F16]. | Usage limits are linked from the UI [F16]. |
| **Clip Studio Paint** | Edit › Colorize **(Technology preview)** [F17]. | A hint-image mode [F17]. | **Preview** shows the result on the canvas [F17]. | A new raster layer on top [F17]. | The manual states plainly that "the image data is uploaded to a server" [F17]. |
| **Krita AI Diffusion** | A docker. The Generate button's label follows the context: **Generate**, **Refine** below 100 % strength, **Fill** or **Expand** with a selection, plus a drop-down of more specific actions [F18][F19]. | Style presets; `{a|b}` wildcards; Ctrl+↑/↓ changes a word's weight [F20]. | Results preview on the canvas and also go into a **history of thumbnails** to select and compare. "Browse previous generations **and prompts** at any time" [F18][F21]. | **Apply** (or double-click a thumbnail) adds a new layer and removes the preview [F18]. | **Queue and cancel jobs while you keep working** [F21]. Live mode [F18]. |
| **Photopea** | Magic Replace shares the lasso slot [S22]. | – | – | – | The tooltip lists credit cost (Remove BG 1, Magic Replace 3). Too-large areas are stopped before sending [S22]. |
| **Leonardo Canvas** | Inpaint/Outpaint mode on the canvas [S23]. | Sketch2Img [S23]. | – | – | **Inpaint strength**, recommended 0.45–0.75 [S23]. |
| **Krea** | Realtime canvas: "no generate button, no loading bar". Paint and it updates [F24]. | – | Continuous. | – | – |

### 2.2 Pixel-art tools

| Product | What matters for Pixiful |
|---|---|
| **PixelLab** (web creator, Pixelorama editor, Aseprite extension, API, MCP) | Tools are grouped by intent: **Create image, Edit image, Rotate, Animate, Map, Inpaint, Reduce colors** [F25][F26]. Color options: **Limit colors used** (No / Color palette / Current image), **Force colors**, quantization (Auto / Specify colors / Use palette) [F27]. Characters come in 4 or 8 directions with walk, run and idle animations [F26]. The Aseprite plugin opens from Edit › PixelLab [S28]. |
| **Retro Diffusion** (Aseprite extension, web, API) | Styles are "available **at the click of a button**". An LLM **prompt translator** rewrites prompts for the model. Smart color reduction, text-guided palettes, automatic background removal [S29]. Animation styles are tied to sizes, for example **Four Angle Walking at 48×48** [S30]. |
| **Ludo.ai** | Pixel styles **Micro Pixel, 8-bit, 16-bit, 32-bit**. Motion by prompt, keyframes or a preset (280+). Nearest-neighbor export [S31]. |
| **God Mode AI** | About 100 actions in 8 directions, sprite-sheet export [S31]. Vendor claims only. |
| **Scenario, Sprite-AI** | No primary sources found this session. Scenario hosts Retro Diffusion models [S30]. Not scored. |

### 2.3 Patterns every leader shares

1. **The prompt is never a blank wall.** Leaders offer suggestions as you type (Firefly), suggested phrases (Pixelmator), styles one click away (Paint, Retro Diffusion, Ludo) or presets (Krita).
2. **More than one candidate, compared visually.** Photoshop uses thumbnails, Figma 2/4/6 with hover-to-preview, Krita a thumbnail history. Paint is the minimalist exception, with arrows and Try again, which is exactly Pixiful's model.
3. **History is reusable.** Firefly has Load all; Krita has previous prompts; Photoshop keeps variations on the layer.
4. **Results land on a layer that remembers how it was made.** Photoshop's generative layer is the strongest example; Krita, Clip Studio and Pixelmator only add a new layer.
5. **Iteration has two verbs.** "Again, same words" and "more like this one" (Generate similar in Photoshop and Firefly).
6. **The label says the operation.** Krita's Generate, Refine, Fill and Expand; Photoshop's contextual task bar.
7. **Cost sits next to the action**, as credits (Photoshop, Figma, Photopea tooltips).
8. **Trust text is plain and on the surface**: Clip Studio's upload callout, Paint's C2PA and Feedback, Photoshop's partner-model labels.

## 3. Benchmark checklist and Pixiful score

Priority is for a minimalist pixel editor: **M** must, **S** should, **C** could. Status: ✅ met, ◐ partial, ✗ missing.

### A. Entry and first run

| # | Standard | Who does it | Why | P | Pixiful | Evidence |
|---|---|---|---|---|---|---|
| A1 | AI is one click from where you work, with a shortcut | Photoshop task bar, Figma toolbar, Paint toolbar | Discovery without menus | M | ✅ | Rail tool `workspace.ts:401`; P `workspace.ts:1582`; Edit row `workspace.ts:3206` |
| A2 | Off until the user opts in; near-zero chrome while off | Paint (sign-in), Clip ("Technology preview") | Respects people who don't want AI | M | ✅ | ux-decision §4.1; `workspace.ts:5013–5060` |
| A3 | Setup ends in a focused prompt, ready to type | Figma, Paint | First result in one sentence | M | ✅ | `saved` callback focuses the prompt and shows the toast "AI is ready…" (`ai-surface.ts` setup) |
| A4 | Empty state offers 3–4 tappable examples or suggestions | Firefly suggestions, Pixelmator phrases, Paint and Retro Diffusion styles | "Self-explanatory, nothing to learn" | M | ✗ | Placeholder text only (`ai-surface.ts:735–750`) |
| A5 | Scope explained before sending, plus a first-use gesture hint | Krita label by context, Photoshop task bar | Prevents wrong-area surprises | M | ✅ | Placeholder by scope `ai-surface.ts:741–742`; pill "Drag to choose where" for 5 s (`:78`, `:698`) |
| A6 | Size and limits visible before sending | Photopea refuses too-large areas before sending; Retro Diffusion ties sizes to styles | Avoids paid or awkward failures | S | ◐ | `rt.check` refuses before the call (`:425`), but only after Generate is pressed; box size is never shown |

### B. Prompting

| # | Standard | Who | Why | P | Pixiful | Evidence |
|---|---|---|---|---|---|---|
| B1 | One field; Enter sends; one primary button | Paint, Figma (⌘Enter) | Zero learning | M | ✅ | `ai-surface.ts:177–190`, `:846–849` |
| B2 | The prompt survives results, Keep and tool switches | Firefly, Krita | Iteration | M | ✅ | The field is never cleared; `focusPrompt` selects it after Keep (`:572`) |
| B3 | Recall earlier prompts | Krita "previous prompts", Firefly history and Load all | Users repeat and tweak | S | ✗ | No store or recall |
| B4 | Styles and presets in plain words, one click | Paint style drop-down, Retro Diffusion, Ludo 8/16/32-bit, Krita presets | Style without prompt craft | S | ◐ | PixelLab Outline/Detail/View/Facing exist but are folded under ▾ › Options, and only for *Pixel art* (`pixellab.ts:64–69`, `ai-surface.ts:999–1008`) |
| B5 | Reference image | Photoshop, Firefly (with Strength), Figma "+", PixelLab style reference | "Like this" beats words | C | ◐ | Only "Draw in this style" from the canvas (`pixellab.ts` match-style) |
| B6 | Prompt help (enhance or translate) | Retro Diffusion translator | Non-English or short prompts | C | ✗ | – |

### C. While it runs

| # | Standard | Who | Why | P | Pixiful | Evidence |
|---|---|---|---|---|---|---|
| C1 | Immediate acknowledgment | All | Trust | M | ✅ | "Sending…", rail ring, announcement (`:466–470`, `:893`) |
| C2 | Honest progress: queue position, percent or elapsed time | Krita progress, PixelLab queue | Waiting feels shorter | M | ✅ | `:890–894` |
| C3 | Cancel, stating billing honestly | Krita, Photoshop | Control | M | ✅ | Stop (`:896`); "Stopped. X may still bill for this request." (`ai-runtime.ts:121`) |
| C4 | Keep working; results wait for you | Krita queue, Photoshop | Flow | M | ✅ | Rail ring and dot, "AI result ready" (`:711–719`, `:484`) |
| C5 | Queue several jobs | Krita | Power use | C | ✗ | One at a time (`:440`); fine for v1 |
| C6 | Esc never loses paid work | – | Protects money | M | ✅ | `:391–394`; Discard offers Undo |

### D. Results

| # | Standard | Who | Why | P | Pixiful | Evidence |
|---|---|---|---|---|---|---|
| D1 | More than one candidate per request when cheap | Photoshop 3, Figma 2/4/6, Canva | Choosing beats regenerating | S | ◐ | One per run; *Pixel art Pro* returns many (`pixellab.ts:276–288`, maxCount 64) |
| D2 | Compare candidates visually (thumbnails, hover to preview) | Photoshop, Krita, Figma | Picking from 3+ by arrow is blind | S | ◐ | Arrows and "n of N" only (`:903–910`); up to 64 results (`:93`) |
| D3 | In-place preview that equals what Keep writes | Krita, Clip, Figma hover | WYSIWYG | M | ✅ | Overlay with the palette already applied (`:652–693`, `:627–648`) |
| D4 | Before/after compare | Photoshop layer eye [K], Clip Preview toggle | Judging edits to existing art | S | ✗ | – |
| D5 | Regenerate with the same words | Paint Try again | Basic iteration | M | ✅ | `:912` |
| D6 | "More like this one" | Photoshop and Firefly Generate similar | Converges faster than a reroll | C | ✗ | – |
| D7 | An edited prompt adds to the same set | Photoshop Properties | Compare wordings | S | ✅ | `:188` |
| D8 | Explicit Keep and Discard with keys | Paint Keep, Krita Apply | Clear commit | M | ✅ | `:384–390`, `:914–915`; pill `:697` |
| D9 | Discard can be undone | – (Pixiful exceeds Paint) | Paid work | S | ✅ | Undo toast (`:575–600`) |
| D10 | Animated results play in place | PixelLab, Ludo preview | Judge motion | S | ✅ | Frame loop (`:664–677`), reduced motion respected (`:553–557`) |
| D11 | Report or rate a result | Paint Feedback, Photoshop [K] | Safety, quality | C | ✗ | No Pixiful server; could link to the provider |

### E. Commit and non-destructive work

| # | Standard | Who | Why | P | Pixiful | Evidence |
|---|---|---|---|---|---|---|
| E1 | The result lands on a new layer | Photoshop, Krita, Clip, Pixelmator | Reversible | M | ✅ | `ai-commit.ts` `commitNewLayer` |
| E2 | A meaningful layer name | Photoshop [K] | Find it later | S | ✅ | "Generated: a red wizard…" (`ai-commit.ts:29–33`) |
| E3 | The layer remembers its prompt and variations and can be revisited | Photoshop Generative Layer | Iterate later without retyping | S | ✗ | Results cleared on Keep (`:570`); provenance goes only to `onActivity` (public-api.md:354–364) |
| E4 | One undo step | All | Predictability | M | ✅ | `doc.history.group` in `ai-commit.ts` |
| E5 | A box edit keeps only the changed pixels | Photoshop layer with mask | Clean layer | S | ✅ | `changesOnly` (ai-providers §6) |
| E6 | Provenance travels with the artifact (label or metadata) | Paint C2PA, Adobe Content Credentials | Honesty, platform rules | S | ◐ | Host-only `onActivity`; nothing in the project or export |

### F. Models, cost and providers

| # | Standard | Who | Why | P | Pixiful | Evidence |
|---|---|---|---|---|---|---|
| F1 | A good default; picking a model is optional | Photoshop Firefly default, Figma | Simplicity | M | ✅ | First model; "Other models" folded (`:975–997`) |
| F2 | Each model's ability in plain words | Photoshop partner labels | Informed choice | M | ✅ | Description plus "Made as pixel art · edits a selection" (`:968`) |
| F3 | Cost visible before sending | Photoshop "10 credits", Photopea tooltip, Figma credits | No bill shock | S | ◐ | Generate and chip tooltips (`:848`, `:856`), popover rows; never visible without hover or tap |
| F4 | Cost after a run | Credit counters [K] | Learning prices | C | ◐ | "Last result: …" only inside the popover (`:1053`) |
| F5 | Balance or remaining credits | Photopea, Figma | Planning | C | ◐ | "Ready · $X credits" only in the setup dialog (`ai-dialogs.ts:71`; `pixellab.ts` balance) |
| F6 | Where the data goes is visible | Clip upload callout | Trust | M | ✅ | Chip tip "Sends to X" (`:856`); notice dialog |
| F7 | A provider-neutral API with host and BYOK providers and a bridge | – (Pixiful exceeds) | Owner requirement | M | ✅ | `src/ai/types.ts`, `ai-sdk.ts`, public-api §9 |
| F8 | Palette control in plain words | PixelLab Force colors and Limit colors | Pixel-art core | M | ✅ | Colors: My palette / Its own colors (`:1046–1052`) |

### G. Errors

| # | Standard | Who | Why | P | Pixiful | Evidence |
|---|---|---|---|---|---|---|
| G1 | A plain message plus **one** next-step button | ux-decision §7 | Recovery without thinking | M | ◐ | Fix key and Open console render; `fix: "retry"` is computed (`:517–519`) but **never rendered** (`:917–924`) |
| G2 | Pre-flight limits and stale guards, so no paid failure | Photopea | Money | M | ✅ | `rt.check` (`:425`); stale (`:490–492`) |
| G3 | Details on demand | – | Debugging | C | ✅ | Details dialog (`:943–945`) |

### H. Keyboard, accessibility, compact

| # | Standard | Who | Why | P | Pixiful | Evidence |
|---|---|---|---|---|---|---|
| H1 | Every result action has a key, shown in tooltips and the shortcuts sheet | Krita, Figma ⌘Enter | Speed | M | ✅ | `:384–390`; tooltips; `workspace.ts:4494` |
| H2 | Screen-reader announcements for state changes | – | A11y | M | ✅ | `announce` calls (`:460`, `:469`, `:484`, `:547`) |
| H3 | Compact and touch: full flow at 280 px, 44 px targets, on-screen keyboard handled | Canva mobile, PixelLab web creator (mobile) | Embeds | M | ◐ | Bar moves into the popover (`:776–797`); coarse-pointer rules in `ai-styles.ts`; the on-screen keyboard is unverified (needs a device) |
| H4 | Reduced motion | – | A11y | M | ✅ | `ai-styles.ts` media queries; frames stand still |

### I. Trust and control

| # | Standard | Who | Why | P | Pixiful | Evidence |
|---|---|---|---|---|---|---|
| I1 | A first-send notice naming the destination and who bills | Clip callout | Consent | M | ✅ | `ai-dialogs.ts:280` "Send to X?" |
| I2 | One global off switch | – | Control | M | ✅ | Turn off AI (`ai-dialogs.ts:186–195`) |

### J. How extras are organized

| # | Standard | Who | Why | P | Pixiful | Evidence |
|---|---|---|---|---|---|---|
| J1 | Grouped by intent, not by endpoint | PixelLab Create/Edit/Rotate/Animate; Figma image toolbar | Findability | S | ✅ | Fix / Redraw / Frames (`:82–90`, `:1033–1043`) |
| J2 | Shown only when they apply | Figma (image selected), Photoshop task bar | Less noise | M | ✅ | Needs pixels; Edit all frames needs frames (`:1017–1018`) |
| J3 | A prompt-free extra runs in ≤ 2 clicks | Figma Remove background is 1 click | Speed | S | ◐ | Chip ▾ → More → row → Generate: 4 clicks |
| J4 | The most-used extras are discoverable without opening folds | Figma toolbar | Discovery | S | ◐ | The folded row names the first three (`:1026–1027`), behind the model chip, whose label is the model name |

### K. PixelLab-specific strengths

| # | Standard | Who | Why | P | Pixiful | Evidence |
|---|---|---|---|---|---|---|
| K1 | Directions and rotation in plain words | PixelLab, God Mode | Game sprites | S | ✅ | "8 directions", Rotate with "Facing" (`pixellab.ts:125–151`) |
| K2 | Animation lands as frames | PixelLab, Ludo, Retro Diffusion | Game sprites | S | ✅ | Animate, "Add frames" (`:768–772`) |
| K3 | Style knobs worded for artists | Ludo "16-bit", Retro Diffusion styles | Non-experts | S | ◐ | Choices pass raw API strings: "Single color black outline", "Low top-down" (`pixellab.ts:53–69`); Pro models have none |
| K4 | Many-candidate models get a fitting picker | Figma grid, Photoshop thumbnails | Pro returns many | S | ◐ | Same arrows as for 1 result (`:903–910`) |

**Totals: 60 standards. ✅ 37, ◐ 15, ✗ 8.** Of the gaps, the ones marked must or should are A4, B3, D4 and E3 (missing) and A6, B4, D1, D2, E6, F3, G1, H3, J3, J4, K3 and K4 (partial).

### 3.1 Where the standards conflict with minimalism, and how the best reconcile it

| Tension | How the leaders reconcile it | Pixiful stance |
|---|---|---|
| Examples and suggestions vs an empty bar | Firefly shows suggestions *only while typing*; Pixelmator *only after you choose an edit category* | Show examples only when the field is focused and empty, and stop after the first Keep (R1) |
| Thumbnails vs one row of controls | Paint uses arrows; Photoshop puts thumbnails in a panel the user already has; Figma "Place all on canvas" | A strip appears only when there are ≥ 2 results, in the float slot above the bar; arrows stay for compact (R3) |
| Cost display vs a calm UI | Photoshop shows credits in the flow; Photopea in a tooltip | Tooltip for cheap runs; a visible "≈ $0.10" only when a run is expensive (R6) |
| Count > 1 vs BYOK money | Photoshop 3 at 1 credit; partner models 1 at 10 credits | Count 1 by default; ×4 as an option only for cheap models (R12, could) |
| A generative layer vs a simple layers panel | Photoshop's Properties change by layer type | No new panel; the prompt lives in the layer tooltip and "Use this prompt" (R8) |
| Style knobs vs "just describe it" | Krita presets; Retro Diffusion one-click styles | Keep them folded; show non-default ones as a bar chip, as Mirror and "Own colors" already do (R11) |

## 4. Recommendations (prioritized)

Effort: XS < 30 lines, S < 100, M < 300, L larger. "Reject risk" means the owner may decline it as chrome or scope.

| # | Change | Design (copy, placement, behavior, idiom) | Effort | Reject risk |
|---|---|---|---|---|
| **R1** | **Starter examples when the field is empty** (A4) | When the field is focused and empty, idle, a list opens under it, anchored by `host.popover(input, …, "below")`, the same popover the chip uses. The first time it shows, the heading reads **Try one**, with 3 examples chosen by scope. **Create:** "a red potion bottle", "a knight with a sword, side view", "a treasure chest, top-down". **Box over art:** "a red wizard hat", "a glowing sword in hand", "a small green slime". **Whole picture:** "make it night", "add snow on the ground". A tap or Enter fills the field, **does not send**, and focuses it. After the first successful Keep, the examples block is replaced by Recent (R2). An action with a `promptHint` shows nothing (its placeholder already gives an example). Compact: the list opens above the field. | S | Low |
| **R2** | **Prompt history** (B3) | ↑ / ↓ in the field steps through the last 20 *sent* prompts, as a shell does, and restores the draft past the newest. The R1 list shows them under **Recent** (newest first, up to 5) once any exist. Store them through `AiStorage.setPreference("prompts", JSON)`, so hosts control persistence. Turn off AI clears them (add "prompts" to the prefs list at `ai-dialogs.ts:175`). No UI beyond the R1 list. | S | Low (privacy: prompts are stored; say so in the setup dialog's "Remember" line) |
| **R3** | **Result strip when there are ≥ 2 results** (D2, K4) | A float row of up to 8 pixelated thumbnails (40 px; 44 px on coarse pointers) in the selection-actions slot above the bar, the same slot compact already uses (ux-decision §9). The current one is ringed in the accent color. Click = page to it; ← → still work; it scrolls horizontally past 8. Thumbnails are drawn from the same `previewCache` rasters. Hidden for 1 result; the strip replaces "n of N" text wherever it fits, and the arrows stay at ≤ 640 px. Accessible as a `listbox` named "Results". | M | **High.** ux-decision §3 rejected it; argue from Pro's up-to-64 candidates and every leader's practice |
| **R4** | **Hold to compare** (D4) | While results show, **hold `\`** (Lightroom's before/after key [K]; no Pixiful binding found for it) or **press and hold the "n of N" count / pill** on touch. The overlay hides and the pill reads **Before** until release. The results pill becomes "Enter to keep · Esc to discard · Hold \\ to compare" on wide layouts only. Implementation: a flag in `drawPreview` (`:664`). | XS | Low |
| **R5** | **Render the retry button** (G1) | When `problem.fix === "retry"`, add `[Try again]` (`ai-plain`, rotate icon) after the message. It reruns `lastParams`. For `rate-limit` with `retryAfterMs`, the label counts down ("Try again in 12 s") and then enables. This matches ux-decision §7's table. | XS | None (spec already says so) |
| **R6** | **Cost in plain sight when it matters** (F3) | The tooltip stays as is for cheap runs. When the selected model or action's `costHint` upper bound is ≥ $0.05 (Pro, Match style, Edit all frames, Animate), the Generate button's label gains a muted suffix: **Generate · ≈ $0.10**. On compact, the cost goes into the accessible name. A host `costLabel` ("Uses 1 PixelDoll credit") always shows the same way. After a run, "Last result: $0.012" also appears briefly in the pill for 3 s (the popover line stays). | S | Medium (ux-decision §13 deferred cost before sending) |
| **R7** | **Prompt-free extras in one click** (J3) | In ▾ › More, a row whose action has `prompt: "none"` (Reduce colors, Clean up, Fix upscaled pixel art, Convert to pixel art…) shows its cost and runs **on click**. The popover closes, and the bar goes to the running state, exactly as Generate does. Actions with optional or required prompts keep today's "choose, then describe" flow. The row tooltip says "Runs now · ≈ $0.005". | XS | Low–medium (one-click spending; the costs are fractions of a cent) |
| **R8** | **The layer remembers how it was made** (E3, E6) | Write `{ prompt, provider, model, action?, createdAt }` as layer metadata (needs the existing "provenance in the project file" card; the project format changes). In the Layers panel, an AI layer's tooltip reads "Generated with PixelLab · Pixel art: *a red wizard hat*". Its layer menu gains **Use this prompt**, which selects Generate, fills the prompt and selects the layer's box. No badge, no panel. This is Photoshop's generative layer reduced to two touches. | M (+ format card) | Medium (format change; ai-providers §0.9 deferred it) |
| **R9** | **Scope size in the placeholder; limits before sending** (A6) | Placeholder: "Describe what goes in the box (48 × 32)". When the box exceeds the model's `editLimits`, the status line warns **before** Generate is pressed: "Pixel art can change up to 200 × 200. Draw a smaller box or pick Pixel art Pro." Reuse `rt.check` on `state` events (`queuePlaceholder` already rescans). | S | Low |
| **R10** | **Artist-worded PixelLab styles** (K3, B4) | Relabel the choices (values unchanged). Outline: "Black outline / Colored outline / Soft outline / No outline". Detail: "Simple / Medium / Detailed". View: "Side / Top-down / High top-down". Non-default choices show as one chip in the bar, "Side · No outline ×", using the "Own colors" chip idiom (`:925–929`); × resets. | XS–S | Low |
| **R11** | **"More like this"** (D6) | In results, the **Try again** tooltip gains a sibling shown only for models with `edit !== "none"`: a ▾ on Try again opens two rows, **Same words again** and **More like this one** (sends the current candidate as the init image at a moderate strength, PixelLab `init_image` [F25]). On compact it is a long-press on ↻. | M | Medium–high (a new concept; needs adapter support) |
| **R12** | **Several at once for cheap models** (D1) | In ▾ › Options for *Pixel art* only: **Results: 1 · 4** (a seg, Fill's idiom). The cost suffix (R6) multiplies. The default stays 1. | S | High (BYOK spending; ux-decision §13 excludes counts > 1) |
| **R13** | **Prompt tips in errors** | When the provider refuses or the result is empty, the message adds one concrete tip in the pill: "Try naming the object and a color, for example 'a blue shield'." Canva gives the same kind of tip. | XS | Low |
| **R14** | **Name the extras on the chip** (J4) | When the model has actions and the canvas has art, the chip's tooltip third line reads "Model, options and more: remove background, animate, 8 directions…" so people learn that ▾ holds the extras. No new control. | XS | Low |
| **R15** | **Provenance on export** (E6) | An optional PNG `tEXt` "Software: Pixiful (AI-assisted: PixelLab)" when the document has AI layers, controlled by an export option the host can set. C2PA is out of scope. | S | High (export format; privacy) |

**Top 10 order:** R1, R2, R5, R4, R3, R6, R9, R10, R7, R8. R1, R2, R4, R5 and R10 together are about 200 lines and close the "learn nothing" gap with zero idle chrome.

**Verification plan per change:** e2e in `test/e2e/ai.spec.ts` with the fake provider. R1/R2: the list opens on focus when empty; Enter fills and doesn't send; ↑ recalls. R3: ≥ 2 results show the strip, and a click pages. R4: holding `\` hides the overlay (pixel probe). R5: a 429 shows Try again, and pressing it starts a run. R6: Pro shows the suffix. R9: the placeholder shows the box size. Compact 280×280 screenshots for R1 and R3. The on-screen keyboard (H3) remains **Needs device**.

## 5. Findings that contradict current decisions

1. **Thumbnail strip (ux-decision §3, §13: "‹ › arrows do the job in 64 px").** Every leader with more than one candidate shows them visually (Photoshop, Figma, Krita). The arrow-only model was chosen for one result per run, but *Pixel art Pro* returns up to 64 candidates (`pixellab.ts:276–288`) and the set keeps up to 64 (`ai-surface.ts:93`). Arrows over 64 unseen items fail the "no learning" bar. Recommend R3, scoped to ≥ 2 results.
2. **Cost before sending "out of v1" (ux-decision §5.4, §13).** The code already shows cost hints in tooltips and model rows, which is good. Industry practice puts cost *next to the action* (Photoshop partner models "10 credits", Photopea tooltips, Figma credits). Hover-only cost is invisible on touch, and Pro at "≈ $0.08–0.15 per run" is 10–25× the default. Recommend R6.
3. **Provenance in the project file.** ux-decision §6 says the layer stores `{ prompt, provider, model }` in v1; ai-providers §0.9 says no project-format change, with provenance via `onActivity` only. The code follows the latter. The leaders (Photoshop generative layers, Paint C2PA) keep provenance with the artifact. Resolve the doc conflict and schedule R8.
4. **The error table promises "Try again" for 429 and network failures (ux-decision §7);** the code computes `fix: "retry"` and renders nothing for it (`ai-surface.ts:517–519` vs `:917–924`). R5.
5. **"Undo does not restore results" (ux-decision §6)** stands, but Photoshop keeps the variations on the layer after commit, so a user can change their mind later. The Discard → Undo toast (`:575–600`) covers the immediate case; R8 covers the later case without bringing results back through Undo.
6. **No first-run promotion (ux-decision §4.1)** is right for the *off* state. Once AI is on, though, an empty prompt with only a placeholder is below the bar every leader sets. R1 is not a promotion: it appears only inside the tool the user chose, and only while the field is empty.

Confirmed decisions (the industry agrees): a tool rather than a chat (Photoshop's Assistant is an optional mode, not the default); a new layer per result; Enter/Esc commit like Paint's Keep; Esc never stops a paid run; context-aware extras; a palette-first Colors control; one global off switch.

## 6. Sources

1. [S1] Adobe, *Edit images with Generative Fill* — https://helpx.adobe.com/ph_en/photoshop/desktop/create-open-import-images/create-images/edit-images-with-generative-fill.html ; https://helpx.adobe.com/photoshop/using/generative-fill.html ; Adobe Community on the variations section and generative layers — https://community.adobe.com/t5/photoshop-ecosystem-discussions/generative-ai-fill-panel-disappears/m-p/15306803
2. [S2] Adobe, *Generate Similar* — https://helpx.adobe.com/vn_en/photoshop/desktop/generative-ai/get-new-variations-of-generated-content-with-generate-similar.html ; https://helpx.adobe.com/photoshop/web/edit-images/retouch/get-similar-variations-with-generative-ai.html ; PhotoshopEssentials — https://www.photoshopessentials.com/photo-editing/new-in-photoshop-2025-use-generate-similar-with-generative-fill/
3. [S3] Adobe, *Reference image* — https://helpx.adobe.com/ee/photoshop/using/reference-image.html
4. [S4] Adobe Community, *Gemini 2.5 Flash Image and FLUX Kontext Pro in Photoshop* — https://community.adobe.com/t5/photoshop-beta-discussions/gemini-2-5-flash-image-nano-banana-and-flux-kontext-pro-models-are-in-photoshop/m-p/15522631/highlight/true
5. [S5] Adobe, *Select an AI model for generative control* — https://helpx.adobe.com/au/photoshop/using/select-ai-model.html ; Firefly partner models — https://helpx.adobe.com/be_en/firefly/web/generate-images-with-text-to-image/generate-images-using-text-prompts/generate-images-using-non-adobe-models.html
6. [F6] Adobe Blog, 27 Aug 2026 — https://blog.adobe.com/en/publish/2026/08/27/new-photoshop-innovations-bring-you-more-choice-control-at-every-stage-of-your-creative-process
7. [S7] Adobe Community, AI Assistant desktop early beta — https://community.adobe.com/announcements-698/photoshop-desktop-ai-assistant-early-beta-1628556 ; https://helpx.adobe.com/photoshop/desktop/use-ai-assistant/work-with-ai-assistant.html
8. [S8] Adobe, *Reference images for styling* — https://helpx.adobe.com/au/firefly/web/work-with-images/generate-images/reference-images-for-styling.html
9. [S9] Adobe Blog, Structure Reference — https://blog.adobe.com/en/publish/2024/03/26/new-structure-reference-capabilities-adobe-firefly-bring-new-level-creative-control-ideation
10. [S10] Adobe, *Generate and edit content* (history, Load all, prompt suggestions) — https://helpx.adobe.com/firefly/web/unified-generation-and-editing-experience/generate-and-edit-content.html ; *Modify generated images* — https://helpx.adobe.com/firefly/web/work-with-images/generate-images/modify-generated-images.html
11. [S11] Canva Help, *Using Magic Edit* — https://www.canva.com/en_gb/help/using-magic-edit/ ; *Using Magic Grab* — https://www.canva.com/en_gb/help/using-magic-grab/
12. [F12] TutKit, *Canva AI in Affinity* — https://www.tutkit.com/en/text-tutorials/26589-canva-ai-in-affinity-pixel-generative-fill-expand-and-edit
13. [S13] Canva Newsroom, *All-new Affinity* — https://canva.com/newsroom/news/all-new-affinity ; PetaPixel — https://petapixel.com/2025/10/30/all-new-all-in-one-affinity-app-for-creative-pros-is-available-now-for-free
14. [F14] Figma Help, AI image tools — https://help.figma.com/hc/en-us/articles/24004542669463 ; Figma blog — https://www.figma.com/blog/introducing-three-new-tools-for-precise-image-editing-in-figma/
15. [F15] Microsoft Support, *Use Copilot+ PC features in Paint* — https://support.microsoft.com/en-us/windows/use-cocreator-in-paint-53857513-e36c-472d-8d4a-adbcd14b2e54 ; Windows blog — https://blogs.windows.com/windows-insider/2024/11/06/new-ai-experiences-for-paint-and-notepad-begin-rolling-out-to-windows-insiders/
16. [F16] Apple, *Pixelmator Pro User Guide: generate images* — https://support.apple.com/guide/pixelmator-pro/m70xgqkg89n5/mac
17. [F17] Clip Studio Paint manual, *AI Tools* — https://help.clip-studio.com/en-us/manual_en/390_filters/AI_Tools.htm
18. [F18] Krita AI Diffusion handbook, *First steps* — https://docs.interstice.cloud/basics/
19. [F19] *Selection fill* — https://docs.interstice.cloud/selections/
20. [F20] *Text prompts* — https://docs.interstice.cloud/prompts/
21. [F21] Krita AI Diffusion README — https://github.com/Acly/krita-ai-diffusion ; releases — https://github.com/Acly/krita-ai-diffusion/releases
22. [S22] Photopea Magic Replace (third-party, commercial source; verify) — https://www.atlascloud.ai/blog/tips/photopea-alternative
23. [S23] Leonardo Help, Canvas — https://intercom.help/leonardo-ai/en/articles/8947028-edit-images-with-the-canvas-editor ; API docs — https://docs.leonardo.ai/docs/generate-images-using-canvas-inpainting
24. [F24] Krea, *Realtime canvas* — https://www.krea.ai/blog/realtime-canvas ; docs — https://docs.krea.ai/realtime
25. [F25] PixelLab docs index — https://www.pixellab.ai/docs ; init images and inpainting — https://www.pixellab.ai/docs/getting-started
26. [F26] PixelLab, *Ways to use PixelLab* — https://www.pixellab.ai/docs/ways-to-use-pixellab
27. [F27] PixelLab, *Colors options* — https://www.pixellab.ai/docs/options/color
28. [S28] PixelLab, *Installation (Aseprite)* — https://www.pixellab.ai/docs/installation
29. [S29] Retro Diffusion on itch.io and devlogs — https://astropulse.itch.io/retrodiffusion ; https://astropulse.itch.io/retrodiffusion/devlog/631962/retro-diffusion-update-prompt-translator-new-models-background-removal-and-faster-speeds ; docs — https://astropulse.gitbook.io/retro-diffusion/aseprite-extension/retro-diffusion-for-aseprite
30. [S30] Scenario, *Retro Diffusion models* — https://help.scenario.com/en/articles/retro-diffusion-models-the-essentials/ ; Replicate rd-animation — https://replicate.com/retro-diffusion/rd-animation
31. [S31] Ludo.ai sprite generator — https://ludo.ai/features/sprite-generator ; docs — https://new.ludo.ai/docs/sprite-generator ; God Mode AI — https://www.producthunt.com/posts/god-mode-ai

**Evidence limits.** Adobe helpx and Canva help return HTTP 403 to automated fetches, so their details are [S] or [K]. In particular, the number of Photoshop variations per run (3) and the Lightroom `\` before/after key are [K]. No primary source was found for Scenario's or Sprite-AI's editor UI, the PixelLab Aseprite panel layout or its credit display, or Photopea from Photopea itself. A hands-on session in PixelLab's Pixelorama editor and Aseprite plugin, with the owner's key, would firm up §2.2 and R10/R11.

## 7. Rulings (round 3, orchestrator)

**Adopted for v1:**
- **R1** starter examples.
- **R2** prompt history. The setup dialog's "Remember" line says that recent prompts are kept too, and Turn off AI clears them.
- **R3** result strip, shown only with 2 or more results. This reverses ux-decision §3/§13 for multi-candidate runs. Arrows alone do not scale to Pro's 64 candidates.
- **R4** hold to compare.
- **R5** Try again with a rate-limit countdown.
- **R6** cost in plain sight, shown only at ≥ $0.05 or with a host `costLabel`. This reverses ux-decision §5.4 for expensive runs. Cheap runs keep the tooltip.
- **R7** one-click prompt-free extras. The row shows its cost, and the run can still be stopped.
- **R9** scope size and limits before sending.
- **R10** artist-worded styles, plus a reset chip.
- **R13** prompt tips in errors.
- **R14** naming the extras on the chip.

**Deferred to the provenance/format card (Later):**
- **R8** the layer remembers its prompt.
- **R15** PNG provenance.

Both change the file or export format. ux-decision §6 now follows ai-providers §0.9: no project-format change in v1, and provenance goes to the host through `onActivity`.

**Deferred (Later):**
- **R11** "More like this" is a new concept, and it doubles the Try again surface.
- **R12** several results per cheap run raises BYOK spend. Pro already gives multiple candidates.

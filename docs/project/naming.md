# Naming

How the product is named, how its features are named, and the research behind both.

## 1. Product name: Pixiful

**Decision (owner, 2026-12-03):** the product is called **Pixiful** for now. It replaced the codename "pixeldoll" and the working title "Pixel Editor" on 2026-12-03. It is a working name until the clearance steps in section 3 are done; nothing has been published or registered under it.

- **Meaning:** "pixel" + "-ful", as in beautiful or playful. A friendly, casual name for an editor that should feel inviting rather than like a pro tool.
- **Say it:** PIX-ih-ful (three syllables, stress on the first).
- **Write it:**
  - **Pixiful** in prose and in the UI.
  - **pixiful** in code, package names, URLs and file names.
  - Not PixiFul, PIXIFUL (except in trademark filings), Pixi-ful or Pixelful.
- **Package:** `pixiful` on npm, published by the release workflow ([releasing](releasing.md#publishing-to-npm)).
- **Branded public names (owner, 2026-12-03):** the default element tag is `<pixiful-editor>`, theme tokens are `--pixiful-*`, and the element's internal bubbling events are `pixiful-*`. The exported functions and types keep descriptive names (`createPixelEditor`, `definePixelEditor`, `PixelEditorElement`, `editImage`): the package name `pixiful` already brands them. Storage identifiers keep their old names so saved data still opens: the project format `pixel-editor-project` and the autosave database `pixel-editor`.

### How it was chosen

1. **Metaphor-led brainstorm.** A first round proposed Gingham, Quadrille and Pegboard; the owner rejected them.
2. **Owner's list.** The owner supplied a list of 49 names. GPT 6.2 Sol and DeepSeek V4.1 Flash each ranked them, and the two ranks were averaged. The top 20 were then checked for trademarks, existing products, npm, GitHub and domains.
3. **Choice.** Pixiful placed 28th of 49 (average rank 25.5): GPT ranked it 11th, DeepSeek 40th. It was checked on its own and had the fewest conflicts of any name looked at, so the owner chose it.

**Possible future alternative:** Bitiful. The owner may switch to it later; see its row in [section 5](#5-name-ideas).

### Tools used

**The `naming` skill from cofoundy/brand-skills.** The brainstorm ran in Claude Code with the `naming` skill from [cofoundy/brand-skills](https://github.com/cofoundy/brand-skills), open-source brand skills for AI agents (name, identity, voice and brand book). It was invoked as `/naming`. On 2026-12-03 it was loaded from `.claude/skills/naming/` in this checkout; that folder is no longer there, so install the collection again from the repository before running it. Its process:

1. **Brief.** Write a naming brief from the product's own documents (`PRODUCT.md`, the README, the [task board](https://github.com/users/Shilo/projects/9)) before generating any names. The brief covers what the product does, who it is for, its tone, its competitors, its platforms and its off-limits words.
2. **Metaphors.** Explore metaphor territories (what else in the world works like this product) instead of synonyms.
3. **Candidates and filter.** Generate 30 to 50 candidates, then cut them against an anti-pattern list. The list rejects suffix slop such as -ly and -ify, meaningless blends, thesaurus words and category-plus-modifier names.
4. **Availability gate.** Before any name is shown, check:
   - prior art: GitHub repositories sorted by stars, a web search, and a trademark pass;
   - handles: npm, the GitHub org name, and domains through its `check-availability.sh` script.

   On Windows, `whois` was missing, so domains were checked through RDAP (`https://rdap.org/domain/<name>`): HTTP 404 means unregistered.
5. **Score and present.** Score the survivors and present 3 to 5 finalists, each with an origin story, its availability, its risks and taglines.

The skill produced the first round (Gingham, Quadrille, Pegboard). The later rounds used the owner's own list:
- Two models from other providers did the rankings, GPT 6.2 Sol (medium effort) and DeepSeek V4.1 Flash (low effort), each run as a delegated agent in T3 Code.
- Three Claude research agents checked trademarks and existing use in parallel.
- For Pixiful, the owner had other AI agents research it independently, using a short handoff prompt. Their reports were then reviewed against primary sources: the GitHub API, the Wayback Machine and the BetaList page.

**Atom** ([atom.com](https://www.atom.com/)). The owner uses Atom, a naming and domain marketplace, for name ideas and to see which brandable domains are for sale. pixiful.com is listed there for sale; one AI agent's report put the price at $9,288, which was not confirmed.

### Names dropped from the top 20

Names from the top 20 dropped for legal or prior-use reasons, kept here so they are not proposed again:

| Name | Reason |
|---|---|
| PixelSlate | Google holds GOOGLE PIXEL SLATE; PIXEL is a famous Google mark. |
| Drawsy | An open-source drawing web app (drawsy.io) and Drawsy AI already use it. |
| Pixeloom | pixeLoom is an established paid program for designing weaving patterns. |
| Pixetch | Already the name of an open-source browser pixel-art editor on GitHub. |
| Spritely | Live class 9 mark, existing sprite editors, the Spritely Institute; npm taken. |
| Pixedit | Live PIXEDIT mark for scanner software; npm taken. |
| Pixloom | pixloom.com is a live image background-removal service. |
| Pixium | Live PIXIUM mark for X-ray imaging hardware; npm taken by a PixiJS package. |
| Pixelot | One letter from the live PIXELLOT mark (video software); a "Pixelot" game exists. |
| Drawsome | A drawing web app with that name exists; it sounds like Zynga's DRAW SOMETHING. |

## 2. Clearance status (as of 2026-12-03)

**Practical verdict:** low risk for a free open-source release now. Low to medium risk for commercial use until the steps in section 3 are done.

The main cost is not legal. People who hear "Pixiful" may type "Pixelful", and Pixilart dominates pixel-art search results.

What was found:

| Finding | Assessment |
|---|---|
| No US PIXIFUL trademark found | Found on third-party copies of USPTO records (Justia, Markinton). The USPTO database itself has not been searched. |
| **Pixelful - Icon Pack** (Ciao Studio, Google Play, about 165K installs, paid, updated 2025) | The most significant live use: it sounds the same and is software. It is an Android icon theme, not an editor, and no trademark filing was found. Check it first before selling. |
| jacobunknown/Pixelful (GitHub, GPL, 9 stars) | A small pixel-art editor, the same category, but dormant since December 2022. Negligible rights. |
| Pixiful startup (BetaList, January 2013, themed photo collections) | Only a beta sign-up page; the site went dead around 2015. Presumed abandoned. |
| pixiful.com | Parked for sale on Atom. A buying opportunity, not a conflict. |
| PIXIFUL BYTE TRADING (Malaysia, reportedly 2021) | Not verified. A Malaysian company name is not a US trademark. |
| PIXIFLY (US, class 9) | Cancelled. |
| PIXELFY (US, class 42, reg. 5002479) | Markinton lists it cancelled on 2023-02-03 because its 6-year maintenance declaration was never filed; Justia looks stale. Confirm with the USPTO's own record. Pixelfy.io (AI product-photo editing) is live but is a different word. |
| Pixilart, Google Pixel, Pixar | They share only "pix", which is effectively generic here. Not realistic conflicts. |

**Owned:** pixiful.app, bought by the owner on 2026-12-03. It is the planned home of the standalone app.

Handles free on 2026-12-03:
- npm: `pixiful` and `@shilo/pixiful`.
- Domains: pixiful.dev, .io, .art and .studio.
- Taken: the `pixiful` GitHub account (an empty personal account) and pixiful.com (for sale).

## 3. Before commercial use

1. Search PIXIFUL and PIXELFUL on the USPTO trademark search site (tmsearch.uspto.gov) in classes 9 (downloadable software) and 42 (online software).
2. Open the USPTO status record for PIXELFY (serial 86832722) and confirm the cancellation.
3. Check whether Ciao Studio has filed for PIXELFUL anywhere.
4. Have a trademark attorney do a clearance search.
5. If selling outside the US, check EUIPO, the UK IPO and WIPO.

Cheap steps worth doing early, because they start a public record of the name in use:
- ~~Register pixiful.app~~ Done 2026-12-03. Consider pixiful.dev for the npm and embed docs.
- ~~Publish to the npm registry to hold the name~~ Done 2026-12-09 (see [releasing](releasing.md#publishing-to-npm)).
- Optionally buy pixiful.com.

This page is research, not legal advice.

## 4. Feature naming

Features are named by [Product Principle 6](../../PRODUCT.md), *Plain words*: every label, hint and message uses everyday language and explains itself; a technical term may follow a plain one but never leads. The iteration 6 word changes ([decisions §D](../iterations/iteration-6/decisions.md)) are the worked examples.

### Rules

1. **Name what the person gets, not how it works.**
   - "Clean lines", not "Pixel-perfect".
   - "This area / Everywhere", not "Connected / All matching".
2. **Everyday words first.**
   - "Box", not "Rectangle" (for Select).
   - "Oval", not "Ellipse".
   - "Main color / Second color", not "Primary / Secondary".
3. **Keep a standard word when it already is plain.** Export, Undo, Layers, Frames and Fill stay as they are, because every app uses them. Don't rename just to be different; for example, Export was not renamed to "Save image".
4. **A technical term may stay if a plain line explains it.** "Onion skin" is the name the craft uses, so it keeps the label. Its hint reads "Show the frames before and after, faintly".
5. **Say exactly which thing an action touches.**
   - "Merge with layer below", not "Merge down".
   - "Copy this frame", not "Copy current frame".
   - "Erase selection", not "Delete pixels".
6. **One name per thing, everywhere.** The button, tooltip, shortcuts sheet, docs and error messages all use the same words. For example, "Shortcuts and gestures" replaced two competing names.
7. **No brand in feature names.** "Layers", not "Pixiful Layers". The product name appears in the app title, the About text, the package and the docs, not on controls. In a host's app the editor is a guest, and host users may never see the product name.
8. **Form of the words:**
   - Sentence case ("Hide controls", not "Hide Controls").
   - Actions are verbs ("Erase selection"); things and modes are nouns ("Onion skin").
   - A trailing "…" only when the control opens a dialog that asks for more ("Export…").
   - Scale as a multiplier ("20×", not "2000%").
   - The UI uses British spelling ("color"), matching the existing interface.
9. **UI words and API words may differ.** The public API and host controller use precise terms developers expect, such as `cel`, `layer`, `frame`, `RGBA` and `policy`. The UI does not show those terms unless a plain line explains them. When they differ, record the pair in the glossary below.

### Checklist for a new feature name

- Would a first-time user understand it without a tooltip?
- Does it say what happens or what you get, in two or three words?
- Is it already used for something else in the editor or its docs?
- Does it read correctly next to the host's own buttons (for example, a host's "Save")?
- Does it work in the shortcuts sheet, an error message and the API docs?
- If it replaces a familiar term from other editors (Aseprite, Procreate), is the old term searchable in the docs or hint?

### Glossary

| UI word | Hint or meaning | API or technical term | Familiar from other editors |
|---|---|---|---|
| Clean lines | Removes the extra corner pixels as you draw | pixel-perfect stroke | Pixel-perfect |
| This area / Everywhere | Fill only the touching area, or every matching pixel | contiguous / global fill | Contiguous |
| Box / Same color | Selection shapes | rectangle / color selection | Rectangle select, Magic wand |
| Main color / Second color | Left-click and right-click colors | primary / secondary color | Foreground / Background |
| Merge with layer below | | merge down | Merge Down |
| Onion skin | Show the frames before and after, faintly | onion skin | Onion skin |
| New drawing | | new document | New sprite |
| Zen mode | Hide the controls; point at an edge to bring them back. Kept as the craft term by rule 4 ([zen mode](../design/zen-mode.md)) | zen mode | Zen mode (VS Code, Excalidraw, Pixelorama), Full screen (Procreate), Canvas only (Krita) |
| Save project | Keeps layers and frames | native project file | Save (.aseprite) |
| Export… | PNG, GIF or sprite sheet | export | Export |
| (a layer's image in one frame) | | cel | Cel |

Add a row whenever a feature gets a name that differs from its API or industry term.

## 5. Name ideas

Every product name considered so far, with duplicates removed. Groups run from most usable to least.

**Rank** is the combined rank out of 49 from section 1: the average of the GPT 6.2 Sol and DeepSeek V4.1 Flash rankings.

**Checks** were done on 2026-12-03 and only cover the US, using web sources. Trademark status comes from third-party copies of USPTO records (Justia, Markinton), not the USPTO database. Re-check before relying on any of them.

### Chosen and alternate

| Name | Rank | Notes |
|---|---|---|
| **Pixiful** | 28 | Current name. See sections 2 and 3. |
| **Bitiful** | 19 | Possible future switch. No US trademark found. A Chinese cloud-storage company (Bitiful, 缤纷云) owns bitiful.com and the `bitiful` GitHub org. A Solana memecoin uses the name. npm `bitiful` and bitiful.app, .dev and .io were free. |

### Checked, low risk

| Name | Rank | Notes |
|---|---|---|
| Pixpane | 2 | No trademark or product found. npm, GitHub org, .app, .dev and .io free. The nearest mark is PIXPAN (cameras, pending). |
| Pixilux | 11 | No trademark, product or repo found. The nearest mark, PIXELUX, is dead. npm, GitHub org, .app, .dev and .io free. |
| Bitloom | 3 | The only mark is The Bitloom Co. (curtains and quilts). npm and .io free; GitHub org, .com, .app and .dev taken. |
| DotLot | 9 | No trademark or product found. Generic phrase, so a weak mark. npm, GitHub org, .app, .dev and .io free. |

### Checked, usable with care

| Name | Rank | Notes |
|---|---|---|
| Pixease | 6 | A "PixEase" photo editor is listed online; its site no longer loads. |
| Spriteasy | 12 | "Spritesy" is a small sprite editor on itch.io; may call the Sprite drink to mind. npm taken; .com free. |
| DotSpot | 4 | Live DOTSPOT mark for power supplies; filed by several parties over the years, so a weak mark. |
| Pixilite | 16 | Live PIXLITE mark (one letter off) for LED controllers in class 9; "Pixelite" is a pixel tool on itch.io. |
| PixDraw | 17 | Too descriptive to protect; several pixel-drawing repos and a font already use it. |

### Checked, risky or blocked

The reasons are in the table in section 1.

| Name | Rank |
|---|---|
| Pixloom | 1 |
| Pixium | 5 |
| PixelSlate | 7 |
| Pixelot | 8 |
| Drawsy | 10 |
| Drawsome | 13 |
| Pixeloom | 14 |
| Pixetch | 15 |
| Spritely | 18 |
| Pixedit | 20 |

### Not checked

Ranked 21 to 49 in the combined ranking; no trademark or availability checks have been done.

| Name | Rank | Notes |
|---|---|---|
| Pixflow | 21 | The models split: GPT 3rd, DeepSeek 44th. Possibly an existing video-template company (Pixflow); not verified. |
| Pixelens | 22 | |
| Dotalot | 23 | |
| Dottle | 24 | Also a real word: the unburnt tobacco left in a pipe. |
| Pixcade | 25 | |
| Pixilot | 26 | |
| Pixiloom | 27 | Close to Pixloom and Pixeloom; would likely share their conflicts. |
| Pixeline | 29 | |
| Simpixel | 30 | |
| Pixelflow | 31 | Possibly an existing graphics library for Processing (PixelFlow); not verified. |
| PixElement | 32 | |
| Pixelayer | 33 | |
| SpriteBright | 34 | |
| Pixolot | 35 | |
| Pixeditor | 36 | Close to PixiEditor, an existing open-source pixel editor. |
| Bitflow | 37 | |
| Bitastic | 38 | |
| PixiDraw | 39 | May read as an add-on for PixiJS. |
| Pixelicious | 40 | |
| Pixezy | 41 | |
| Pixiplex | 42 | |
| PixelPik | 43 | |
| RasterFaster | 44 | |
| Simplixel | 45 | |
| Pixeloot | 46 | |
| Pixelcade | 47 | |
| Pixicade | 48 | |
| Drawtastic | 49 | |

### Stems for future names

Not names yet; starting points for new coinages.

- **Pixy-**
- **Pyx-**

### Rejected by the owner

These came from the first, metaphor-led round and were not ranked.

| Name | Idea behind it |
|---|---|
| Gingham | The checkered pattern behind transparent pixels |
| Quadrille | Squared graph paper |
| Pegboard | The board used for fuse-bead pixel art |

## 6. Tagline, description and GitHub topics

**Updated 12 December 2026.** Keep the original tagline. The README, GitHub About and npm use the full description. The app metadata and web manifest use shorter versions for artists.

> **Full of pixels, not tools.** A high-performance, minimalistic pixel art editor for the browser: draw and animate with just the controls you need, or embed it in any web app as a web component.

### Why this wording

The wording follows the usual advice for repository descriptions and product one-liners:
- Say what the project is and who it is for, in searchable category words.
- After the category, give one concrete differentiator. "Easy" or "intuitive" do not count.
- Keep the catchphrase under 15 words.

Sources:
- [Thenlie's readme guide](https://github.com/Thenlie/readme-generator/blob/main/readme-guide.md)
- [the arXiv study of GitHub descriptions](https://arxiv.org/abs/2110.13283)
- [Lenny's Newsletter on April Dunford's positioning](https://www.lennysnewsletter.com/p/positioning)
- [GitHub repository search](https://docs.github.com/en/search-github/searching-on-github/searching-for-repositories)

What each part does:
- **Catchphrase:** carries the feeling and plays on the name. It replaces a dense, tool-heavy editor with a canvas.
- **High-performance, minimalistic pixel art editor** names the category and highlights responsive editing. Tie speed claims to [measured workflows](../research/stack-refactor/26-historical-comparison.md) and name the comparison build.
- **Draw and animate with just the controls you need** describes the minimal interface from the artist's perspective.
- **Embed it in any web app as a web component** speaks to developers.

**Rejected drafts:**
- "Draw your first sprite in seconds…" led with a promise and buried the category.
- "an editor that explains itself" was vague.
- "A canvas full of pixels, not tools" does not read cleanly, because "full of" also applies to "tools".

### GitHub topics

GitHub allows 20 topics and always shows them in alphabetical order. They were picked for relevance, then checked against how many public repositories use each one. The counts come from GitHub repository search on 2026-12-03; the popular choice won whenever two topics overlapped.

| Group | Topic | Repositories |
|---|---|---|
| What it is | `pixel-art` | 9,552 |
| | `image-editor` | 1,405 |
| | `sprite-editor` | 158 |
| | `pixel-art-editor` | 91 |
| What you make | `animation` | 22,976 |
| | `gamedev` | 16,707 |
| | `gif` | 3,191 |
| | `drawing` | 3,008 |
| | `sprites` | 1,039 |
| | `spritesheet` | 701 |
| How it runs and embeds | `canvas` | 21,116 |
| | `browser` | 13,046 |
| | `zero-dependency` | 7,059 |
| | `widget` | 6,070 |
| | `web-components` | 3,915 |
| | `embeddable` | 453 |
| Goals | `simple` | 7,939 |
| | `lightweight` | 6,367 |
| | `minimal` | 4,645 |
| | `fast` | 3,462 |

**Choices between overlapping topics:**
- `web-components` (3,915) over `web-component` (1,159).
- `minimal` (4,645) over `minimalist` (2,449).
- `gamedev` (16,707) over `game-development`, which has more repositories (43,332) but repeats `gamedev`.

**Left out:**
- `javascript` and `typescript`: GitHub already shows the language.
- `pixel-editor`: repeats `pixel-art-editor`.
- `open-source`: carries little meaning.
- `pwa`: the app has a manifest but no offline service worker.
- `framework-agnostic`, `aseprite` and `library`: lower value than the topics kept.

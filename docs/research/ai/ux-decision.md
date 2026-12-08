# AI in Pixiful: the UX decision

Status: decision proposal, 2026-12-06. This is the adversarial review of two candidate designs for the board card **Add an AI prompt surface to the editor**. Design A is [ux-research.md §8](ux-research.md#8-recommendation-for-pixiful). Design B is the orchestrator's counter-proposal, a Generate tool. The final spec is a hybrid built mostly on B. It is written so an implementer can build it without asking further questions. Owner approval is still needed: it adds an eighth rail tool, though only for people who turn AI on.

**Amendment, 8 December 2026 (owner).** The off state below no longer exists for people. Where this record disagrees, this wins ([ai-providers.md ruling 61](../../architecture/ai-providers.md#rulings-that-amend-this-spec-orchestrator-6-december-2026)):

- With the `ai` option, the Generate tool is in the rail from the start; the `ready` hint is gone. The menu row "Generate with AI…" is gone too. A **Main ▾ › AI** submenu (after Palette, before Help) holds **Generate…** (P while the tool shows), **AI providers** (when a provider takes a key) and a **Use AI** checkmark ("On this device").
- **Use AI** is the off switch. Off hides the tool, frees P and drops it from the shortcut sheet; the editor saves it on the device (`localStorage["pixiful-ai-off"]`), and only the person changes it. Generate… turns it back on.
- With no provider ready, Generate shows the normal bar with "Generate asks for an AI key first." (or the host's signed-out line). Generate with words opens the key dialog, whose main button reads **Save and generate**, followed by the first run's price when the provider states one ("Save and generate 1–2¢"); one press saves and runs those words.
- Prices drop the "≈" ("1–2¢", not "≈ 1–2¢") and are always muted: label-2 color beside the bar's button (replacing round 6's label color), and regular weight in a slightly dimmed on-accent color inside a filled button (`.btn-price`, still 4.5:1 against the fill). Host-only: Generate calls the host's sign-in, then runs.
- The dialog's **Turn off AI** is now **Remove all keys…** and no longer hides Generate.
- Phones: every visible rail tool keeps a 44 px target on touch; when they don't fit, the rail falls back to the tools popover (round 6 item 13 is resolved).

Inputs: PRODUCT.md, [design principles](../../design/design-principles.md), [workspace layout](../../design/workspace-layout.md), [menu guidelines](../../design/menu-guidelines.md), [ux-research.md](ux-research.md), [tech-stack.md §3](tech-stack.md#3-can-each-provider-be-called-directly-from-the-browser) and [codebase-integration.md](codebase-integration.md). I also tested the running app at 800×600 and at 280×280, with the Select tool, the selection actions, the main menu, the compact tool picker and the compact options popover.

---

## 1. What the live app taught me (facts that decide this)

1. **The options bar has one meaning: it shows what the current tool does.** In the code (`fillOptions`, `src/ui/workspace.ts`), the bar shows the tool's main option and any option that is switched on. The ▾ popover on the tool glyph shows every option. Selection actions (flip, rotate, crop, erase) appear only for Select and Move. Deselect × appears for any tool while a selection exists. There is no other bar state today.
2. **Edit is a submenu.** "Edit › Generate…" is therefore *two* clicks deep (Main ▾ → Edit → row). Design A's only way to create on an empty canvas is that path.
3. **A selection survives tool switches.** `setTool` commits a floating block, but it does not deselect. A box drawn with Select is still there when another tool is picked.
4. **At 280×280 there is no options bar and no rail.** The rail collapses to one tool button that opens a **4-column picker grid**. Seven tools leave one empty cell, so an eighth fills the grid exactly. The tool options become a glyph ▾ in the bottom dock, which opens a popover. Selection actions float as a small group just above the dock. Any AI surface for compact must live in that "above the dock" slot. A swapped options bar cannot be used, because there isn't one.
5. **Free single-letter shortcuts.** `RESERVED_KEYS = "abcdefghilmnosuvwxyz"`, so the free letters are J, K, P, Q, R and T. PixelDoll already uses **J** (Joints host tool). R and T are Aseprite's Blur and Text, and Aseprite habits matter here. **P** is unused in `onKey`, is not a browser shortcut on its own (Ctrl+P is), and is a mnemonic for *prompt*.
6. **Ctrl/⌘+Shift+A is taken twice.** Pixiful's `k === "a"` branch ignores Shift and selects all. Chrome also uses that chord for tab search. Any chord on A is out.

---

## 2. First-use stories, walked through both designs

**Story 1: "I have no key yet."**
- A: Main ▾ → Edit → "Generate with AI…" → setup dialog.
- B: the same row, the same dialog.
- Tie. Both cost one menu row when AI is off, and nothing in embeds.

**Story 2: "Make me a sword sprite" on an empty 32×32 canvas, key already set.**
- A: there is no selection, so no selection action. The user must know Main ▾ → Edit → Generate…, or the shortcut. The options bar then swaps into a prompt bar with a scope chip reading "New layer, 32×32". The user types and clicks Generate. A result floats, and Done commits it.
- B: the Generate tool sits in the rail, visible. The user clicks it, the bar shows a prompt field, and they type "a sword", press Enter, then click Keep.
- **B wins clearly.** In A the most common first request (create from nothing) has the most hidden entry.

**Story 3: "Add a hat to my character."**
- A: press M and drag a box over the head. The selection actions gain "Generate…". Click it, and the bar swaps (the flip and rotate buttons vanish). Type, then Generate.
- B: click Generate (or press P), drag a box over the head, type "a red wizard hat", press Enter.
- **B is one concept shorter.** A user who already made a box with Select keeps it, because selections survive tool switches. They just click Generate.
- Both designs need the AI to *see the character*. Otherwise the hat is generated blind. B as written ("empty area → create") would get this wrong when the box covers empty space above the head. The spec below fixes the rule.

**Story 4: "That's not right, try again / go back to drawing."**
- A: Esc must first close results, then the bar, then the selection: three Escape layers plus a × that means "close the bar". The options bar no longer reflects the current tool, so pressing B for Pencil while the bar is open has to define an exit.
- B: press B. The Pencil's options appear, as they do for every tool, and the prompt waits in the Generate tool for when the user comes back. Nothing new to learn.

---

## 3. Verdict: a hybrid, mostly B

| Question | A (action + swapped bar) | B (Generate tool) | Decision |
|---|---|---|---|
| New concepts for the user | Prompt bar *mode* over the options bar, its × and open/closed state, scope chip, thumbnail strip, floating Done | One tool | **B** |
| Consistency with Pixiful idioms | Breaks "the options bar shows the current tool" | Same as Shapes and Select: pick a tool, drag, set its options in the bar | **B** |
| Discoverability once on | Hidden behind a selection or a two-level menu | Visible in the rail, with a tooltip and a shortcut | **B** |
| Chrome when off | One Edit row (plus a View toggle) | One Edit row | Tie; the View toggle is dropped (§4.1) |
| Chrome when on | None permanent | One rail button | A, but on is the user's explicit choice |
| Compact 280×280 | Bottom sheet replacing the dock (new surface) | 8th cell in the existing picker grid, plus a prompt group in the existing selection-actions slot | **B** |
| Esc and tool switching | New layered rules | Existing rules (field Esc blurs; canvas Esc cancels, then deselects) | **B** |
| Implementation cost | New bar state, Escape layering, selection action, strip, bottom sheet | One rail entry, an options branch and the Select box gesture reused; see §9 | **B** |
| Respects "seven tools always on screen" | Yes | Adds an 8th *only after opt-in*, exactly as host tools already do | A, with the principle amended |

**Taken from A:**
- the one-row off state;
- embeds show nothing unless the host opts in;
- one result per run, with Try again;
- Enter/Esc mirroring the floating block;
- plain error copy;
- the provider and model chip in the bar.

**Taken from B:**
- the tool;
- the options bar *is* the prompt bar;
- the canvas box is the scope (no scope chip);
- no verb chips;
- prompts survive tool switches.

**Rejected from both:**
- A's selection action "Generate…" (redundant once the tool exists and selections persist);
- A's View › Show AI features (a row to hide a row);
- A's thumbnail strip (‹ › arrows do the job in 64 px);
- A's Animate "Generate frames…" (out of v1);
- B's "area with pixels → edit, empty area → create" (wrong for Story 3, see §5.2).

---

## 4. Entry points

### 4.1 AI off (no key and no host provider)

*(Superseded 8 December 2026; see the amendment at the top. Without a key the tool shows anyway, and the menu row is gone.)*

- **Standalone:** one row in **Main ▾ › Edit**, in its own group placed *before* the "Erase selection" group (destructive rows stay last):
  `Generate with AI…` (no shortcut shown). It opens the **setup dialog** (§8).
- **Embedded:** nothing, unless the host passes `options.ai` (§10). Without it, no row, no tool and no shortcut.
- No badge, no first-run promotion, no sparkle, no View toggle. The whole cost is one menu row inside a submenu. A switch to hide a single submenu row adds a concept to save one line. If AI later grows more off-state chrome, revisit this.

### 4.2 AI on (a key is set, or the host supplies a provider)

1. **The Generate tool**, the last button in the rail. It sits after Move and before any host tools.
   - Icon: the vendored `wand` (Lucide wand-sparkles). Not the `global` sparkles, so it reads as a tool rather than a promotion.
   - Tooltip: `Generate | P | Describe something and let AI draw it`.
   - Shortcut **P**. If a host tool already claims P, the host wins and Generate shows no letter. P is *not* added to `RESERVED_KEYS`, because that would break hosts while AI is off.
2. *(Now Main ▾ › AI › Generate…, 8 December 2026.)* **Main ▾ › Edit › `Generate with AI…`** stays in the same place and keeps the same label. It now shows `P` and **selects the Generate tool**, so a path learned during setup keeps working (menu guidelines: stable paths).
3. **Shortcuts sheet:** a row "Generate with AI: P" under the tools group.

There is no selection action and no toolbar or document-bar button.

---

## 5. The Generate tool

### 5.1 Canvas gesture = scope

- **Drag** draws a box. It is the *same* rectangular selection the Select tool's Box mode makes (same marquee, same keyboard crosshair: arrows, then Enter twice). A box made with Select earlier, or with Select all or Same color, is used as is, including irregular selections, which act as a mask.
- **No box** means the whole picture.
- Esc on the canvas deselects, which returns to "whole picture". This is the existing Escape order.
- Shift-drag makes a square (as Shapes does). Arrow-key nudging of a box works as it does today.

### 5.2 What gets sent (inferred, never asked)

- **The picture is "empty"** when every visible layer of the current frame is fully transparent. Then the operation is **create**. The result size is the box size, or the document size when there is no box.
- **Otherwise the operation is change**, *even if the box covers empty pixels*. The AI receives the flattened visible picture (what the user sees) plus the box as the area it may change.
  - Mask-capable models: PixelLab inpaint, OpenAI edits with a mask.
  - Gemini has no mask, so it gets the whole picture and the prompt, and Pixiful keeps only the pixels inside the box.
  - This is what makes "add a hat" fit the character.
- Create always asks for a transparent background (natively where supported; Pixiful keys out a flat background otherwise).
- An empty prompt is never sent. Pressing Generate with an empty field focuses it and shows the hint "Describe what you want first." The button is not disabled.

### 5.3 The options bar (desktop and roomy embeds)

The layout follows the existing rule: [tool glyph ▾] [main controls] [| deselect ×].

```
Idle, no box, empty canvas
┌──────────────────────────────────────────────────────────────────────────┐
│ [✦ ▾] │ [ Describe what to draw…                    ] [PixelLab ▾] [Generate] │
└──────────────────────────────────────────────────────────────────────────┘

Idle, with a box
┌────────────────────────────────────────────────────────────────────────────────┐
│ [✦ ▾] │ [ Describe what goes in the box…            ] [PixelLab ▾] [Generate] │ ✕ │
└────────────────────────────────────────────────────────────────────────────────┘
                                                                     (✕ = existing Deselect)

Generating
┌──────────────────────────────────────────────────────────────────────────┐
│ [✦ ▾] │  a red wizard hat                                           [Stop] │
└──────────────────────────────────────────────────────────────────────────┘

Results (Generate becomes Keep; the field stays editable)
┌──────────────────────────────────────────────────────────────────────────────────┐
│ [✦ ▾] │ [ a red wizard hat               ] [‹ 2 of 3 ›] [Try again] [Discard] [Keep] │
└──────────────────────────────────────────────────────────────────────────────────┘

Error (inline, replaces the status; the field is kept)
┌──────────────────────────────────────────────────────────────────────────┐
│ [✦ ▾] │ [ a red wizard hat ]   ⚠ PixelLab rejected the key.  [Fix key]  [Generate] │
└──────────────────────────────────────────────────────────────────────────┘
```

- **Prompt field:** a single line that takes the bar's free width (round 6; it was capped at about 340 px), at every width without overflow. Focused on a fine pointer, it grows over the canvas to three lines when the words overflow, then scrolls; see Round 6 in §6. It is a plain `<input>`, so existing field rules apply: keys go to the field, and Esc blurs it. **Enter = Generate** while idle, and Enter = Keep in the results state if the field is unchanged. If the text was edited, Enter generates a new result into the same set.
- **Placeholder** (this is how the scope is explained, with no chip):
  - empty canvas, no box → `Describe what to draw`
  - drawing, no box → `Describe a change to the whole picture`
  - any box → `Describe what goes in the box`
- **Model chip** (`PixelLab · Fast`). This is the tool's "main option", like Size for Pencil. Round 6: it is a label, not a button; the tool's ▾ is the one door to the settings, so the bar no longer has two controls that open the same popover.
  - It stays in v1 for one reason: it shows *who receives the data and who bills you*. That is a trust surface, not a power-user control.
  - The label is the provider name only. The model name appears in the menu.
  - Hidden below about 700 px wide; the picker is still in the ▾ popover.
- **Generate** is the bar's single primary (blue) button.
- **Generating:**
  - The field turns read-only and stays readable; the button reads **Stop**. Round 6 removed `Drawing… N s` from the bar: the elapsed time is on the canvas tag (`20 × 18 · 12 s · usually ~20 s`), next to what is changing. If an adapter reports a fraction or a queue place, the tag shows that instead.
  - Presses on Stop are ignored for the first 600 ms of a run, so a double-click on Generate starts exactly one paid run.
  - **Stop** aborts the request and cancels PixelLab background jobs. The toast says: `Stopped. PixelLab may still bill for this request.` Use the provider's name. (Round 6 QA: this is the shipped wording, shared with the timeout message and Stop's tip, "The provider may still bill for it".)
  - Esc does *not* stop, because a stopped request can still cost money and loses the result.
- **Results** are described in §6.

### 5.4 The ▾ popover (all options, the existing "full" options pattern)

```
┌ Generate ─────────────────────────────────┐
│ Model                                     │
│  ● PixelLab · Pixel art (Pixflux)         │
│    Pixel-native · billed by PixelLab      │
│  ○ PixelLab · Pro                         │
│  ○ OpenAI · GPT Image mini                │
│    Converted to pixels · billed by OpenAI │
│  ○ Gemini · Nano Banana                   │
│    Converted to pixels · billed by Google │
│ ───────────────────────────────────────── │
│ Colors   [ My palette | Its own colors ]  │
│          Uses only colors in your palette │
│ ───────────────────────────────────────── │
│ AI settings…                              │
└───────────────────────────────────────────┘
```

- Model rows are radio rows, grouped by provider, with one muted fact line.
- Only providers with a key (or the host's provider) appear. "AI settings…" adds the others.
- **Colors** is a two-way segmented control, following the Fill tool's "This area | Everywhere" pattern.
  - Default **My palette**: results are snapped to the document palette. PixelLab gets it natively as `target_palette`.
  - **Its own colors** keeps up to 16 colors (`medianCut`) and does *not* change the palette.
  - Switching re-processes the results already on screen locally, with no new request. That is the "is snapping visible?" answer: one click away, never in the bar, and the preview always shows exactly what Keep will write.
  - Bar rule: like Mirror, the bar shows the option only when it is not the default. Its own colors shows a small `Own colors` toggle chip in the bar while it is on, so the state is never hidden.
- "AI settings…" opens the setup dialog (§8). It is hidden when a host supplies the provider.
- If the provider reported a cost for the last result, a muted line reads: `Last result: about $0.01, billed by PixelLab.` There is no cost display anywhere else in v1.

---

## 6. Results, preview, commit and undo

- **One result per run.** **Try again** reruns the same prompt and adds a result. Editing the prompt and pressing Generate also adds to the same set, so results with different wording can be compared. The cap is 8; the oldest drops off.
- **‹ 2 of 3 ›** steps through the results, and so do the ← and → keys while the canvas has focus.
- **Preview:** the current result is drawn over its area as a viewport overlay. This is integration option 1, with no history entry while previewing. The rest of the canvas stays visible; a box shows one quiet line just outside it instead of its marching outline, so the patch's edges show.
  - There is no canvas hint pill (the build never shipped one; Generate hides the generic `start-hint`). The results bar says what to do: Keep's tip names Enter, Discard's names Delete, and the live region says `Enter keeps, Delete discards.` when results arrive.
  - Deselect × is hidden while results show, so the area cannot change under the result.
- **Keep** (Enter):
  - One undo step, labeled `Generate “a red wizard hat”` (an action's own name for an action). A box or a new picture adds a **new layer above the layer it read from**, named `Generated: ` and the prompt's first four words, at most 24 characters (`Generated: a red wizard hat`; an action without words names it after the action, `Generated: Remove background`). A layer edit replaces that layer's pixels.
  - Pixels are written only inside the area. **Pixels identical to the snapshot are left transparent**, so the hat layer holds just the hat.
    - Exact with PixelLab inpaint, which preserves pixels outside the mask.
    - Noisier with converted models; that is accepted.
  - **The layer the run read from stays active** (ruling 2), so the next request changes the same art, not the result's new layer. Keep opens no panel and moves nothing on screen; a toast says `Added as a new layer` with **Show**, which opens Layers (round 6 QA, D1). The results set is cleared, and the prompt text stays for the next idea.
  - Undo removes the layer and, since round 6, brings the results back to choose again; Redo keeps it again and clears them. Any other edit in between forgets them.
- **Discard** (Delete or Backspace with results, or the Discard button) clears the set. The prompt text stays, and Ctrl+Z (or the toast's Undo) brings the results back while nothing else has changed. **Esc never discards** (round 6 QA, F4): every result was a paid request, so Esc only leaves the field or bar for the canvas and says `Enter keeps, Delete discards.` Stop is never on Esc either.
- **No layers capability** (e.g. a host with `fixed-structure`): Keep writes into the active layer through the area mask as one step (copy `Editor.deleteSelection`'s edit pattern). The label stays **Keep**. If the active layer is locked, hidden or outside the host's write boundary, the existing refusal message appears and nothing is lost.
- **Switching tools** with results or a running job:
  - Nothing is lost. The preview hides, and the job keeps running.
  - The Generate rail button shows a small progress ring while a job runs, then a dot when a result is ready.
  - The live region announces `AI result ready`. Coming back to Generate restores the preview.
  - Drawing in between is allowed. Keep still uses the area and frame captured at submit.
  - If the document was replaced or the target frame was deleted, the result is dropped with the toast `A different drawing is open, so the AI result was dropped.` (round 5: one wording)
- **Round 5 changes from the live pass** (ai-providers rulings 43–58):
  - A create on a blank drawing (one empty, visible, unlocked layer) draws into that layer instead of adding one above an empty Layer 1.
  - A result that matches the drawing keeps nothing: Keep says `No changes to keep.` and the results close.
  - Edit all frames and Copy look on more frames than one run takes run in parts; the price says `· 2 parts` before anything is sent.
  - A failed paid job says what it cost; Try again with Pro Flash gets a new seed, so it really is another result.
  - While it runs or results show, the read-only words shrink first, so Stop and Keep never leave the bar.
- **Round 6 changes** (from a live audit of 15 PixelLab runs, an advocate's case for the owner's ideas and a minimalist red team):
  - **Focus (replaces the earlier rule that P focused the prompt):** P selects Generate and leaves focus on the canvas, so the next tool letter picks that tool instead of typing into the field. The field takes focus only on a deliberate act: a click, `/` or Enter on the canvas. Esc in the field returns focus to the canvas.
  - **Re-run:** Try again or a new prompt keeps the shown result and the strip on screen, with one pending thumbnail, so paid results never vanish while the next one draws. The canvas zoom never changes when the strip appears or goes: the strip sits under the bar and becomes a column 12 px beside the art (round 6 QA) when a row would cover the art (this replaces the round 5 refit, which zoomed the art out to make room).
  - **Keep** leaves the words in the field so a follow-up can build on them; undoing Keep brings the results back (see Keep above). The "AI result ready · Show" offer goes once the results are kept or discarded.
  - **Prompt:** the field takes the bar's free width; an armed action's chip shows its full name; Deselect × is the bar's last control, so two × never sit side by side. Focused on a fine pointer, the field grows over the canvas to three lines when the words overflow (two when a box sits near the top, so the box stays visible), then scrolls; it collapses on blur and never grows while running or with results. Pasted newlines become spaces; Enter sends (not while an IME is composing).
  - **Canvas tag:** a small, non-interactive tag on the box's corner or the canvas's names what Generate changes (`20 × 18`, `Whole picture`, `Layer 2`, `New`); while running it adds the time against the model's usual time (`20 × 18 · 12 s · usually ~20 s`), then `1:01 · taking longer than usual` past the range (round 6 QA wording). It sits outside what it names: above it, else below or beside it, never over the box's art, and never wider than the canvas (longer words end in "…"); only with no room around it does it move just inside the corner. It hides with results, has no motion, and the field's description says the same scope for screen readers. The usual times come from live runs (64 × 64, round 6): Fast ~20 s (12–29 s, one 55 s), Better ~25 s (19–27 s), Best ~70 s (63–82 s); the tag says `Taking longer than usual` past 60 s on Fast and Better and past 150 s on Best. Actions have no measured time and only count.
  - **Results count:** when there are more results than the strip shows (Best returns 16), the bar shows `3 of 18` and the strip fades at the ends that have more.
  - **Polish:** on phones the run button is an arrow, not a second wand under the Generate tool's; the price is 12 px in label color; tips stay off the problem card and the strip; after a failure Try again's tip names only the price; the empty-prompt hint is in label color, not error red.
  - **"Finish my sketch" is not an example (live check failed):** a rough outline of a house on 64 × 64, sent to PixelLab Fast as "finish my sketch", came back unchanged as a layer edit (27.5 s, $0.007) and as a box edit drew an unrelated character over the outline (29.3 s, $0.010). An example must work for most people the first time, so the list keeps its current entries; revisit with PixelLab's sketch-to-image endpoints, if they come.
  - **Checked on a device (7 December 2026, Android phone, Chrome 158, 448 × 891 CSS px):** the on-screen keyboard leaves the bar docked above it with about 330 px of page above the field, so the prompt now grows on touch too, never past the visible page (it refits when the keyboard opens or closes). Real taps and typing went through the phone's own input: the keyboard opened on the field, its Enter sent, Stop and the results showed, and a long press on a rail button opened no tip. The same pass found the bar folded behind Tool options at that width, because the dock asked for its clipped width plus 2 px even when nothing was clipped; it now asks only when the content overflows.
  - **Attached pictures (shipped 7 December 2026, replacing the deferral):** paste a picture into the focused prompt (Ctrl+V elsewhere still pastes into the canvas), drop it on the bar, or use **▾ › Attach picture…** (works on phones; no new bar button). Each shows as a small token with × (44 px targets on touch; on a phone the tokens scroll inside 92 px). Attaching is never refused for the model or the box (only past 8 pictures); pictures a request can't use stay, dimmed, and their tip says why in plain words, with no model names or sizes. Pictures are sized in the browser to at most 512 px (pixel art drawn at a whole scale keeps one pixel per block; anything else is averaged) and tiny ones (under 64 px) are scaled up whole. On PixelLab, a create's pictures each have a **Use as: Look / Content** choice (default Look): Better takes 1 look, Best 4 content pictures and 1 look; Fast takes none; an edit takes them as described below (Fast none, with a reason; Better one; Best up to 3 and a look). When the chosen tier can't use what is attached, the bar moves up to the lowest tier that can and says "Switched to Best to use 3 pictures." with **Undo** (keep the chosen tier, pictures dimmed); removing the pictures or a box that can't use them goes back; picking a tier by hand makes it the choice; it never moves to a lower tier or turns an edit into a create, and refuses (saying why) when the canvas is too big for that tier. Tiers that can't use the pictures are disabled in the picker with a one-line reason. The price shown and Try again are the tier that runs. OpenAI takes up to 4 as further `image[]` (a create with pictures goes through `/images/edits`), Gemini up to 3 as further image parts, with no tier switching. What each model takes comes only from its `attachments` data (docs/architecture/ai-providers.md §4.1). Session-only: never in the drawing, its history or storage; Turn off AI clears them. The notice says pictures go to the provider too. OpenAI and Gemini are untested live (no keys); their tests check the request's shape.
  - **Pictures when changing art, captions, and a box over nothing (7 December 2026, after live probes):** Better uses one picture with the words on a layer (or restyles with it alone) and, with or without words, on a box (the picture beside the box as the inpaint's context), Best one through its reference edit or up to 3 and a look through a redraw with the art first; Fast none, so the bar moves up. Each picture can carry an optional caption ("What is this for?", ≤ 120 characters, session-only): its own description where the endpoint has one, else a "Picture: …" line after the prompt. A box where the active layer has no pixel inside the mask is a create at the box (other layers aren't context), kept inside the mask.
  - **Tiers per request (shipped 7 December 2026):** one Fast / Better / Best control (labels from the provider's data). Tiers that would run the same thing for the request show as one choice, so Make it move (Fast: text animation up to 16 frames; Better and Best: up to 40, merged from Make a long animation) offers Fast / Best, and an action every tier runs the same shows no control. A tier that can't run here is disabled with why, never merged. The stored tier stays when its choice is pressed, else the choice's cheapest is stored, so a merged choice never raises a later price silently; a request with three choices shows the stored one again. OpenAI's tier sets its API quality (the separate Quality option is gone) under its model picker; Gemini has no tiers.
  - **The Same color (Wand) selection drives Generate (C, shipped):** W no longer turns Generate off; a click selects a color area, which Generate changes through its mask like a box. No new tap gesture was added inside Generate, so tap-to-deselect is unchanged, and the existing size limits and messages apply (a small island is padded to the model's minimum; Shift's every-instance selection can make the window the whole canvas, which the canvas tag and price show). The Object (connected island) mode stays the Later answer to "tap a thing".
  - **Several areas with one prompt (B): rejected for now.** Additive selection is a Select tool feature (move, copy, delete, crop and outline would all need disjoint unions); Shift is already taken (Wand's every-instance, a square box); one prompt over two distant boxes sends their bounding window, so the price tier, the wait and a model that draws "hat and sword" in both areas all grow, and people read two boxes as two jobs. If Select gains additive selection, Generate takes the union mask with no AI work.
  - **Per-area prompts and numbered markers (D): still rejected.** No provider takes a prompt per region, painted numbers fill most of a 16–64 px sprite and get drawn into the result, and faking it as several runs multiplies cost and wait with seams between them.
  - **Rejected:** tap-to-target (a tap on an empty pixel makes a padded box; repeated taps grow it to the part, object and layer). It breaks tap-to-deselect, PixelLab's 16–32 px minimum swallows small sprites, and a finger jitters at high zoom. Its useful core is a Later card: an Object (connected island) mode in the Select tool, which Generate then gets for free. Also rejected: a scope chip in the prompt (the canvas tag shows the scope without bar width or a third ×), numbered markers and multi-region prompts (no provider takes per-region prompts; marks are unreliable at 16–64 px; segmentation models are tens of MB and photo-trained), and a continuous variation slider (it makes off-palette colors). Later experiments: OpenAI `markup` or a Gemini annotated copy built from the mask, and growing the inpaint mask 1–2 px.
- **Round 6 QA rulings** (desktop, touch and design QA of the round 6 build, with live PixelLab runs; each has a regression test in `test/e2e/ai-qa6.spec.ts`):
  - **Must fix:**
    1. Setup ends with focus on the canvas, and one Esc in the field closes the Try one list and leaves the field (D2, F6).
    2. Esc never discards results; Delete and Backspace do, and Ctrl+Z brings discarded results back while nothing else changed (F4).
    3. A fully transparent result is never offered: when every result is empty the empty-result message shows at once with what it cost; when only some are, they are left out and the bar says how many (F2). Live: two Fast box runs over empty areas came back drawn, so the QA's empty answers were the provider's, not Pixiful's clipping.
    4. Keep as a new layer opens no panel and moves nothing; a toast offers **Show** (D1).
    5. A result column sits 12 px beside the art, level with the box, clear of every panel, bar, card and message; 16 or more results take two columns (F1, D4).
    6. A phone's or small embed's results bar fits inside its capsule with 44 px targets; Discard says its word where it fits and is a trash can (never a ×, which reads as Deselect) where it doesn't; ‹ › give way to the count (H1, H2, D9). Stop's accessible name is exactly `Stop`.
    7. A cancelled marquee (a second finger, Esc mid-drag) restores the selection it started from, never a 1 × 1 box.
  - **Should fix:**
    8. On a wide editor the count opens every result as a grid by the bar, up to 8 across; Esc closes it back to the count (F3).
    9. A box edit's thumbnails show the box and 2 px around it; a new picture's or a layer's show the whole canvas (D3).
    10. The canvas tag sits on the chrome's own plate (`surface-solid`, `label`, `shadow`, a capsule), in both themes; hosts restyle it with `--pixiful-ai-tag-background`, `--pixiful-ai-tag-color` and `--pixiful-ai-tag-shadow` (D5).
    11. The tag reads `12 s · usually ~20 s`, then `1:01 · taking longer than usual`; it is never wider than the canvas and never covers the box's art. While a run works its box is outlined in accent ants that march faster (still, but accent, under reduced motion), so waiting never looks like idle (D6, F5, M6).
    12. No tooltips from touch presses or on devices without hover unless the keyboard moved focus; after a click, a control that slides under the still pointer shows no tip until the pointer moves (D7, F10).
    13. Popover rows and controls are 44 px targets on coarse pointers (M1). **Not fixed:** the rail's tools measure 42 px at 375 px because the eighth tool (Generate) needs 8 × 44 = 352 px and the dock solver gives the rail 351 px (its 12 px gutters); the rail's existing shrink (to 34 px at most) applies. Widening it means changing the dock solver's gutters, a shared layout change left for its own card. **Resolved 8 December 2026:** each visible rail tool keeps at least 44 px on touch; narrow screens fall back to the tools popover.
    14. A sheet the person opened stays open as the next result arrives (M3).
    15. On a phone with two or more results, **Change the words** (a T glyph) brings the field back for a reworded try; the results stay and the new one joins them; leaving the field unsent goes back to them. Under 340 px it takes Before's place (holding the count shows the picture before, as Before does). An action without words has none to change (M4).
    16. A phone's result sheet is as wide as its results and opens in empty canvas, above the dock or under the top bars, as tall as that room; only with no room does it cover the art. The zoom never changes (M5, keeping the A3 no-refit rule).
    17. Words, placeholders and the read-only prompt that don't fit end in "…", never mid-letter: the words show on top of the field while it isn't being typed in (M7, F9).
    18. An action's results keep its chip (without ×), with the controls at the bar's end as Generate is (F7).
    20. Keep's and Try again's tips say `This one: 0.6¢ · Again: 1–2¢` from the cost the provider reported; a tip's dot never ends a line (D10).
    21. `PixelLab · Fast` is evenly spaced (another tier's room goes after the name), and the price keeps at least 6 px from the field (D8).
  - **Low:** a scrolling grown prompt shows whole lines only, follows a paste to its caret and says when a paste was cut at 1,000 characters (F8); `Describe what you want first.` goes once the person types or leaves the field, and its shake ends; the Try one list is as wide as its rows (at least 240 px), not the whole field (F13); tips wrap with `text-wrap: pretty` and prices hold together (`≈ 1–2¢ per run`); the current thumbnail's ring is a 2 px outline inside a 4 px padding; the ready dot is 10 px of `label` with a 2 px surface gap; in forced colors the field and the tag keep a 1 px edge; the phone results group is centered.
  - Item 19 is part of 6.
- **Provenance:** v1 sends `{ prompt, provider, model }` to the host through `onActivity` and makes no project-format change (ai-providers §0.9 rules on this). Storing it with the layer, plus a "Use this prompt" action, is a separate card.

### 6.1 Progress while a run works (ruling, 7 December 2026)

The owner asked for progress that is visible somewhere while a run works, and for the picture itself to show it where possible. A provider reports no trustworthy amount (PixelLab's `progress` ended at 0.60 on finished jobs and crawled near 0.2 for most of a 75 s run), so nothing fills against time.

- **Stop shows activity, not an amount.** A 16 px square inside a thin spinning arc (the rail ring's spin) sits before the word `Stop` on wide bars and alone on phones, where it is a 44 px target like the arrow. Both fit in Generate's width, so nothing in the bar moves. The accessible name stays `Stop`, the 600 ms guard stays, and under reduced motion the arc is still. Generate stays a word on wide bars. No filling or time-based border: a provider that ever reports a trustworthy fraction already shows it on the tag (`NN%`).
- **Away from the tool**, the rail button's name and tip read `Generate (working, 0:42)`, redone once a second at most.
- **Taking longer:** when the tag turns to `taking longer than usual`, the live region says `Taking longer than usual` once per run.
- **The picture so far (PixelLab):** when a job's poll carries an image, core cleans it up as it does a result (crop from the padded canvas, fit, background, box, palette) and the surface draws it at 60% opacity where the result will land. The tag reads `New · 14 s · preview`. It is never a result: no Keep, no strip; it goes when results arrive, on Stop and on an error, and hides with the rest of the preview under another tool. PixelLab's `progress` number is never shown. Live (7 December 2026, 32 × 32): only `edit-image-pixen` (a Fast layer or box edit) sends one mid-run, as `message_progress_image` with `last_response.image`, about 12 s into a 20 s job, then repeats it until done. Fast create (`create-image-pixflux`, `create-image-pixen`) and the Fast box edit (`inpaint`) answer at once with no job; Better (`create-image-pro-flash`, `inpaint-image-pro-flash`) sends no image until done; Best (`generate-image-v2`, `inpaint-v3`) sends its final images with `message_done` while the job still reads `processing` (34 s before `completed` for `generate-image-v2`), so that last stretch shows the first result faintly. The handling is generic: an endpoint that never sends an image never shows one.
- **Follow-up, not built:** OpenAI GPT Image can stream partial images (`stream: true`, `partial_images` 1–3, SSE `image_generation.partial_image`), but each partial costs about 100 more image output tokens, so the price line would have to include it, and it needs an SSE reader in the OpenAI adapter. Deferred until it can be priced and tested with a key.

---

## 7. States, summarized

| State | Rail | Bar | Canvas |
|---|---|---|---|
| Off | No Generate button | n/a | n/a (one Edit row) *(Amended 8 December 2026; see the amendment at the top.)* Now only Use AI off: no button, Main ▾ › AI stays |
| Idle | Generate button | Field + model chip + price + Generate | Box or whole picture; tag names it (`20 × 18`, `New`); no pill |
| Generating | Progress ring on the button; away, its name and tip carry the time (`Generate (working, 0:42)`) | Read-only field, model, price, Stop with a square in a spinning arc | Box stays and can't change, its outline in accent ants; tag `20 × 18 · 12 s · usually ~20 s`; a picture so far at 60% with `· preview` when the provider sends one |
| Results | Dot (10 px) when another tool is active | Field (an action: its chip), ‹ n of m ›, Before, Try again, Discard, Keep; phones: Change the words, n/m, Before, Try again, Discard, Keep | Overlay preview; no tag, no pill |
| Error | – | Inline message + one action; Generate stays | Unchanged |
| Key missing or removed while on | Button stays | Bar shows `Add a key to start.` [Add key]. *(Amended 8 December 2026; see the amendment at the top.)* Now the field and Generate with `Generate asks for an AI key first.`; Generate opens setup | – |

**Error copy** (plain words, provider named, one next step):

| Cause | Message | Action |
|---|---|---|
| 401 / invalid key | `PixelLab rejected the key.` | `Fix key` |
| OpenAI opaque `TypeError` (see tech-stack §3) | `OpenAI refused the request. Check the key, or try again later.` | `Fix key` |
| Out of credit / 402 / quota | `Your OpenAI account is out of credit.` | `Open OpenAI` ↗ |
| 429 | `PixelLab is busy. Try again in a minute.` | `Try again` |
| Area too small or large | `PixelLab can change 16 to 200 pixels across at once. Draw a smaller box.` | – |
| Network | `Couldn't reach Gemini. Check your connection.` | `Try again` |
| Content refusal | `Gemini declined this prompt. Try different words.` | – |

Generate is never disabled without a visible reason.

---

## 8. Key setup dialog (standalone only)

This uses the existing modal `dialog()`. It is the only modal in the feature. It opens from Edit › Generate with AI… while AI is off, from "AI settings…" and from "Fix key" or "Add key". *(Amended 8 December 2026; see the amendment at the top.)* It now opens from Generate with no key (titled "Generate with AI", main button **Save and generate**), Main ▾ › AI › AI providers and Fix key.

```
┌ Generate with AI ─────────────────────────────────────────── ✕ ┐
│ Describe something and AI draws it into a new layer.           │
│ Use your own account with one of these services:               │
│                                                                │
│  ● PixelLab      Made for pixel art           Get a key ↗      │
│  ○ OpenAI        GPT Image                    Get a key ↗      │
│  ○ Google Gemini Nano Banana                  Get a key ↗      │
│                                                                │
│  Key  [ ••••••••••••••••••••••••••••••• ] [Paste]              │
│  ☑ Remember on this device                                     │
│    Anyone using this browser profile can use the key.          │
│                                                                │
│  ⓘ Pixiful has no server. When you generate, your description  │
│    and your picture go straight from this browser to           │
│    api.pixellab.ai. PixelLab charges your account.             │
│                                                                │
│                                   [Cancel]  [Check and save]   │
└────────────────────────────────────────────────────────────────┘
```

- **Provider radios:** PixelLab first, as the pixel-native and recommended choice. Picking a provider updates the notice text (origin, who charges). For Gemini it adds: `Gemini images carry Google's invisible SynthID watermark.`
- **Key field:** `type=password`, autocomplete off, never in URLs.
- **Remember on this device:**
  - Checked by default (localStorage, owned by the *app*, not `src/ui`).
  - Unchecked keeps the key for this tab only (sessionStorage).
  - The muted line states the risk.
- **Check and save** validates the key:
  - OpenAI: `GET /v1/models`.
  - PixelLab: `GET /balance`.
  - Gemini: a models list call.
  - While it checks, the button reads `Checking…`.
  - On failure the dialog stays open with an inline message: `That key didn't work with PixelLab.`
  - Round 5: replacing a saved key that then fails says which key failed: the row reads *New key rejected* and the field says `That new API key didn't work with PixelLab. The saved key is kept.`
- **On success:**
  - The dialog closes.
  - The Generate tool appears in the rail with a single 200 ms reveal (no motion under reduced motion) and **is selected**.
  - The prompt field is focused.
  - Toast: `AI is ready. Generate is at the end of your tools (P).`
  - The user is now one sentence away from Story 2.
- **The notice is this dialog, and it is information, not a warning.** Saving a key in it counts as accepting the notice for that provider, so nothing asks before the first request. A provider added later goes through the same dialog, so the same notice is shown. A run whose provider's notice isn't recorded yet (for example a key saved by an older version) starts at once and says it in a toast, once: `Generating with PixelLab. Your prompt, any pictures you attach and the pixels being changed go straight to PixelLab.` with a `Terms` link.
- **Existing keys:** when the dialog is reopened, each provider row with a key shows `Saved · ends in …a9F2` and a `Remove` link. A footer link, **Turn off AI**, removes all keys from this device and returns to the off state (one Edit row). This is the global off switch; it needs no View toggle. *(Amended 8 December 2026; see the amendment at the top.)* It is now **Remove all keys…** and Generate stays; the off switch is Main ▾ › AI › Use AI.

---

## 9. Compact layout (≤ 640 px, down to 280×280)

```
280 × 280, Generate tool active, idle            280 × 280, results
┌────────────────────────────┐                   ┌────────────────────────────┐
│ (≡)        (◇  ···  │ ⇪)   │                   │ (≡)        (◇  ···  │ ⇪)   │
│         ┌──────┐           │                   │         ┌──────┐           │
│         │ art  │           │                   │         │ hat  │           │
│         └──────┘           │                   │         └──────┘           │
│ ( Describe what to dr… [➤] )│                  │ (‹2/3› [↻] [Discard] [Keep])│
│ (✦)  (●○  ◉  ◐   ✦▾   4×▾) │                   │ (✦)  (●○  ◉  ◐   ✦▾   4×▾) │
└────────────────────────────┘                   └────────────────────────────┘
```

- **Tool:** the 8th cell of the compact tool picker grid (4×2, which completes the grid).
- **Prompt group:** the existing selection-actions slot just above the dock holds `[ field ][➤ Generate]`. The ➤ icon button is 44 px on coarse pointers, with the accessible name "Generate". The field takes the rest of the width.
- **Generating:** the slot shows the words and `[Stop]`; the seconds are on the canvas tag (round 6).
- **Results:** the slot shows `‹ 2/3 ›  [↻ Try again]  [Discard]  [Keep]`. Try again is icon-only with an accessible name.
- **Model, Colors and AI settings** live in the dock's tool-options popover (the glyph ▾), exactly as other tools' options do at this size.
- **On-screen keyboard:** while the field is focused on a coarse pointer, the dock hides and the prompt group sits on the keyboard's top edge (`visualViewport`), then it restores on blur. This needs a real-phone check, so the card should carry **"Needs device:"** for it.
- **Deselect** in compact: Esc, or the tool-options popover. The slot is too narrow for an extra ×.

---

## 10. Host apps and overrides (PixelDoll and others)

- `options.ai` (shape per codebase-integration §4.2) turns AI on in an embed. Without it, embeds show nothing: no row, no tool, no key UI.
- **Host-supplied provider** (`auth: 'host'`, e.g. PixelDoll passing the PixelLab key it already saved in the browser; no server):
  - the Generate tool and the Edit row appear directly;
  - **there is no key dialog, no "AI settings…" and no "Turn off AI"**; *(Amended 8 December 2026; see the amendment at the top.)* Main ▾ › AI still offers Generate… and Use AI;
  - the model chip shows the host's label (e.g. `PixelLab`), and its tooltip shows `via PixelDoll`;
  - the first run shows a toast once, `Generating with {label}.`, followed by the host's `notice` string if given; nothing asks first. With `notice: false` the host shows its own notice, and Pixiful shows none.
- **Host overrides in v1:**
  - `providers` (one or more);
  - `notice`;
  - `costLabel` (replaces "billed by X" with, e.g., `Uses 1 PixelDoll credit`);
  - `colors: 'palette' | 'own'` (fixes the Colors control and hides it).
  - A host never mixes in user keys: when a host supplies providers, user BYOK is unavailable in that embed.
- **Policy:**
  - Commits go through `writeCels` or `CelEdit` with `origin: "user"`, so write boundaries and host preflight apply.
  - Under `fixed-structure`, Keep writes into the active layer (§6).
  - The Generate tool is hidden if the policy's tool list excludes `select`, because it needs the Select gesture.
- **Key conflicts:** a host tool keyed P keeps P; Generate shows no letter.

---

## 11. Implementation notes (where B is cheaper than it looks)

- **No public `ToolId` change in v1.**
  - The Generate tool is a workspace-level mode on top of the editor's `select` tool in Box mode: `this.aiToolActive = true`, and `ed.tool === "select"`.
  - The drag, crosshair, Escape and selection behavior are then exactly the Select tool's, with no editor change.
  - `renderOptions` and `fillOptions` gain one branch: `aiToolActive` builds the bar or popover from the lazy AI chunk's renderer.
  - The rail renders one more button, using the `hostTools` button path, but built by Pixiful.
  - Selecting any other tool clears `aiToolActive`.
  - Side effect to document: `getState().tool` reports `"select"` while Generate is active.
  - Promoting Generate to a real `ToolId` is a later public API change, if ever needed.
- **Lazy chunk:** the bar renderer, results controller, adapters, normalization and setup dialog body all load on the first selection of the tool or on the Edit row (`import("../ai/…")`). Eager cost: the rail-button stub, the Edit row, the `p` key branch and the `aiToolActive` flag. Add the "AI stays out of the initial graph" size check.
- **Preview** is a viewport overlay. **Keep** is one `doc.batch` (`addLayer` plus `writeCels`), after `ed.commitFloating()` and settle. Abort jobs in `Workspace.destroy`. Capture `doc.sessionId`, frame and layer IDs at submit.
- **Rough size:**
  - about 40–60 eager lines;
  - about 400–600 lazy lines (bar, results, overlay, commit, dialog);
  - adapters per tech-stack §5.
  - A's swapped-bar state, Escape layering and bottom sheet would be strictly more.

---

## 12. Keyboard summary

| Key | Where | Action |
|---|---|---|
| P | anywhere outside fields | Select the Generate tool |
| Enter | prompt field, idle | Generate |
| Enter | field unchanged, or canvas, with results | Keep |
| / or Enter | canvas, idle, Generate tool | Focus the prompt (round 6) |
| Esc | field | Leave the field; focus returns to the canvas, so tool letters work again (round 6) |
| ↑ / ↓ | field, caret at the start (or browsing) | Recall earlier prompts; mid-text they move the caret (round 6) |
| Esc | canvas or bar with results | Nothing is discarded: says `Enter keeps, Delete discards.` (round 6 QA) |
| Delete / Backspace | canvas or bar with results | Discard results; Ctrl+Z brings them back (round 6 QA) |
| Esc | canvas, idle, with a box | Deselect, so the area becomes the whole picture (existing) |
| ← / → | canvas, with results or a re-run | Previous or next result |
| Tab | bar | Field → Generate (or the results buttons); the model chip is a label since round 6 |

There is no chord. ⇧⌘A is excluded (Select all and Chrome tab search), as is Ctrl+G (find next in browsers).

---

## 13. Deliberately out of v1

- Animate: "Generate frames…" and any PixelLab animation, character, tileset or rotation endpoints. These get their own card later.
- Verb chips and extra one-shot actions (Remove background, Convert to pixel art, Clean up). They can be added later as rows in the ▾ popover, never as a chip row.
- Side-by-side multi-model compare, batch counts above 1, an Auto model. (A results strip shipped in round 5.)
- Seed, negative prompt, guidance and other advanced settings.
- Moving or transforming the preview before Keep. Instead, Keep, then use Move.
- "Replace in layer" as a user choice (it is used only when layers are off). (Undo bringing results back shipped in round 6.)
- Cost estimates before sending, and balance display.
- A chat or assistant that edits the canvas.
- A View › Show AI features toggle (Turn off AI covers it). *(Amended 8 December 2026; see the amendment at the top.)* Main ▾ › AI › Use AI is that switch now.
- A selection action or toolbar button.

---

## 14. Risks and how to falsify this decision

1. **"Eight tools" amendment.** design-principles.md item 2 says seven tools are always visible. The amendment reads: *an eighth appears only after the user turns AI on (or the host supplies a provider).* Approved by the owner on 7 December 2026. *(Amended 8 December 2026; see the amendment at the top.)* The eighth tool now shows whenever the host or app offers AI; Use AI hides it.
2. **Off-state discoverability.** One row two levels deep is the price of zero chrome. Test: five first-time users are told "use AI to make a sword". Measure the time to reach the setup dialog. If most fail within 30 s, move the off-state row to the top level of Main (after Export) rather than adding a button.
3. **Inference.** "Any visible pixel → change" could surprise someone who wants a fresh object beside their art. The prompt usually carries the intent ("a separate tree"), and the new-layer commit keeps it reversible. Watch for this in testing.
4. **Esc discards paid results.** Falsified in round 6 QA: Esc on a focused bar button discarded 64 paid Best results at once, and Ctrl+Z could not bring them back. Esc no longer discards; Delete does, and Ctrl+Z restores.
5. **Compact keyboard overlap** needs a real device (§9).

/**
 * Styles for the Generate tool, its bar and popover. They load with the AI
 * chunk and are adopted as a second constructable sheet, so editors that never
 * use AI carry none of these bytes (and a strict CSP still works). The examples
 * list, the result thumbnails, the popover and the dialogs bring their own styles when they load.
 */
const AI_STYLES = /* css */ `
/* Red text that reads at 4.5:1 on an accent tint too, in both themes (the dialogs' rejected key, M7). */
:host { --ai-danger: color-mix(in srgb, var(--pixiful-danger) 70%, var(--pixiful-label)); }
/* ---------------------------------------------------------------- options bar */
/*
 * One width in every state (idle, an action, running, an error, results): what changes inside never
 * widens the bar, so it never moves to another row and the artwork never re-zooms. The prompt keeps
 * at least 240 px (160 px compact); labels, the model chip and prices give way first (ruling 6).
 * Round 6 (B5): the bar takes the room between the top groups (--ai-room, measured), up to 960 px.
 */
.ai-bar {
  container: ai-bar / inline-size; display: inline-flex; align-items: center; gap: 6px; min-width: 0; flex: none;
  inline-size: min(max(min(660px, max(540px, 50cqw)), var(--ai-room, 0px)), 960px, calc(100cqw - 96px));
}
.ai-rest { display: contents; }
.ai-bar > .sep { flex: none; }
/* .ai-bar first: it must beat the shared input[type="text"] rule. */
.ai-bar .ai-prompt {
  flex: 1 1 0; inline-size: auto; min-inline-size: min(240px, 100%); box-sizing: border-box;
  font: inherit; color: var(--pixiful-label); letter-spacing: inherit; line-height: 20px; resize: none; margin: 0;
  height: var(--pixiful-ctl); padding: calc((var(--pixiful-ctl) - 20px) / 2) 12px; border: 0; border-radius: 999px;
  background: var(--pixiful-fill-2); user-select: text; -webkit-user-select: text;
  /* One line in the bar: no wrap, the start shows; it scrolls sideways with the caret. */
  white-space: pre; overflow: hidden; overflow-wrap: normal; scrollbar-width: none;
}
.ai-prompt::placeholder { color: var(--pixiful-label-2); white-space: pre; text-overflow: ellipsis; overflow: hidden; }
/* While it isn't typed in, the words show on top, ending in "…" (a field can't), never cut mid-letter (round 6 QA, M7). */
.ai-words {
  position: absolute; box-sizing: border-box; pointer-events: none; white-space: pre; overflow: hidden; text-overflow: ellipsis;
  font: inherit; letter-spacing: inherit; line-height: 20px; color: var(--pixiful-label);
}
.ai-words.ai-ph, .ai-words.ai-quiet { color: var(--pixiful-label-2); }
.ai-words.ai-need { color: var(--pixiful-label); }
/* [readonly] too: the running field's quiet color must not show its words under the mirror's (two lines over each other on a phone). */
.ai-bar .ai-prompt.ai-mirrored, .ai-bar .ai-prompt.ai-mirrored[readonly], .ai-bar .ai-prompt.ai-mirrored::placeholder { color: transparent; }
@media (forced-colors: active) {
  .ai-words { display: none; }
  .ai-bar .ai-prompt.ai-mirrored { color: CanvasText; }
  .ai-bar .ai-prompt.ai-mirrored::placeholder { color: GrayText; }
}
/* Focused with more words than fit (fine pointers): up to three lines over the canvas, then it scrolls (round 6, B6). */
.ai-bar .ai-prompt[data-grow] {
  white-space: pre-wrap; overflow-wrap: anywhere; overflow-y: auto; position: relative; z-index: 1; align-self: flex-start;
  border-radius: 16px; background: var(--pixiful-surface-solid); box-shadow: var(--pixiful-shadow-pop), inset 0 0 0 100vmax var(--pixiful-fill-2);
}
.ai-bar .ai-prompt[data-grow][data-up] { align-self: flex-end; }
/* Scrolling: the padding is a border in the field's own colors, which the words never show through. */
.ai-bar .ai-prompt[data-grow][data-scroll] {
  padding-block: 0; border-block: calc((var(--pixiful-ctl) - 20px) / 2) solid transparent;
  background: linear-gradient(var(--pixiful-fill-2), var(--pixiful-fill-2)), var(--pixiful-surface-solid); box-shadow: var(--pixiful-shadow-pop);
}
/* The capsule clips its overflow for scrolling: never the grown field. */
.bar.ctx:has(.ai-prompt[data-grow]) { overflow: visible; }
.ai-prompt:focus-visible { outline: 2px solid var(--pixiful-accent); outline-offset: 0; }
/* While it runs the words can't change: no ring, quieter text. */
.ai-bar .ai-prompt[readonly] { color: var(--pixiful-label-2); outline: none; }
/* Enter with no words: the placeholder asks for them, in full label color (not error red), with one small shake. */
.ai-prompt.ai-need::placeholder { color: var(--pixiful-label); }
@media (prefers-reduced-motion: no-preference) {
  .ai-prompt.ai-shake { animation: pe-ai-shake 320ms var(--pixiful-ease); }
  .ai-bar .ai-keep.ai-flash { animation: pe-ai-flash 600ms var(--pixiful-ease); }
  /* Enhance prompt's rewrite was cut to fit: one flash of the warning color around the words. */
  .ai-prompt.ai-cut { animation: pe-ai-cut 900ms var(--pixiful-ease); }
}
@keyframes pe-ai-cut { 25% { outline: 2px solid var(--pixiful-danger); outline-offset: 0; background-color: color-mix(in srgb, var(--pixiful-danger) 16%, transparent); } }
@keyframes pe-ai-shake { 20%, 60% { translate: -4px 0; } 40%, 80% { translate: 4px 0; } }
@keyframes pe-ai-flash { 40% { scale: 1.08; } }
/* A problem: one 16 px ⚠ at the field's end; the card beside the bar says the rest (ruling 5). */
.ai-warn { flex: none; display: inline-flex; width: 16px; height: 16px; margin-inline: -32px 10px; color: var(--pixiful-danger); pointer-events: none; }
.ai-warn svg { width: 16px; height: 16px; }
.ai-bar:has(> .ai-warn:not([hidden])) .ai-prompt { padding-inline-end: 32px; }
/*
 * Enhance prompt: a round button inside the field's end, so the bar keeps its width (a phone's 44 px target
 * fits the field's height). With a ⚠ too, the ⚠ moves in before it. --ai-gap is the bar's gap.
 */
.ai-bar { --ai-gap: 6px; }
.ai-bar button.ai-enhance {
  position: relative; z-index: 2; flex: none; width: var(--pixiful-ctl); min-width: var(--pixiful-ctl); height: var(--pixiful-ctl); padding: 0;
  margin-inline-start: calc(-1 * (var(--pixiful-ctl) + var(--ai-gap))); border-radius: 999px; background: transparent; color: var(--pixiful-label-2);
}
.ai-bar button.ai-enhance:not([aria-disabled="true"]):hover { color: var(--pixiful-label); background: var(--pixiful-fill); }
.ai-bar button.ai-enhance[aria-disabled="true"] { opacity: 0.45; cursor: default; }
.ai-bar button.ai-enhance[aria-busy] { color: var(--pixiful-label); }
.ai-enhance svg { width: 18px; height: 18px; }
.ai-bar:has(> .ai-enhance:not([hidden])) .ai-prompt { padding-inline-end: var(--pixiful-ctl); }
.ai-bar:has(> .ai-enhance:not([hidden])):has(> .ai-warn:not([hidden])) .ai-prompt { padding-inline-end: calc(var(--pixiful-ctl) + 24px); }
.ai-bar:has(> .ai-enhance:not([hidden])) .ai-warn { margin-inline: calc(-1 * (var(--pixiful-ctl) + 20px + var(--ai-gap))) calc(var(--pixiful-ctl) + 4px); }
/* The grown field (focused, several lines) keeps the button at its first line's end. */
.ai-bar:has(> .ai-enhance:not([hidden])) .ai-prompt[data-grow]:not([data-up]) ~ .ai-enhance { align-self: flex-start; }
.ai-bar:has(> .ai-enhance:not([hidden])) .ai-prompt[data-grow][data-up] ~ .ai-enhance { align-self: flex-end; }
/* The armed extra: a neutral chip that names it (the One Blue Rule), × goes back to words (ruling 7). */
.ai-act {
  flex: 0 1 auto; min-width: 6ch; display: inline-flex; align-items: center; gap: 2px; height: var(--pixiful-ctl); padding-inline-start: 12px;
  border-radius: 999px; background: var(--pixiful-fill); font-weight: 500; white-space: nowrap;
}
.ai-act > span, .ai-chip .dropdown-content, .ai-go .ai-label { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* A label shortens with "…" but never below its first word: the rest is a track that may shrink to nothing (round 5). */
.ai-act > span, .ai-chip .dropdown-content, .ai-status > span:not([aria-hidden]) { display: inline-grid; grid-template-columns: auto minmax(0, max-content); min-width: min-content; }
/* The armed action's rest keeps room for its "…", so a cut name never reads as a whole one ("Make" for Make it move). */
.ai-act > span { grid-template-columns: none; grid-auto-flow: column; grid-auto-columns: auto minmax(1em, max-content); }
.ai-w1, .ai-wr { white-space: pre; }
.ai-wr { overflow: hidden; text-overflow: ellipsis; }
/* A long name shortens inside its chip; a short one is never cut by a rounding pixel. */
.ai-act > span { padding-inline-end: 1px; }
/* The room another tier's name holds goes after the name, never between its words ("PixelLab · Fast"; round 6 QA, D8). */
.ai-chip .dropdown-content { padding-inline-end: 1px; max-inline-size: 18ch; grid-template-columns: max-content minmax(0, 1fr); }
/* While it runs the chip only names the action. */
.ai-bar:is([data-phase="running"], [data-phase="results"]) .ai-act { padding-inline-end: 12px; }
.ai-bar:is([data-phase="running"], [data-phase="results"]) .ai-act button { display: none; }
/* An action's results keep its name, the controls at the bar's end as Generate is (round 6 QA, F7). */
.ai-bar[data-phase="results"]:has(> .ai-prompt[hidden]) > .ai-act { margin-inline-end: auto; }
.ai-act button { width: var(--pixiful-ctl); min-width: 0; padding: 0; border-radius: 999px; }
.ai-act button svg { width: 14px; height: 14px; }
/* The model's name: a quiet label (the tool's ▾ is the one door to the settings; round 6, D12). */
.ai-chip { flex: 0 1 auto; display: inline-flex; min-width: min-content; padding-inline: 4px; color: var(--pixiful-label-2); font-weight: 500; white-space: nowrap; }
.ai-bar button.primary, .ai-bar button.secondary { flex: none; white-space: nowrap; }
/* The main button says its word; compact layouts show the wand instead. */
.ai-bar button.ai-go { flex: none; min-width: var(--pixiful-ctl); }
/* Generate, Try again and Stop hold the widest of their words (slot in ai-surface): the chip beside them stays put (round 5). */
.ai-bar :is(.ai-go, .ai-stop) .ai-label { display: inline-grid; justify-items: center; font-variant-numeric: tabular-nums; }
.ai-bar .ai-go > svg { display: none; }
.ai-bar button.primary svg, .ai-bar .ai-again svg { width: 18px; height: 18px; }
/* Every price in one place, beside the main button (ruling 11); legible at 12 px in label color (round 6). */
.ai-fee { flex: none; display: inline-grid; justify-items: end; font-size: 12px; color: var(--pixiful-label); white-space: nowrap; font-variant-numeric: tabular-nums; }
/* The price never touches the field's end (round 6 QA, D8); the smallest hosts keep every pixel for the field. */
@container pe (min-width: 301px) { .ai-fee { padding-inline-start: 4px; } }
/* Another tier's name or price, unseen: it only holds the label at its widest (see ghosts in ai-surface). */
.ai-ghost { grid-column: 1 / -1; block-size: 0; overflow: hidden; visibility: hidden; white-space: normal; }
.ai-status {
  flex: 0 1 auto; display: inline-flex; align-items: center; gap: 8px; min-width: min-content; max-width: 34ch;
  color: var(--pixiful-label-2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-variant-numeric: tabular-nums;
}
.ai-status > span { overflow: hidden; text-overflow: ellipsis; }
.ai-status > span[aria-hidden] { flex: none; display: inline-flex; overflow: visible; }
/* Stop stands where Generate stood, and the price and Apply (no words to flex) where they stand with words (round 5). */
.ai-bar[data-phase="running"] .ai-stop { min-width: 84px; }
.ai-now { display: inline-flex; align-items: center; gap: 6px; }
/* Stop's square inside a spinning arc: working, not how far along (the rail ring's spin; still under reduced motion). */
.ai-busy { flex: none; position: relative; width: 16px; height: 16px; }
.ai-busy::before { content: ""; position: absolute; inset: 5px; border-radius: 1px; background: currentColor; }
.ai-busy::after {
  content: ""; position: absolute; inset: 0; box-sizing: border-box; border-radius: 50%; border: 1.5px solid transparent;
  border-top-color: var(--pixiful-accent); border-right-color: var(--pixiful-accent); animation: pe-ai-spin 1.1s linear infinite;
}
.ai-rest > :is(.ai-fee, :is(.ai-go, .ai-stop):not(.ai-fee + *)) { margin-inline-start: auto; }
.ai-status.ai-error { color: var(--pixiful-danger); }
.ai-status.ai-error svg { flex: none; width: 16px; height: 16px; }
.ai-spin {
  flex: none; box-sizing: border-box; width: 14px; height: 14px; border-radius: 50%;
  border: 1.75px solid var(--pixiful-fill); border-top-color: var(--pixiful-accent);
  animation: pe-ai-spin .9s linear infinite;
}
@keyframes pe-ai-spin { to { rotate: 1turn; } }
/* Results: ‹ 1 of 3 ›, Before, Try again, Discard and Keep. */
.ai-bar[data-phase="results"] { gap: 4px; }
.ai-reword { display: none; }
/* No words to change (an action without them). */
.ai-bar:has(> .ai-prompt[hidden]) .ai-reword { display: none !important; }
/* The words wait while it runs or results show (they can't change them), so they give way to the labels that can't shorten and the buttons. */
.ai-bar:is([data-phase="results"], [data-phase="running"]) .ai-prompt { min-inline-size: min(120px, 100%); }
.ai-nav { display: inline-flex; align-items: center; flex: none; }
.ai-nav .ai-count, .ai-frames-at { min-inline-size: 6ch; padding: 0 4px; text-align: center; font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
.ai-nav .ai-count { touch-action: none; border-radius: 999px; min-inline-size: calc(var(--n, 6) * 1ch + 8px); }
.ai-frames-at { font-weight: 500; color: var(--pixiful-label-2); }
/* With the thumbnails beside the bar, ‹ › are enough (ruling 8), unless some are out of view: then "3 of 16" says how many (round 6, D10). */
.ai-bar[data-row]:not([data-many]) .ai-count { display: none; }
.ai-bar button.icon { flex: none; border-radius: 999px; }
.ai-nav button svg, .ai-prev svg, .ai-next svg { width: 16px; height: 16px; }
.ai-prev svg { rotate: 90deg; }
.ai-next svg { rotate: -90deg; }
.ai-before { touch-action: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
.ai-before svg { width: 18px; height: 18px; }
:is(.ai-bar, .ai-float) :is(button, a).ai-plain { flex: none; padding: 0 10px; border-radius: 999px; }
.ai-bar .ai-discard > svg { display: none; }
/* The one card for a failure or a limit, beside the bar, its fixes as buttons (ruling 5). */
.ai-float {
  position: absolute; z-index: 20; box-sizing: border-box; display: grid; gap: 8px; padding: 10px 12px;
  inline-size: max-content; max-inline-size: min(400px, calc(100% - 16px)); color: var(--pixiful-label);
  background: var(--pixiful-surface-solid); border: 0.5px solid var(--pixiful-border); border-radius: var(--pixiful-r-panel); box-shadow: var(--pixiful-shadow-pop);
}
.ai-float-text { margin: 0; overflow-wrap: anywhere; text-wrap: pretty; }
/* Its fixes in one row at its end, wrapping only when they can't fit (M3); Details alone sits beside the words. */
.ai-float-acts { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 6px; }
.ai-float { overflow-y: auto; }
.ai-float[data-inline] { display: flex; align-items: center; gap: 12px; }
.ai-float[data-inline] .ai-float-acts { flex: none; }
@container pe (max-width: 300px) {
  .ai-float { padding: 8px; }
  .ai-float :is(button, a).secondary { padding: 0 10px; }
}
.ai-float a.secondary {
  display: inline-flex; align-items: center; height: var(--pixiful-ctl); padding: 0 14px; border-radius: 999px;
  background: var(--pixiful-fill); color: var(--pixiful-label); font-weight: 600; text-decoration: none; white-space: nowrap;
}
@media (pointer: coarse) { .ai-float a.secondary { min-height: 44px; } }
/* The first-run notice's Terms: a link that looks like the toast's buttons. */
.ai-offer a {
  display: inline-flex; align-items: center; min-height: 28px; padding: 2px 8px; border-radius: 999px; pointer-events: auto;
  background: var(--pixiful-fill); color: var(--pixiful-label); text-decoration: none;
}
@media (pointer: coarse) { .ai-offer a { min-height: 44px; } }
.ai-bar .ai-go[aria-disabled="true"], .ai-bar .ai-again[aria-disabled="true"] { opacity: 0.55; cursor: default; }
.ai-again[aria-disabled="true"] { font-variant-numeric: tabular-nums; }
@media (prefers-reduced-motion: no-preference) { .ai-float { animation: pe-fade var(--pixiful-dur) var(--pixiful-ease); } }
/* The art layer a picture action will change. */
.ai-on-layer { color: var(--pixiful-label); }
/* A narrow bar: the model chip, then Try again's word give way. */
@container ai-bar (max-width: 560px) {
  .ai-bar .ai-again:not(.primary) .ai-label { display: none; }
  .ai-bar .ai-again:not(.primary) { width: var(--pixiful-ctl); padding: 0; }
  /* The main button holds Generate's width only, not a countdown's. */
  .ai-label > .ai-ghost + .ai-ghost { display: none; }
}
/* A setting that isn't its default: a dot on ▾ (ruling 6); its tip names them. */
.app.ai-set .tool-options-trigger .dropdown-chevron { position: relative; }
.app.ai-set .tool-options-trigger .dropdown-chevron::after {
  content: ""; position: absolute; top: -1px; right: -2px; width: 6px; height: 6px; border-radius: 50%;
  background: var(--pixiful-accent); box-shadow: 0 0 0 1.5px var(--pixiful-surface);
}

/*
 * What Generate changes, and while it runs for how long: a quiet label at its corner on the canvas (round 6, C8),
 * on the chrome's own plate, as the "Draw here" cue sits on the paper (round 6 QA, D5). Hosts restyle it with
 * --pixiful-ai-tag-background, --pixiful-ai-tag-color and --pixiful-ai-tag-shadow.
 */
.ai-tag {
  position: absolute; z-index: 1; pointer-events: none; box-sizing: border-box; padding: 2px 8px; border-radius: 999px;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  font-size: 12px; line-height: 16px; font-weight: 600; font-variant-numeric: tabular-nums;
  color: var(--pixiful-ai-tag-color, var(--pixiful-label));
  background: var(--pixiful-ai-tag-background, var(--pixiful-surface-solid));
  box-shadow: var(--pixiful-ai-tag-shadow, var(--pixiful-shadow));
}
/* Forced colors drop the fills that draw these edges: a border keeps them (round 6 QA, low). */
@media (forced-colors: active) { .ai-tag, .ai-bar .ai-prompt { border: 1px solid CanvasText; } }

/* ---------------------------------------------------------------- rail: running and ready */
.rail button[data-tool="generate"] { position: relative; }
.ai-badge { position: absolute; inset: 0; pointer-events: none; border-radius: 50%; }
.rail button[data-ai-state="running"] .ai-badge {
  inset: 3px; border: 2px solid transparent; border-top-color: var(--pixiful-accent); border-right-color: var(--pixiful-accent);
  animation: pe-ai-spin 1.1s linear infinite;
}
.rail button[aria-pressed="true"][data-ai-state="running"] .ai-badge { border-top-color: var(--pixiful-on-accent); border-right-color: var(--pixiful-on-accent); }
.rail button[data-ai-state="ready"] .ai-badge::after {
  /* 10 px of label with a 2 px surface gap: it reads on the active blue button and on the surface (round 6 QA, low). */
  content: ""; position: absolute; top: 3px; right: 3px; width: 10px; height: 10px; border-radius: 50%;
  background: var(--pixiful-label); box-shadow: 0 0 0 2px var(--pixiful-surface-solid);
}
@media (prefers-reduced-motion: no-preference) {
  .rail button.ai-reveal { animation: pe-in 200ms var(--pixiful-spring); }
}
@media (prefers-reduced-motion: reduce) {
  .ai-spin, .rail button[data-ai-state="running"] .ai-badge, .ai-busy::after { animation: none; }
}
/* Generate has its own cue (the tip under its examples): the generic one never shows with it. */
.app.ai-on .start-hint { display: none; }

/* ---------------------------------------------------------------- compact: the prompt above the dock */
@container pe (max-width: 700px) {
  .ai-chip { display: none; }
}
@container pe (max-width: 640px) {
  .app:not(.ctx-top) .bar.ctx:has(.ai-bar) { width: calc(100% - 2 * var(--pixiful-gap)); padding: 0 4px 0 6px; }
  .app:not(.ctx-top) .ai-bar { flex: 1 1 auto; inline-size: auto; gap: 4px; --ai-gap: 4px; }
  /* The tool's ▾ is in the palette row here: no separator before the field. */
  .app:not(.ctx-top) .ai-bar > .sep, .app:not(.ctx-top) .ai-deselect { display: none; }
  .app:not(.ctx-top) .ai-bar .ai-prompt { min-inline-size: min(160px, 100%); }
  /* An armed action's name gets room before the words do. */
  .app:not(.ctx-top) .ai-bar:has(> .ai-act:not([hidden])) .ai-prompt { min-inline-size: min(120px, 100%); }
  .app:not(.ctx-top) .ai-bar .ai-go { width: var(--pixiful-ctl); padding: 0; }
  .app:not(.ctx-top) .ai-bar .ai-go > svg { display: inline; }
  .app:not(.ctx-top) .ai-bar .ai-go .ai-label { display: none; }
  /* Here the main button is the arrow, and Stop its square in the arc. */
  .app:not(.ctx-top) .ai-label > .ai-ghost, .app:not(.ctx-top) .ai-bar .ai-stop .ai-word { display: none; }
  .app:not(.ctx-top) .ai-bar .ai-plain { padding: 0 8px; }
  /* Results live in the bar alone: ‹ n of N ›, Before, Try again, Discard and Keep, never the words (ruling 1), centered so both ends match.
     One result has no ‹ ›: the words keep the room, as on a wide bar. */
  .app:not(.ctx-top) .ai-bar[data-phase="results"]:has(.ai-nav) .ai-prompt { display: none; }
  /* In their place, a button that brings them back for a reworded try, the results kept (round 6 QA, M4). */
  .app:not(.ctx-top) .ai-bar[data-phase="results"]:has(.ai-nav:not(.ai-frames)) .ai-reword { display: inline-flex; }
  .app:not(.ctx-top) .ai-bar[data-phase="results"] { justify-content: center; }
  /* An error beside the field shrinks first: the words being fixed stay readable. */
  .app:not(.ctx-top) .ai-status { flex: 0 1 auto; max-width: none; }
  .app:not(.ctx-top) .ai-bar .ai-stop { margin-inline-start: auto; min-width: var(--pixiful-ctl); width: var(--pixiful-ctl); padding: 0; }
}
/* A phone: results are 44 px touch targets (round 6 QA, M1), the count "1/4" that opens the sheet, Before, Try again,
   the word Discard (never a × that reads as Deselect; D9) and Keep. ‹ › go: the sheet and ← → page (D9, H1). */
@container pe (max-width: 455px) {
  .app:not(.ctx-top) .ai-bar[data-phase="results"] { --ai-hit: max(40px, var(--pixiful-ctl)); }
  .app:not(.ctx-top) .ai-bar[data-phase="results"] :is(button.icon, .ai-again) { width: var(--ai-hit); min-width: var(--ai-hit); height: var(--ai-hit); padding: 0; }
  .app:not(.ctx-top) .ai-bar[data-phase="results"] .ai-discard { height: var(--ai-hit); min-width: var(--ai-hit); padding: 0 8px; }
  .app:not(.ctx-top) .ai-bar[data-phase="results"] .ai-again .ai-label { display: none; }
  .app:not(.ctx-top) .ai-bar[data-phase="results"] :is(.ai-prev, .ai-next) { display: none; }
  .app:not(.ctx-top) .ai-bar .ai-keep { min-width: 64px; }
  .app:not(.ctx-top) .ai-nav .ai-count { min-inline-size: max(var(--ai-hit, 40px), calc(var(--n) * 1ch + 4px)); min-height: var(--ai-hit, 40px); padding: 0 2px; }
  .app:not(.ctx-top) .ai-bar[data-phase="results"] .ai-prompt { min-inline-size: 0; }
  /* Its popover is a sheet here, so nothing jumps: the bar keeps the room. An armed action's price is in Generate's name,
     and while it runs its chip says what is running: the words give way. */
  .ai-ghost, .app:not(.ctx-top) .ai-bar:has(> .ai-act:not([hidden])) .ai-fee,
  .app:not(.ctx-top) .ai-bar[data-phase="running"]:has(> .ai-act:not([hidden])) .ai-prompt { display: none; }
  .app:not(.ctx-top) .ai-bar:has(> .ai-act:not([hidden])) .ai-go { margin-inline-start: auto; }
}
/* Under 340 px five 44 px targets are all that fit: with results to page, Before gives its place to the words
   (holding the count shows the picture before, as Before does; round 6 QA, M4). */
@container pe (max-width: 340px) {
  .app:not(.ctx-top) .ai-bar[data-phase="results"]:has(.ai-nav:not(.ai-frames)) .ai-before { display: none; }
}
/* A phone: the count or the frames take the action's room in results. */
@container pe (max-width: 455px) {
  .app:not(.ctx-top) .ai-bar[data-phase="results"]:has(.ai-nav) > .ai-act { display: none; }
}
@container pe (max-width: 300px) {
  .app:not(.ctx-top) .ai-bar[data-phase="results"] .ai-prompt { display: none; }
  .app:not(.ctx-top) .ai-bar[data-phase="results"]:not(:has(.ai-frames)) .ai-reword { display: inline-flex; }
  .app:not(.ctx-top) .ai-bar[data-phase="results"] > .ai-act { display: none; }
  /* The five 44 px targets fit inside the capsule's round ends (round 6 QA, H1). */
  .app:not(.ctx-top) .ai-bar[data-phase="results"] { gap: 2px; }
  .app:not(.ctx-top) .ai-bar .ai-keep { min-width: 56px; }
}
/* The smallest hosts: an armed chip keeps its ×; Discard drops its word. */
@container ai-bar (max-width: 330px) {
  .ai-bar:has(> .ai-act:not([hidden])) .ai-fee { display: none; }
  .ai-bar:has(> .ai-act:not([hidden])) .ai-go { margin-inline-start: auto; }
}
@container ai-bar (max-width: 300px) {
  .ai-bar .ai-frames-at { display: none; }
  /* No room for its word: a trash can, its own icon (a × reads as Deselect; round 6 QA, D9), named Discard. */
  .ai-bar .ai-discard { width: var(--pixiful-ctl); min-width: var(--pixiful-ctl); padding: 0 !important; }
  .ai-bar .ai-discard > svg { display: inline; width: 18px; height: 18px; }
  .ai-bar .ai-discard .ai-label { display: none; }
  /* While it runs, the price gives way before Stop could be cut (round 6 QA, H2). */
  .ai-bar[data-phase="running"] .ai-fee { display: none; }
}
/* The widths above assume the platform's interface font. A wider one (Linux's DejaVu Sans) can still overflow the bar,
   so it steps down, measured (AiSurface.fit): first Discard and Try again become their icons and "Add 4 frames" says
   "Add 4"; then Keep tightens to 56 px, as on the smallest hosts; last, the count gives up the room it keeps for its longest number. Their names stay. */
.ai-bar[data-squeeze] :is(.ai-discard, .ai-again:not(.primary)) { width: var(--ai-hit, var(--pixiful-ctl)) !important; min-width: var(--ai-hit, var(--pixiful-ctl)) !important; padding: 0 !important; }
.ai-bar[data-squeeze] :is(.ai-discard, .ai-again:not(.primary)) .ai-label, .ai-bar[data-squeeze] .ai-keep .ai-unit { display: none !important; }
.ai-bar[data-squeeze] .ai-discard > svg { display: inline; width: 18px; height: 18px; }
.ai-bar:is([data-squeeze="2"], [data-squeeze="3"]) .ai-keep { min-width: 56px !important; padding-inline: 6px !important; }
.ai-bar[data-squeeze="3"] .ai-nav .ai-count { min-inline-size: var(--ai-hit, var(--pixiful-ctl)) !important; padding: 0 !important; }
/* The bar inside the ▾ popover, when the options bar has no room: the prompt, its price and Generate share one row (M2); a problem takes its own. */
.ai-pop > .ai-bar { display: flex; flex-wrap: wrap; inline-size: auto; margin-block-end: 8px; }
.ai-pop > .ai-bar > .sep { display: none; }
.app .ai-pop > .ai-bar[data-phase] .ai-prompt { flex: 1 1 0; inline-size: auto; min-inline-size: 0; }
/* In the popover a problem has the room to say it all. */
.app .ai-pop > .ai-bar .ai-status, .app .ai-pop > .ai-bar .ai-float-text { flex: 1 1 100%; max-width: none; white-space: normal; margin: 0; }
.app .ai-pop > .ai-bar .ai-status > span { overflow: visible; }
`;

const sheets = new Map<string, CSSStyleSheet>();

/**
 * Adopts AI styles into this editor's shadow root (the main sheet by default; a lazy part brings
 * its own, adopted when it first loads); returns the function that removes them.
 */
export function adoptAiStyles(root: ShadowRoot, css = AI_STYLES): () => void {
  try {
    let own = sheets.get(css);
    if (!own) {
      own = new CSSStyleSheet();
      own.replaceSync(css);
      sheets.set(css, own);
    }
    if (!root.adoptedStyleSheets.includes(own)) root.adoptedStyleSheets = [...root.adoptedStyleSheets, own];
  } catch {
    const fallback = document.createElement("style");
    fallback.dataset.ai = "";
    fallback.textContent = css;
    root.append(fallback);
  }
  // Removes every AI sheet from this root, the lazy parts' included.
  return () => {
    root.adoptedStyleSheets = root.adoptedStyleSheets.filter((s) => ![...sheets.values()].includes(s));
    for (const el of root.querySelectorAll("style[data-ai]")) el.remove();
  };
}

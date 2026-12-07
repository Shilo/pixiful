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
/* Focused with more words than fit (fine pointers): up to three lines over the canvas, then it scrolls (round 6, B6). */
.ai-bar .ai-prompt[data-grow] {
  white-space: pre-wrap; overflow-wrap: anywhere; overflow-y: auto; position: relative; z-index: 1; align-self: flex-start;
  border-radius: 16px; background: var(--pixiful-surface-solid); box-shadow: var(--pixiful-shadow-pop), inset 0 0 0 100vmax var(--pixiful-fill-2);
}
.ai-bar .ai-prompt[data-grow][data-up] { align-self: flex-end; }
/* The capsule clips its overflow for scrolling: never the grown field. */
.bar.ctx:has(.ai-prompt[data-grow]) { overflow: visible; }
.ai-prompt:focus-visible { outline: 2px solid var(--pixiful-accent); outline-offset: 0; }
/* While it runs the words can't change: no ring, quieter text. */
.ai-bar .ai-prompt[readonly] { color: var(--pixiful-label-2); outline: none; }
/* Enter with no words: the placeholder asks for them, in red, with one small shake. */
.ai-prompt.ai-need::placeholder { color: var(--pixiful-danger); }
@media (prefers-reduced-motion: no-preference) {
  .ai-prompt.ai-shake { animation: pe-ai-shake 320ms var(--pixiful-ease); }
  .ai-bar .ai-keep.ai-flash { animation: pe-ai-flash 600ms var(--pixiful-ease); }
}
@keyframes pe-ai-shake { 20%, 60% { translate: -4px 0; } 40%, 80% { translate: 4px 0; } }
@keyframes pe-ai-flash { 40% { scale: 1.08; } }
/* A problem: one 16 px ⚠ at the field's end; the card beside the bar says the rest (ruling 5). */
.ai-warn { flex: none; display: inline-flex; width: 16px; height: 16px; margin-inline: -32px 10px; color: var(--pixiful-danger); pointer-events: none; }
.ai-warn svg { width: 16px; height: 16px; }
.ai-bar:has(> .ai-warn:not([hidden])) .ai-prompt { padding-inline-end: 32px; }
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
.ai-chip .dropdown-content { padding-inline-end: 1px; max-inline-size: 18ch; }
/* While it runs the chip only names the action. */
.ai-bar[data-phase="running"] .ai-act { padding-inline-end: 12px; }
.ai-bar[data-phase="running"] .ai-act button { display: none; }
.ai-act button { width: var(--pixiful-ctl); min-width: 0; padding: 0; border-radius: 999px; }
.ai-act button svg { width: 14px; height: 14px; }
.ai-chip { flex: 0 1 auto; min-width: min-content; color: var(--pixiful-label-2); font-weight: 500; }
.ai-chip[aria-expanded="true"] { background: var(--pixiful-fill); color: var(--pixiful-label); }
.ai-bar[data-phase="running"] .ai-chip:not([aria-expanded="true"]) { background: none; }
.ai-bar button.primary, .ai-bar button.secondary { flex: none; white-space: nowrap; }
/* The main button says its word; compact layouts show the wand instead. */
.ai-bar button.ai-go { flex: none; min-width: var(--pixiful-ctl); }
/* Generate, Try again and Stop hold the widest of their words (slot in ai-surface): the chip beside them stays put (round 5). */
.ai-bar :is(.ai-go, .ai-stop) .ai-label { display: inline-grid; justify-items: center; font-variant-numeric: tabular-nums; }
.ai-bar .ai-go > svg { display: none; }
.ai-bar button.primary svg, .ai-bar .ai-again svg { width: 18px; height: 18px; }
/* Every price in one place: muted, beside the main button (ruling 11). */
.ai-fee { flex: none; display: inline-grid; justify-items: end; font-size: 11px; color: var(--pixiful-label-2); white-space: nowrap; font-variant-numeric: tabular-nums; }
/* Another tier's name or price, unseen: it only holds the label at its widest (see ghosts in ai-surface). */
.ai-ghost { grid-column: 1 / -1; block-size: 0; overflow: hidden; visibility: hidden; white-space: normal; }
.ai-status {
  flex: 0 1 auto; display: inline-flex; align-items: center; gap: 8px; min-width: min-content; max-width: 34ch;
  color: var(--pixiful-label-2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-variant-numeric: tabular-nums;
}
.ai-status > span { overflow: hidden; text-overflow: ellipsis; }
.ai-status > span[aria-hidden] { flex: none; display: inline-flex; overflow: visible; }
/* "Drawing… 9 s", "… 10 s", "… 1:12": a steady width and figures, so nothing twitches every second. */
.ai-bar[data-phase="running"] .ai-status { flex: none; inline-size: 18ch; }
/* Stop stands where Generate stood, and the price and Apply (no words to flex) where they stand with words (round 5). */
.ai-bar[data-phase="running"] .ai-stop { min-width: 84px; }
.ai-rest > :is(.ai-fee, :is(.ai-go, .ai-stop):not(.ai-fee + *)) { margin-inline-start: auto; }
/* Wide: the state sits at the field's end, as the ⚠ does, so the field and the chip keep their places (round 5). */
@container pe (min-width: 641px) {
  .ai-bar[data-phase="running"]:has(> :where(.ai-prompt:not([hidden]))) .ai-status { inline-size: calc(18ch + 12px); padding-inline-end: 12px; margin-inline-start: calc(-18ch - 18px); }
  .bar .ai-bar[data-phase="running"] .ai-prompt { min-inline-size: calc(18ch + 60px); padding-inline-end: calc(18ch + 20px); }
}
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
/* The words wait while it runs or results show (they can't change them), so they give way to the labels that can't shorten and the buttons. */
.ai-bar:is([data-phase="results"], [data-phase="running"]) .ai-prompt { min-inline-size: min(120px, 100%); }
.ai-nav { display: inline-flex; align-items: center; flex: none; }
.ai-nav .ai-count, .ai-frames-at { min-inline-size: 6ch; padding: 0 4px; text-align: center; font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
.ai-nav .ai-count { touch-action: none; border-radius: 999px; min-inline-size: calc(var(--n, 6) * 1ch + 8px); }
.ai-frames-at { font-weight: 500; color: var(--pixiful-label-2); }
/* With the thumbnails beside the bar, ‹ › are enough (ruling 8). */
.ai-bar[data-row] .ai-count { display: none; }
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
.app.ai-set :is(.tool-options-trigger, .ai-chip) .dropdown-chevron { position: relative; }
.app.ai-set :is(.tool-options-trigger, .ai-chip) .dropdown-chevron::after {
  content: ""; position: absolute; top: -1px; right: -2px; width: 6px; height: 6px; border-radius: 50%;
  background: var(--pixiful-accent); box-shadow: 0 0 0 1.5px var(--pixiful-surface);
}

/* What Generate changes, and while it runs for how long: a quiet label at its corner on the canvas (round 6, C8). */
.ai-tag {
  position: absolute; z-index: 1; pointer-events: none; padding: 2px 8px; border-radius: 6px; white-space: nowrap;
  font-size: 12px; line-height: 16px; font-weight: 500; font-variant-numeric: tabular-nums;
  color: #fff; background: rgba(20, 18, 28, 0.78);
}

/* ---------------------------------------------------------------- rail: running and ready */
.rail button[data-tool="generate"] { position: relative; }
.ai-badge { position: absolute; inset: 0; pointer-events: none; border-radius: 50%; }
.rail button[data-ai-state="running"] .ai-badge {
  inset: 3px; border: 2px solid transparent; border-top-color: var(--pixiful-accent); border-right-color: var(--pixiful-accent);
  animation: pe-ai-spin 1.1s linear infinite;
}
.rail button[aria-pressed="true"][data-ai-state="running"] .ai-badge { border-top-color: var(--pixiful-on-accent); border-right-color: var(--pixiful-on-accent); }
.rail button[data-ai-state="ready"] .ai-badge::after {
  content: ""; position: absolute; top: 4px; right: 4px; width: 8px; height: 8px; border-radius: 50%;
  background: var(--pixiful-label-2); box-shadow: 0 0 0 2px var(--pixiful-surface-solid);
}
@media (prefers-reduced-motion: no-preference) {
  .rail button.ai-reveal { animation: pe-in 200ms var(--pixiful-spring); }
}
@media (prefers-reduced-motion: reduce) {
  .ai-spin, .rail button[data-ai-state="running"] .ai-badge { animation: none; }
}
/* Generate has its own cue (the tip under its examples): the generic one never shows with it. */
.app.ai-on .start-hint { display: none; }

/* ---------------------------------------------------------------- compact: the prompt above the dock */
@container pe (max-width: 700px) {
  .ai-chip { display: none; }
}
@container pe (max-width: 640px) {
  .app:not(.ctx-top) .bar.ctx:has(.ai-bar) { width: calc(100% - 2 * var(--pixiful-gap)); padding: 0 4px 0 6px; }
  .app:not(.ctx-top) .ai-bar { flex: 1 1 auto; inline-size: auto; gap: 4px; }
  /* The tool's ▾ is in the palette row here: no separator before the field. */
  .app:not(.ctx-top) .ai-bar > .sep, .app:not(.ctx-top) .ai-deselect { display: none; }
  .app:not(.ctx-top) .ai-bar .ai-prompt { min-inline-size: min(160px, 100%); }
  /* An armed action's name gets room before the words do. */
  .app:not(.ctx-top) .ai-bar:has(> .ai-act:not([hidden])) .ai-prompt { min-inline-size: min(120px, 100%); }
  .app:not(.ctx-top) .ai-bar .ai-go { width: var(--pixiful-ctl); padding: 0; }
  .app:not(.ctx-top) .ai-bar .ai-go > svg { display: inline; }
  .app:not(.ctx-top) .ai-bar .ai-go .ai-label { display: none; }
  /* Here the main button is the wand and Stop its own word; while it runs the state takes the price's room. */
  .app:not(.ctx-top) .ai-label > .ai-ghost, .app:not(.ctx-top) .ai-bar[data-phase="running"] .ai-fee { display: none; }
  .app:not(.ctx-top) .ai-bar .ai-plain { padding: 0 8px; }
  /* Results live in the bar alone: ‹ n of N ›, Before, Try again, Discard and Keep, never the words (ruling 1), centered so both ends match.
     One result has no ‹ ›: the words keep the room, as on a wide bar. */
  .app:not(.ctx-top) .ai-bar[data-phase="results"]:has(.ai-nav) .ai-prompt { display: none; }
  .app:not(.ctx-top) .ai-bar[data-phase="results"] { justify-content: center; }
  /* An error beside the field shrinks first: the words being fixed stay readable. */
  .app:not(.ctx-top) .ai-status { flex: 0 1 auto; max-width: none; }
  /* While it runs the state keeps its seconds and Stop its word; the words, which can't change, give way (:has outranks the armed rule above). */
  .app:not(.ctx-top) .ai-bar[data-phase="running"] .ai-status { inline-size: auto; flex: none; }
  .app:not(.ctx-top) .ai-bar[data-phase="running"]:has(> .ai-prompt) .ai-prompt { min-inline-size: 0; }
  .app:not(.ctx-top) .ai-bar .ai-stop { margin-inline-start: auto; min-width: var(--pixiful-ctl); }
}
/* A phone: results are 40 px icons, the count "1/4" and Keep, at most 350 px, so the bar always docks (H1); the smallest drop ‹ ›. */
@container pe (max-width: 455px) {
  .app:not(.ctx-top) .ai-bar[data-phase="results"] :is(button.icon, .ai-again, .ai-discard) { width: 40px; min-width: 40px; height: 40px; padding: 0; }
  .app:not(.ctx-top) .ai-bar[data-phase="results"] :is(.ai-again, .ai-discard) .ai-label { display: none; }
  .app:not(.ctx-top) .ai-bar[data-phase="results"] .ai-discard > svg { display: inline; }
  .app:not(.ctx-top) .ai-bar .ai-keep { min-width: 64px; }
  .app:not(.ctx-top) .ai-nav .ai-count { min-inline-size: max(40px, calc(var(--n) * 1ch + 4px)); padding: 0 2px; }
  .app:not(.ctx-top) .ai-bar[data-phase="results"] .ai-prompt { min-inline-size: 0; }
  /* Its popover is a sheet here, so nothing jumps: the bar keeps the room. An armed action's price is in Generate's name,
     and while it runs its chip says what is running: the words give way. */
  .ai-ghost, .app:not(.ctx-top) .ai-bar:has(> .ai-act:not([hidden])) .ai-fee,
  .app:not(.ctx-top) .ai-bar[data-phase="running"]:has(> .ai-act:not([hidden])) .ai-prompt { display: none; }
  .app:not(.ctx-top) .ai-bar:has(> .ai-act:not([hidden])) .ai-go { margin-inline-start: auto; }
}
@container pe (max-width: 300px) { .app:not(.ctx-top) .ai-bar[data-phase="results"] :is(.ai-prev, .ai-next, .ai-prompt) { display: none; } }
/* The smallest hosts: running shows the state, not the words; an armed chip keeps its ×; Discard drops its word. */
@container ai-bar (max-width: 330px) {
  .ai-bar[data-phase="running"] .ai-prompt { display: none; }
  .ai-bar:has(> .ai-act:not([hidden])) .ai-fee { display: none; }
  .ai-bar:has(> .ai-act:not([hidden])) .ai-go { margin-inline-start: auto; }
}
@container ai-bar (max-width: 300px) {
  .ai-bar .ai-frames-at { display: none; }
  .ai-bar .ai-discard { width: var(--pixiful-ctl); padding: 0 !important; }
  .ai-bar .ai-discard > svg { display: inline; }
  .ai-bar .ai-discard .ai-label { display: none; }
}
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

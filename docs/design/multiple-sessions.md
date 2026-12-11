# Multiple sessions: decision proposal

Status: proposal, 10 December 2026, revised the same day after review. Research only: nothing here authorizes implementation. Every design question is decided below; the only open item is the owner's approval of phase 1.

## 1. Decision

1. **The library stays one document per element.** `<pixiful-editor>`, `createPixelEditor` and the host controller keep their one-document, one-session contract. A host that wants several canvases mounts several elements, which already works. The only library change is one optional, additive `RecoveryProvider` method (§4.2).
2. **Phase 1: one drawing per browser tab, with per-drawing recovery.** The standalone app replaces its two-slot recovery store with one record per unsaved drawing, fenced writes, and Web Locks for ownership. Multiple sessions means multiple browser tabs or installed-app windows, which the browser already handles. This fixes a data-loss bug the app has today (§2.2). Phase 1 adds no controls.
3. **Deferred, not in phase 1:** an in-app session switcher (§3.2), opening several files at once (drop, picker or launch), and `launch_handler`. They are separate features with their own cards, if ever wanted. Browser tabs and app windows are the multi-session answer until there is evidence they are not enough.
4. **Rejected: a multi-document core or element** (one editor holding several documents). It would touch every contract in [host-controller.md](../architecture/host-controller.md) §4 (session ids, tokens, history, policy, `persistrequest`) for a need hosts can already meet with several elements, against Product principle 4 (a guest in someone else's app) and 5 (fewer, better). A visible tab strip is rejected for the same reasons.

## 2. What exists today

### 2.1 Library and embed boundary

- One document and one bounded history per element; `historyLimitMB` defaults to 128 MB ([workspace.ts](../../src/ui/workspace.ts)).
- Replacing the document (New, Open, drop, `load`) starts a new controller `sessionId` and history ([host-controller.md](../architecture/host-controller.md) §4.1). When the document is dirty, the library first asks to discard it ([dialogs.ts](../../src/ui/dialogs.ts) `confirmDiscard`); the host learns of the replacement only afterwards, through `onDocumentChange` / `documentchange` ([element.ts](../../src/element.ts)).
- Disconnecting an element keeps its document and history; re-inserting re-mounts around it. Several editors per page are supported, sharing a page-wide WebGL budget ([backend.ts](../../src/ui/render/backend.ts)).
- Persistence is the host's. `RecoveryProvider` is already list-shaped: many entries, per-entry preview, exact-revision `recover(id)`/`discard(id)`, `unavailable` reasons, attention and acknowledge ([types.ts](../../src/types.ts)).

### 2.2 Standalone app

- IndexedDB database `pixel-editor`, version 2, store `autosave`, keys `current` and `previous` ([autosave.ts](../../app/autosave.ts)), shared by every tab.
- Writes compare-and-swap the whole record (`docId`, `seq`, `savedAt`, `title`, project text, `needsFileSave`) and resolve on commit. They run in a worker ([recovery-writer.ts](../../app/recovery-writer.ts)); a worker that does not answer within a deadline is stopped and the request is re-run on the page.
- Autosave is debounced by 250 ms ([main.ts](../../app/main.ts) `schedule`). Leaving the page flushes it. A PWA update stops input, stores `current`, reads it back byte for byte and only then reloads ([pwa.ts](../../app/pwa.ts)).

**Bug 1: three drawings in flight lose one.** A write for drawing B while `current` holds A moves A to `previous`, overwriting whatever was there. With three tabs editing three unsaved drawings, or one tab that opens 1, edits, opens 2, edits, opens 3, one drawing's record is overwritten. Two tabs also ping-pong `current` and `previous` on every write.

**Bug 2: the outgoing drawing is kept stale.** On `documentchange` the app moves the outgoing drawing's last stored record to `previous`, but edits still inside the debounce, or in a write that then failed, are not in it. The record looks recoverable and silently lacks the last strokes.

**Bug 3: late writes can resurrect.** The worker fallback re-runs a request on the page while the stopped worker's transaction may still commit. A write that finds no record (because a save cleared it, or it was discarded) stores itself anyway, so a late write can bring back a record the person just saved or discarded.

**Compatibility.** Older builds open `pixel-editor` at version 2 and take no locks. Bumping the version breaks an open older tab's writes, so new storage goes in a **new database** (§6.5), and nothing may assume an older tab announces itself.

## 3. UI

### 3.1 Phase 1

- No new controls. Each browser tab or app window holds one drawing, as today.
- Recover work lists every stored drawing that needs a file save, newest first, with title, compact time and the existing lazy thumbnail. Drawings open in another window are listed too, marked unavailable ("Open in another window"), so nothing ever disappears from the list because some tab claims it (§6.3).
- The attention badge marks unseen records, as today.

### 3.2 Deferred: in-app switcher

Recorded so a later card starts from settled rules, not as phase 1 scope:

- A Document menu list of open drawings, never a tab strip. Each drawing is its own `<pixiful-editor>` element; one is connected.
- **Switching** checkpoints the outgoing drawing exactly as §4.2 does and switches only after the checkpoint commits.
- **Undo** is per drawing. Undo never crosses drawings, switching records nothing in history, and closing a drawing drops its history.
- **AI:** switching away from a drawing with a generation in flight is refused with "Generating. Wait or cancel first." A result never lands on another drawing, and no paid request is cancelled implicitly.
- **Limits** (open drawings, shared undo memory) are set only after measuring memory and re-mount cost under [working-rules.md](../performance/working-rules.md). No number is chosen in advance. Hitting a limit says so; nothing closes silently.

## 4. What is saved and recovered

### 4.1 The record

| Item | Saved | Notes |
| --- | --- | --- |
| Project (layers, frames, palette, title, Aseprite remainder) | Yes | The project file text, as today. |
| `docId`, `seq`, `savedAt`, `needsFileSave` | Yes | As today. |
| `writeId` | Yes | Unique per write attempt; makes retries idempotent (§6.2). |
| Size and frame count | Yes | In `meta`, so listing never reads a project. |
| Thumbnail | No | The chooser's existing lazy preview decodes on demand; no PNG encode on every autosave. |
| File handle | No | Save after recovery asks for a location, as today. |
| Undo history, selection, floating paste, tool state, view | No | History stays session-local ([known-issues.md](../project/known-issues.md)). |
| AI attachments and keys | No | Unchanged. |

### 4.2 Lifecycle

- **Retention is dirty-only.** A record exists while its drawing has edits not saved to a file. A completed file save deletes it (compare-and-swap at that `seq`, as `clearAutosave` does now); a confirmed Discard in Recover work deletes it. Nothing expires on a timer and there is no clean-record list.
- **Update backups are the one exception.** The update backup stores the drawing even when clean, flagged `temporary`. The reloaded tab deletes it once it has reopened it; a temporary record no tab claims is deleted at the next startup. Temporary records are never listed.
- **Replacing a drawing checkpoints it first.** New, Open and drop over a dirty drawing call a new optional `RecoveryProvider.checkpoint(): Promise<void>` before the discard prompt. The app cancels the debounce, waits for any write in flight, stores the exact latest revision and resolves on commit. The library awaits it, then shows the discard prompt as today. If the checkpoint fails, the prompt still shows and the app's existing "recovery unavailable" alert says why, so replacing only proceeds with the latest revision committed or the person's explicit discard. A clean drawing needs no checkpoint and gets no prompt, as today. Hosts without the method behave exactly as before. (A library hook is needed because the host hears of a replacement only after the outgoing document is gone, §2.1.)
- **Recover validates before it replaces.** Recover takes the record's lock (§6.3), rereads the exact revision, and deserializes it. Only then does it checkpoint the outgoing drawing and load the record. On any failure the canvas, the outgoing lock and both records are unchanged, and the incoming lock is released. The outgoing drawing's lock is released only after the load succeeded, so it then appears in Recover work.
- **Discard** deletes the exact revision after the existing confirmation, only if it is unowned and unchanged, and leaves a tombstone (§6.2).
- **Startup** in a fresh tab reopens the newest dirty record whose lock it can take without waiting. If none can be taken, it starts a new canvas and the rest stay in Recover work with attention.
- **Update reload** uses a per-tab pointer, §6.4.

## 5. Opening several files

Out of phase 1. Today drop and Open use the first file and `launchQueue` opens `files[0]`; that stays. A later card may add a notice for ignored files and, with a switcher, one drawing per file.

## 6. Storage, fencing and tab concurrency

### 6.1 Store

A new database `pixiful-recovery`, version 1:

- `records`, keyed by `docId`: the full record, or a tombstone `{ docId, deleted: true, seq }`.
- `meta`, keyed by `docId`: everything but the project, for listing.
- `legacy`, keyed by fingerprint: legacy revisions already imported or dismissed (§6.5).

`records` and `meta` are written in one transaction, so `meta` never describes a project that did not commit. Writes made while leaving the page and update backups use `durability: "strict"`; the debounced autosave uses the default.

### 6.2 Fencing writes

Every mutation (autosave, checkpoint, backup, save-clear, discard) runs as one transaction that checks before it writes:

- **Expected revision.** A write names the revision it expects (`docId`, `seq`, `writeId`), or "none" for a first write. Anything else aborts with `RecoveryConflict`. "None" matches only an absent key, never a tombstone.
- **Idempotent retry.** If the stored record already carries this write's `writeId`, the write resolves as success without writing. The worker fallback therefore re-runs a request safely whether or not the stopped worker's transaction committed: one of them commits, the other sees its own `writeId`.
- **No going backwards.** A write whose `seq` is below the stored record's or tombstone's `seq` aborts.
- **Tombstones.** Save-clear and discard replace the record with a tombstone at the deleted `seq`, so a late write from a stalled worker, a fallback or a retry cannot resurrect it. A tombstone is removed when a startup or listing finds its `docId` unowned (§6.3): only the owning tab writes a `docId`, so once no tab owns it no write can still arrive.

This fixes bug 3 and replaces today's whole-record comparison with the same rule everywhere.

### 6.3 Ownership

- **Web Lock per drawing.** A tab holds `navigator.locks.request("pixiful-doc:" + docId, { ifAvailable: true })` for the drawing it has open and writes a `docId` only while holding its lock. The browser releases the lock when the page is closed, crashes or is discarded.
- **A held lock does not prove a live tab.** A page in the back/forward cache, frozen or hung still holds it. So a held record is never hidden or deleted: it is listed as unavailable, and becomes recoverable when the lock is released. A held lock only prevents a second owner; it never removes data.
- **Taking a record** (recover, startup) uses `ifAvailable`, then rereads the revision, so two tabs cannot both own it. Losing the race reports "This drawing is open in another window".
- **Copies, not shared ownership.** When a record's lock cannot be taken, or Web Locks are unavailable, Recover does not open the record as its owner. It offers **Open a copy**: the exact revision loads under a fresh `docId`, the original record stays untouched, and two tabs never write the same `docId`. Without Web Locks (browsers older than Safari 15.4 and peers), every Recover is a copy, startup and update reloads do not auto-open (the drawing waits in Recover work), tombstones are kept, and fencing (§6.2) is the guard.
- **Change notices.** A `BroadcastChannel("pixiful-recovery")` posts `{ docId }` after each commit, delete or ownership change, so other tabs refresh the list and badge. The existing `focus` and `visibilitychange` re-reads stay as the fallback.

**No one-use reservation.** A reservation record in IndexedDB (claim a record once, then consume the claim) was considered and rejected. It is a second ownership mechanism that needs its own expiry and cleanup after crashes, exactly the stale-lease problem the browser already solves for Web Locks. Each case it would cover is covered more simply: concurrent recovery by `ifAvailable` locks, retries by `writeId`, resurrection by tombstones, duplicated pointers by locks plus exact-revision checks (§6.4), and no-locks contexts by fresh-ID copies.

### 6.4 Update handoff

- Before reloading, each tab writes its backup (§4.2), reads it back byte for byte as today, then stores a pointer `{ docId, seq, writeId, at }` in its own `sessionStorage`. Each window carries its own pointer, so each reopens its own drawing, not the newest.
- After reload, the tab reads the pointer and deletes it at once. It reopens the record only if the pointer is under a few minutes old, the lock is taken with `ifAvailable`, and the stored revision matches `seq` and `writeId` exactly.
- **Stale or contended pointer:** if any check fails (a duplicated tab copied the pointer, another tab took the record, or the record changed), the tab does not take it. It starts as a fresh tab would (§4.2), and the record stays in Recover work. Nothing is overwritten and nothing is lost.

### 6.5 Legacy migration

- **Import by content.** Whenever the new build lists records, it reads `pixel-editor` `current` and `previous` (read-only) and fingerprints each as SHA-256 of `docId`, `seq`, `title`, `needsFileSave` and project text. A fingerprint not yet in `legacy` is imported as a new record under a fresh `docId`, and its fingerprint is recorded. Distinct legacy bytes each import once; identical bytes never import twice; a revision the person discarded never returns.
- **Older tabs during the transition.** They take no locks and keep writing `pixel-editor`. Each new revision they write has a new fingerprint and is imported as its own entry; an imported record is never treated as owned by an older tab, and the new build never writes `pixel-editor` during the transition, so the two builds cannot overwrite each other. The cost is possible duplicate entries from one older tab's successive revisions; that is preferred to silently dropping one.
- **Clean-up.** The new build never calls `deleteDatabase` on `pixel-editor`: an older tab's final flush could land in a database about to be deleted. A later release instead deletes a legacy key only in a transaction that finds its bytes still match a recorded fingerprint. A newer older-build write has a different fingerprint and survives to be imported.

## 7. Implementation plan (phase 1)

1. `app/recovery-store.ts`: the §6.1 store with `list`, `read`, `write`, `remove` (tombstoning) and `importLegacy`, enforcing §6.2. Replaces `autosave.ts`'s two-slot functions; the worker protocol keeps its shape and gains `writeId`.
2. `app/doc-locks.ts`: per-`docId` locks with `ifAvailable`, `query()` for marking entries unavailable, and the broadcast channel, behind an interface tests can fake.
3. `app/main.ts`: drop `previous`, `moveToPrevious` and `swapWithPrevious`; feed `RecoveryProvider.list()` from `meta`; implement `checkpoint`, `discard`, copy recovery, startup and the update pointer.
4. Library: optional `RecoveryProvider.checkpoint()` awaited before replacing a dirty document; documented in [public-api.md](../architecture/public-api.md). New strings ("Open in another window", "Open a copy") translated with `whisper-translate`.
5. ADR in `docs/architecture/adr/` recording §1, the store format, the fencing rules and the no-reservation decision.

## 8. Testing plan

Deterministic first: the store and ownership logic take injected locks, clock and ID source, so races are scripted, not timed.

- **Unit (Vitest), store against an in-memory IndexedDB, fake locks:**
  - expected-revision conflicts; "none" never matches a tombstone;
  - the same `writeId` applied twice (worker then fallback, in both orders) commits once and resolves twice;
  - a late write after save-clear or discard is refused; a tombstone is removed only when its `docId` is unowned;
  - a lower `seq` never replaces a higher one;
  - legacy import: distinct bytes import once each, identical bytes never twice, a discarded fingerprint never returns, legacy keys are deleted only when their bytes match;
  - update pointer: valid pointer reopens; stale age, changed revision, held lock or a duplicated pointer each fall back without writing;
  - recover: an unreadable record, a held lock or a changed revision leave canvas, locks and records unchanged.
- **E2E (Playwright, extending [recover.spec.ts](../../test/e2e/recover.spec.ts)):**
  - three tabs with three unsaved drawings, then close all: a new tab lists all three (fails today: bug 1);
  - one tab opening 1, 2 and 3 in turn with edits: all three listed;
  - edit, then New within 250 ms and confirm: the listed record has the last edit (fails today: bug 2);
  - a stalled worker whose write commits after the page fallback, and after a save: one record, no resurrection (bug 3, using the existing stalled-worker hook);
  - a drawing open in tab A is listed unavailable in tab B and becomes recoverable when A closes;
  - two tabs recovering the same record: one owns it, the other is told it is open elsewhere and can open a copy;
  - a duplicated tab after an update: one window reopens the drawing, the other starts fresh, nothing lost;
  - the existing older-build tests, rewritten for import: an older-build tab writing during the overlap stays visible, once per distinct revision;
  - without Web Locks (stubbed away): Recover opens copies, and no `docId` is written by two tabs.
- Run in all three Playwright engines; Web Locks and BroadcastChannel differ most in WebKit.
- Not testable here: real browser crashes, storage eviction, iOS background kills. Record them in [known-issues.md](../project/known-issues.md) when phase 1 ships.

## 9. Decisions on review findings

| Finding | Decision |
| --- | --- |
| Checkpoint the outgoing drawing before replacement, switch only on success | Accepted: `RecoveryProvider.checkpoint()` before the discard prompt; replacement proceeds with the latest revision committed or the person's explicit discard (§4.2). |
| Validate incoming and ownership before recovering | Accepted: lock, reread, deserialize, then checkpoint and load; any failure changes nothing (§4.2). |
| Fence late worker and fallback writes, retries, save and discard | Accepted: expected revision, idempotent `writeId`, monotonic `seq`, tombstones (§6.2). |
| Per-tab update pointer, exact revision, safe when stale or contended | Accepted (§6.4). |
| Import legacy bytes by content, remember consumed fingerprints; older builds take no locks | Accepted. Also dropped the earlier plan to detect older tabs with a version lock, which older builds never take, and to delete `pixel-editor` (§6.5). |
| Dirty-only retention; temporary update backups | Accepted: the 7-day, 20-record clean list is removed (§4.2). |
| Locks do not prove liveness | Accepted: held records are listed as unavailable, never hidden or deleted (§6.3). |
| Fallback to a fresh-ID copy | Accepted for contended records and contexts without Web Locks (§6.3). |
| No preset 8-drawing or 256 MB budgets; explicit Undo and AI behavior | Accepted, in the deferred switcher rules (§3.2). |
| Defer launch, batch and switcher from phase 1 | Accepted (§1, §5). |
| Deterministic tests | Accepted: injected locks, clock and IDs (§8). |
| One-use reservation | Rejected as needless: every case is covered by locks, `writeId`, tombstones and copies (§6.3). |

Also dropped from the first draft to keep phase 1 small: stored thumbnails, stored file handles, and `navigator.storage.persist()` (which prompts in Firefox).

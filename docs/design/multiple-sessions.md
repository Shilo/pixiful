# Multiple sessions: decision proposal

Implementation decisions and limits are recorded in [ADR 0010](../architecture/adr/0010-standalone-drawing-recovery.md). The runtime descriptions and spikes below refer to the two-slot baseline.

**Status** — Research complete against the shipped image import flow and blank-drawing follow-up. The installed-file safeguard landed on `main` in `0ae5c0b`. Per-drawing recovery is deferred and tracked in [Recover unsaved drawings independently](https://github.com/users/Shilo/projects/9/views/3?pane=issue&itemId=337676116). No session UI or storage changes were implemented.

## 1. Decision

1. **The library stays one document per element.** `<pixiful-editor>`, `createPixelEditor` and the host controller keep their one-document, one-session contract. A host that wants several canvases mounts several elements, which already works. The replacement boundary uses a private app integration hook (§4.2). The public API stays the same.
2. **First, protect installed-app file handoffs.** Use the same guarded Open flow as the picker and bind Save to the file that actually mounts. A launch that finds a dirty restored drawing still asks before replacing it. The app cannot tell whether another live window owns that drawing or whether it is the only surviving draft.
3. **Phase 1: one drawing per browser tab or installed-app window, with per-drawing recovery.** Replace the two-slot store with one record per unsaved drawing, fenced writes, and ownership claims. Reuse Recover work. This addresses the observed data loss (§2.2) without adding permanent controls.
4. **Defer an in-app switcher and opening every file in a batch.** An installed single-window platform or repeated cross-drawing work are credible reasons to revisit a switcher (§3.2). The evidence today justifies reliable recovery first.
5. **Keep the document model out of session management.** Hosts already use multiple elements when they need them. A multi-document editor would change identity, history, policy and persistence contracts in [host-controller.md](../architecture/host-controller.md) §4.

The guarded handoff lets a newer file read supersede an earlier pending read. Once a confirmation is on screen, its choice stays authoritative. The incoming launch cannot replace it silently. During an update backup, the latest handoff waits for the editor to unlock. Browser delivery of a native file across a cold-start update reload still needs an installed Chromium check.

Checkpointing into the existing two slots would protect the latest stroke during replacement, but a third drawing could still displace it. Always opening recovery copies under fresh IDs avoids shared writers, but makes routine restores leave lookalike drafts. Reserve copies for contention or browsers without a safe claim mechanism. A live switcher would still need reliable recovery and would add memory and lifecycle costs for parked editors.

## 2. What exists today

### 2.1 Library and embed boundary

- One document and one bounded history per element; `historyLimitMB` defaults to 128 MB ([workspace.ts](../../src/ui/workspace.ts)).
- Replacing the document (New, Open, drop, `load`) starts a new controller `sessionId` and history ([host-controller.md](../architecture/host-controller.md) §4.1). When the document is dirty, the library first asks to discard it ([dialogs.ts](../../src/ui/dialogs.ts) `confirmDiscard`); the host learns of the replacement only afterwards, through `onDocumentChange` / `documentchange` ([element.ts](../../src/element.ts)).
- Disconnecting an element keeps its document and history; re-inserting re-mounts around it. Several editors per page are supported, sharing a page-wide WebGL budget ([backend.ts](../../src/ui/render/backend.ts)).
- Persistence is the host's. `RecoveryProvider` is already list-shaped: many entries, per-entry preview, exact-revision `recover(id)`/`discard(id)`, `unavailable` reasons, attention and acknowledge ([types.ts](../../src/types.ts)).

### 2.2 Standalone app

- IndexedDB database `pixel-editor`, version 2, store `autosave`, keys `current` and `previous` ([baseline storage](https://github.com/Shilo/pixiful/blob/49c1bb2e9bcc2cda7d06bf0000976aa9c218da0d/app/autosave.ts)), shared by every tab.
- Writes compare-and-swap the whole record (`docId`, `seq`, `savedAt`, `title`, project text, `needsFileSave`) and resolve on commit. They run in a worker ([recovery-writer.ts](../../app/recovery-writer.ts)); a worker that does not answer within a deadline is stopped and the request is re-run on the page.
- Autosave is debounced by 250 ms ([main.ts](../../app/main.ts) `schedule`). Leaving the page flushes it. A PWA update stops input, stores `current`, reads it back byte for byte and only then reloads ([pwa.ts](../../app/pwa.ts)).

**Bug 1: three drawings in flight lose one.** In Chromium on the production build of `4c769f9`, three fresh tabs dropped separate named PNGs and each waited for its autosave transaction. IndexedDB retained only the second and third drafts. After closing all three tabs, a fresh tab reopened the third. The first was absent from both slots. Each write for a different drawing moves `current` to `previous`, displacing the draft already there.

**Bug 2: the outgoing drawing is kept stale.** In Chromium on the blank-drawing follow-up, the first image was autosaved, then another stroke was drawn with the 250 ms recovery timer held. An oversized drop was confirmed as a new drawing. The outgoing record moved to `previous` with the exact older project bytes and omitted the last stroke. The `documentchange` listener can move only the snapshot already in the store.

**Risk 3: a delayed write may resurrect a draft.** Source review found that the worker fallback re-runs a request on the page and that the store accepts a write against an absent record. Test whether a delayed write can recreate a draft after Save or Discard removes it. This ordering was not reproduced in the browser spike.

**Update contention.** Tabs also share the two slots used by the PWA update backup. Another tab's writes can displace a checked backup before startup reads it. The capacity limit was reproduced above. A full multi-tab update and reload with this ordering still needs a test.

**Compatibility.** Older builds open `pixel-editor` at version 2 and take no locks. Bumping the version breaks an open older tab's writes, so new storage goes in a **new database** (§6.5), and nothing may assume an older tab announces itself.

## 3. UI

### 3.1 Phase 1

- No new controls. Each browser tab or app window holds one drawing, as today.
- Recover work lists every stored drawing that needs a file save, newest first, with title, compact time and the existing lazy thumbnail. Drawings open in another window remain listed with “Open in another window” and an actionable **Open a copy** command. Discard is disabled when ownership cannot be established (§6.3).
- The attention badge marks unseen records, as today.

### 3.2 Deferred: in-app switcher

Recorded so a later card starts from settled rules, not as phase 1 scope:

- A Document menu list of open drawings, never a tab strip. Each drawing is its own `<pixiful-editor>` element; one is connected.
- **Switching** checkpoints the outgoing drawing exactly as §4.2 does and switches only after the checkpoint commits.
- **Undo** is per drawing. Undo never crosses drawings, switching records nothing in history, and closing a drawing drops its history.
- **AI:** switching away from a drawing with a generation in flight is refused with "Generating. Wait or cancel first." A result never lands on another drawing, and no paid request is cancelled implicitly.
- **Limits** (open drawings, shared undo memory) are set only after measuring memory and re-mount cost under [working-rules.md](../performance/working-rules.md). No number is chosen in advance. Hitting a limit says so; nothing closes silently.

Reconsider a menu switcher if user reports or observed workflows show a repeated need to keep live Undo while moving between drawings, or if single-window installed use becomes a priority. Check whether batch requests mean separate drawings, animation frames, or layers. Compare the retained heap, renderer contexts, and time to the first usable frame against separate browser tabs, using realistic pixel buffers and history on desktop and the target touch device.

## 4. What is saved and recovered

### 4.1 The record

| Item | Saved | Notes |
| --- | --- | --- |
| Project (layers, frames, palette, title, Aseprite remainder) | Yes | The project file text, as today. |
| `docId`, `seq`, `savedAt`, `needsFileSave` | Yes | As today. |
| `writeId` | Yes | Unique per logical write; retries carry the same ID (§6.2). |
| Size and frame count | Yes | In `meta`, so listing never reads a project. |
| Thumbnail | No | The chooser's existing lazy preview decodes on demand; no PNG encode on every autosave. |
| File handle | No | Save after recovery asks for a location, as today. |
| Undo history, selection, floating paste, tool state, view | No | History stays session-local ([known-issues.md](../project/known-issues.md)). |
| AI attachments and keys | No | Unchanged. |

### 4.2 Lifecycle

- **Retention is dirty-only.** A record exists while its drawing has edits not saved to a file. A completed file save deletes it (compare-and-swap at that `seq`, as `clearAutosave` does now); a confirmed Discard in Recover work deletes it. Nothing expires on a timer and there is no clean-record list.
- **Update backups are the one exception.** An update also checkpoints a clean drawing. Pin that exact backup through the reload window. If automatic restore cannot safely claim it, show it in Recover work as an update backup with **Open a copy**. Retire it after successful restoration, explicit removal, or, once its window ends, while the ordinary draft still holds its exact revision. An untouched blank launch writes none ([ADR 0010](../architecture/adr/0010-standalone-drawing-recovery.md)). A previously clean copy opened under a fresh ID needs a file save.
- **Replacing a drawing checkpoints it first.** Prepare and validate the target before replacing the outgoing canvas. Use a private standalone callback for New and guarded Open, including the image import’s **Open as new drawing** action and the installed-app handoff. Recover calls the same operation for its prepared transition. Capture the outgoing session before asynchronous work and validate the exact revision through replacement. If the person chooses to leave while pixels are floating, settle them as Save does before taking the committed snapshot. Canceling the destination prompt leaves the preview available to place or cancel. A placement refusal or failed checkpoint keeps the current canvas. Only promise “kept in Recover work” after the checkpoint commits. If storage fails, **Keep editing** is the default. An explicit discard can proceed, with any surviving older draft described accurately.
- **Recover validates before it replaces.** Claim ownership and reread the exact incoming revision. Prepare that document once and hold its claim until it is mounted or the attempt is abandoned. Checkpoint the outgoing drawing before mounting. If loading fails, keep the outgoing canvas and ownership. The checkpoint may have advanced its record. Release the outgoing claim after successful replacement and after its pending writes settle.
- **Discard** deletes the exact revision after the existing confirmation, only if it is unowned and unchanged, and leaves a tombstone (§6.2).
- **Startup.** An ordinary reload resumes that tab’s exact recorded revision when it can acquire it. Stale or contended pointers start blank with Recover work available. A cold return without a pointer can restore the newest dirty draft whose claim is free when no other drawing appears open. A fresh tab alongside an active drawing starts blank. Window presence is advisory. The transaction and claim decide whether a draft can be resumed. A duplicated pointer can restore in either tab, with the other starting blank. A future file-launch URL could distinguish an intentional file open before startup restores a draft. Old manifests still go through guarded Open.
- **Update reload** uses a per-tab pointer, §6.4.

## 5. Shipped import and replacement behavior

| Input | Current UX | Recovery integration |
| --- | --- | --- |
| Image on the untouched launch canvas | Opens at native size | No outgoing draft |
| Drop or oversized paste after blank, untouched New | Opens at native size | Named, opened, saved, and previously edited drawings keep their protection |
| Fitting paste after choosing a size in New, or into existing work | Movable paste, with Enter to place or Escape to cancel | Ordinary editing |
| Fitting drop on existing work | **Place in drawing** or **Open as new drawing** | Only Open replaces the drawing |
| Oversized input on existing work | **Open as new drawing** or **Cancel** | Native-size open, with no automatic crop or resize |
| Several images or files, including Discord payloads | Choose one. Resolve the selected image before offering a destination | Guard the originating drawing through a late file read or download |
| Project, Aseprite, installed-app launch | Guarded Open. A native installed file stays the Save destination for that session | A recovered copy needs a new Save destination |
| Embedded editor and Generate attachments | Existing host policy and attachment route | Standalone recovery stays outside those paths |

Keep batch import single-drawing. Once a checkpoint reliably protects dirty work, use neutral language in the existing destination choice. Keep an explicit confirmation for discarding work when protection fails. Opening a batch as frames, as layers, or as separate drawings calls for distinct product decisions.

## 6. Storage, fencing and tab concurrency

### 6.1 Store

A new database `pixiful-recovery`, version 1:

- `records`, keyed by `docId`: the full record, or a tombstone `{ docId, deleted: true, seq, writeId, ownerGeneration }`.
- `meta`, keyed by `docId`: everything but the project, for listing.
- `legacy`, keyed by fingerprint: legacy revisions already imported or dismissed (§6.5).

`records` and `meta` are written in one transaction, so `meta` never describes a project that did not commit. Writes made while leaving the page and update backups use `durability: "strict"`; the debounced autosave uses the default.

### 6.2 Fencing writes

Every mutation validates its expected revision and current ownership in the write transaction. Rotate a persisted fence when claiming, retiring, or discarding. The fence can be part of the record token if it also covers a drawing with no draft yet. A separate generation field is an implementation choice. A Web Lock alone leaves an ordering gap. If A queued a write against revision R and lost its lock, B can claim and read R before A’s transaction starts. If the claim leaves the expected token unchanged, A still passes the check after B mounts R. Rotating the token makes this ordering safe. A valid write committed before the claim is included in B’s reread.

- **Expected revision.** A write names the revision it expects (`docId`, `seq`, `writeId`), or "none" for a first write. Anything else aborts with `RecoveryConflict`. "None" matches only an absent key, never a tombstone.
- **Idempotent retry.** If the stored record already carries this write's `writeId`, the write resolves as success without writing. The worker fallback therefore re-runs a request safely whether or not the stopped worker's transaction committed: one of them commits, the other sees its own `writeId`.
- **No going backwards.** A write whose `seq` is below the stored record's or tombstone's `seq` aborts.
- **Tombstones.** Save-clear and discard fence all writes through the deleted sequence. A new edit after Save may resume recovery under the same owner by supplying the exact tombstone revision and a higher sequence. If an edit is newer than the saved revision, retain its draft. Keep tombstones through Phase 1. A future cleanup needs a durable retired-ID fence or proof that every path that could start a retired generation’s write is closed. Observing an unheld lock cannot prove that.

This fixes bug 3 and replaces today's whole-record comparison with the same rule everywhere.

### 6.3 Ownership

- **Web Lock per drawing.** A tab holds `navigator.locks.request("pixiful-doc:" + docId, { ifAvailable: true })` for the drawing it has open and writes a `docId` only while holding its lock. The browser releases the lock when the page is closed, crashes or is discarded.
- **A held lock does not prove a live tab.** A suspended page may still hold its lock. So a held record is never hidden or deleted: it is listed as unavailable, and becomes recoverable when the lock is released. A held lock only prevents a second owner; it never removes data.
- **Taking a record** (recover, startup) uses `ifAvailable`, then rereads the revision, so two tabs cannot both own it. Losing the race reports "This drawing is open in another window".
- **Copies, not shared ownership.** When a record's lock cannot be taken, or Web Locks are unavailable, Recover does not open the record as its owner. It offers **Open a copy**: the exact revision loads under a fresh `docId`, the original record stays untouched, and two tabs never write the same `docId`. Without Web Locks, each new drawing still has a persisted writer generation. Recover offers **Open a copy** after an exact-revision read, including for a contended update backup. Discard requires a transactional claim when lock ownership is unavailable or stays disabled. Startup and update reloads fall back to the list in this mode.
- **Change notices.** A `BroadcastChannel("pixiful-recovery")` posts `{ docId }` after each commit, delete or ownership change, so other tabs refresh the list and badge. The existing `focus` and `visibilitychange` re-reads stay as the fallback.

**Update handoff.** The backup retention window protects availability. Web Locks still decide ownership. A temporary backup remains retrievable if another tab claims it or the reloading tab cannot restore it.

### 6.4 Update handoff

- Before reloading, write the backup and read it back byte for byte. Store its exact `{ docId, seq, writeId, at }` pointer in tab-local `sessionStorage`. If the pointer cannot be written, stop the automatic reload, leave any dirty backup available, and show that the update could not safely resume.
- After reload, try to claim that exact revision during a bounded handoff window. Keep the pointer until the attempt completes and any fallback is visible. A fresh tab without a pointer cannot claim another tab’s update backup during the window. A duplicate that inherits the pointer can claim the exact backup first. The other tab starts blank and can open a copy. There is no attempt to infer which window is the original.
- **Failed handoff.** A stale pointer, changed revision, missing lock API or contended claim starts a blank drawing. Expose the matching backup or the latest retained version in Recover work. A dirty backup stays recoverable even when update startup fails.
- **First update from the two-slot build.** The old page writes its update backup to the shared `current` key and has no tab pointer. Preserve the recoverable legacy backup, including a clean one that was written for the update. When ownership cannot be determined, keep it available to open explicitly. Two copies already displaced by old code cannot be restored by migration.

### 6.5 Legacy migration

- **Import by content.** Whenever the new build lists records, it reads `pixel-editor` `current` and `previous` (read-only) and fingerprints each as SHA-256 of `docId`, `seq`, `title`, `needsFileSave` and project text. In one new-database transaction, check `legacy`, register a new fingerprint, and insert the record and metadata under a fresh `docId`. Distinct legacy bytes each import once; identical bytes never import twice; a revision the person discarded never returns.
- **Why the project bytes are needed.** Two old tabs can both restore drawing D at sequence 7. A writes sequence 8 and then opens another drawing, moving its snapshot to `previous`. B can write different pixels at sequence 8 into `current`, because legacy compare-and-swap checks that slot. The two revisions have the same drawing ID and sequence. The import must retain both.
- **Older tabs during the transition.** They take no locks and keep writing `pixel-editor`. Each new revision they write has a new fingerprint and is imported as its own entry; an imported record is never treated as owned by an older tab, and the new build never writes `pixel-editor` during the transition, so the two builds cannot overwrite each other. The cost is possible duplicate entries from one older tab's successive revisions; that is preferred to silently dropping one.
- **Clean-up.** The new build never calls `deleteDatabase` on `pixel-editor`: an older tab's final flush could land in a database about to be deleted. A later release instead deletes a legacy key only in a transaction that finds its bytes still match a recorded fingerprint. A newer older-build write has a different fingerprint and survives to be imported.

## 7. Implementation plan (phase 1)

1. `app/recovery-store.ts`: the §6.1 store with `list`, `read`, `write`, `remove` (tombstoning) and `importLegacy`, enforcing §6.2. The worker and page fallback use the same transaction checks, the same logical write ID, and the persisted ownership fence.
2. `app/doc-locks.ts`: per-`docId` locks with `ifAvailable`, `query()` for marking entries unavailable, and the broadcast channel, behind an interface tests can fake.
3. `app/main.ts`: drop `previous`, `moveToPrevious` and `swapWithPrevious`; feed `RecoveryProvider.list()` from `meta`; implement `checkpoint`, `discard`, copy recovery, startup and the update pointer.
4. Register the standalone replacement callback with the internal editor boundary and connect the existing Recover and launch flows. Translate the contextual recovery actions with `whisper-translate`.
5. ADR in `docs/architecture/adr/` recording §1, the store format, the fencing rules and the no-reservation decision.

## 8. Testing plan

Deterministic first: the store and ownership logic take injected locks, clock and ID source, so races are scripted, not timed.

- **Unit (Vitest), store against an in-memory IndexedDB, fake locks:**
  - expected-revision conflicts; "none" never matches a tombstone;
  - the same `writeId` applied twice (worker then fallback, in both orders) commits once and resolves twice;
  - a late first write after orderly release is refused. After a crash, script both transaction orders: a valid pending write before claim is recoverable, and an old-generation write after claim is refused; late writes after save-clear and discard are refused, and Save → edit → autosave resumes from the exact tombstone;
  - a lower `seq` never replaces a higher one;
  - legacy import: concurrent tabs register the fingerprint atomically, distinct bytes import once each, identical bytes never twice, a discarded fingerprint never returns, legacy keys are deleted only when their bytes match;
  - update pointer: valid pointer reopens; stale age, changed revision or held lock fall back safely. A duplicated pointer has one claim winner and a visible fallback for the other tab;
  - recover: an unreadable record, a held lock or a changed revision leave canvas, locks and records unchanged.
- **E2E (Playwright, extending [recover.spec.ts](../../test/e2e/recover.spec.ts)):**
  - three tabs with three unsaved drawings, then close all: all three remain recoverable (fails today: bug 1);
  - one tab opening 1, 2 and 3 in turn with edits: all three listed;
  - shipped import destinations keep the same fast paths. A fitting paste stays cancelable. A failed decode, canceled dialog, or stale Discord download does no recovery work. Destination replacement keeps the outgoing checkpoint while mounting the full-size import;
  - edit, then New within 250 ms and confirm: the listed record has the last edit (fails today: bug 2); if checkpoint or target preparation fails, Keep editing preserves the outgoing drawing;
  - a stalled worker whose write commits after the page fallback, and after a save: one record, no resurrection (risk 3, using the existing stalled-worker hook);
  - a drawing open in tab A is listed unavailable in tab B and becomes recoverable when A closes;
  - two tabs recovering the same record: one owns it, the other is told it is open elsewhere and can open a copy;
  - during update, one tab with an inherited pointer may claim the exact backup and the other can open a copy. A third fresh tab without the pointer starts blank. A contended clean backup and a no-lock reload expose a recovery action;
  - the existing older-build tests, rewritten for import: an older-build tab writing during the overlap stays visible, once per distinct revision;
  - without Web Locks (stubbed away): Recover opens copies, and no `docId` is written by two tabs.
- Run in all three Playwright engines; Web Locks and BroadcastChannel differ most in WebKit.
- Not testable here: real browser crashes, storage eviction, iOS background kills. Record them in [known-issues.md](../project/known-issues.md) when phase 1 ships.

## 9. Decisions on review findings

| Finding | Decision |
| --- | --- |
| Checkpoint the outgoing drawing before replacement, switch only on success | Accepted. The private app callback protects the confirmed revision through the replacement boundary (§4.2). |
| Validate incoming and ownership before recovering | Accepted: lock, reread, deserialize, then checkpoint and mount. A failed mount can leave a newer checkpoint while retaining the outgoing canvas (§4.2). |
| Fence late worker and fallback writes, retries, save and discard | Accepted: expected revision, idempotent `writeId`, monotonic `seq`, tombstones (§6.2). |
| Per-tab update pointer, exact revision, safe when stale or contended | Accepted (§6.4). |
| Import legacy bytes by content, remember consumed fingerprints; older builds take no locks | Accepted. Also dropped the earlier plan to detect older tabs with a version lock, which older builds never take, and to delete `pixel-editor` (§6.5). |
| Dirty-only retention; temporary update backups | Accepted: the 7-day, 20-record clean list is removed (§4.2). |
| Locks do not prove liveness | Accepted: held records are listed as unavailable, never hidden or deleted (§6.3). |
| Fallback to a fresh-ID copy | Accepted for contended records and contexts without Web Locks (§6.3). |
| No preset 8-drawing or 256 MB budgets; explicit Undo and AI behavior | Accepted, in the deferred switcher rules (§3.2). |
| Installed-file launch guard | Shipped independently. Check the originating drawing and the winning file handle, and defer launch handling during an update backup. |
| Fresh tab vs. cold return | A fresh tab alongside an active editor starts blank. A cold return can reopen a free draft. The exact reload pointer takes priority (§4.2). |
| Defer batch and switcher | Retain the one-file chooser. Revisit an in-app switcher only for demonstrated cross-drawing or single-window needs (§3.2, §5). |
| Deterministic tests | Accepted: injected locks, clock and IDs (§8). |
| One-use reservation | A pinned backup and visible fallback cover the reload gap. A Web Lock controls same-ID ownership (§6.4). |

Also dropped from the first draft to keep phase 1 small: stored thumbnails, stored file handles, and `navigator.storage.persist()` (which prompts in Firefox).

## 10. Spike and validation record

- The two Chromium spikes in §2.2 used disposable browser state and built copies of the app. To reproduce the capacity limit, drop a differently named image into each of three fresh tabs on the same origin. Wait for each committed draft before the next drop. Inspect `pixel-editor` → `autosave`, close all three tabs, then check the drawing restored on return and the Recover work list. To reproduce the stale draft, pause the 250 ms debounce after the first autosave, draw another stroke, confirm replacement via an oversized drop, then compare `previous` with the earlier committed project bytes.
- The installed-file safeguard was exercised with a simulated launch queue. Browser coverage included Cancel preserving the outgoing drawing, out-of-order reads selecting the latest request, Save writing through the selected native handle, and a launch waiting for an update backup. The combined browser run passed 174 tests across Chromium, Firefox and WebKit, with 60 configured skips.
- Native Windows file association and cold-start update redelivery remain unverified. The disposable Chromium session did not expose the installation command needed for the native launch check. Before changing recovery startup or update semantics, test a real installed app opening a file with an update waiting, then reload and verify the exact drawing, dirty state, and Save destination.
- The first implementation milestone is three independently recoverable dirty drawings and a replacement that preserves the exact outgoing revision. Also verify old-build coexistence, failed checkpoints, worker retries after Save or Discard, and the update fallback in §8. The spike added no permanent runtime code. A switcher would require separate measurements of retained document and Undo memory, remount cost, and AI result lifetime under §3.2.

# Multiple sessions: decision proposal

Status: proposal for the owner, 10 December 2026. Research only: nothing here authorizes implementing multi-session UI.

## 1. Decision

1. **The library stays one document per element.** `<pixiful-editor>`, `createPixelEditor` and the host controller keep their one-document, one-session contract. A host that wants several canvases mounts several elements, which already works. No new public API.
2. **Phase 1 (recommended now): one drawing per browser tab, with per-drawing recovery.** The standalone app replaces its two-slot recovery store with one record per drawing, uses Web Locks to know which drawings are open in a live tab, and lists every other recoverable drawing in Recover work. Multiple sessions then means multiple browser tabs or installed-app windows, which the browser already handles. This also fixes a data-loss bug the app has today (§2.2).
3. **Phase 2 (needs owner decision): in-app session switcher.** Only if the owner wants several drawings inside one tab. It builds on phase 1 storage unchanged and is app-only code.
4. **Rejected: a multi-document core or element** (one editor holding several documents). It would touch every contract in [host-controller.md](../architecture/host-controller.md) §4 (session ids, tokens, history, policy, `persistrequest`) for a need hosts can already meet with several elements, against Product principle 4 (a guest in someone else's app) and 5 (fewer, better).

## 2. What exists today

### 2.1 Library and embed boundary

- One document and one bounded history per element; `historyLimitMB` defaults to 128 MB ([workspace.ts](../../src/ui/workspace.ts)).
- Replacing the document (New, Open, drop, `load`) starts a new controller `sessionId` and history ([host-controller.md](../architecture/host-controller.md) §4.1). One controller per mount.
- Disconnecting an element destroys its workspace but keeps the document and its history in `preserved`; re-inserting re-mounts around it ([element.ts](../../src/element.ts) `disconnectedCallback`). The view (zoom, scroll), tool state and selection are rebuilt.
- Several editors per page are supported. WebGL contexts are shared through a page-wide budget of 2; hidden or disconnected editors hold none ([backend.ts](../../src/ui/render/backend.ts)).
- Persistence is the host's. `RecoveryProvider` is already list-shaped: many entries, per-entry preview, exact-revision `recover(id)`/`discard(id)`, attention and acknowledge ([types.ts](../../src/types.ts)). The chooser already lays out several entries with thumbnails.
- Drop and Open take one file: `dataTransfer.files[0]` ([workspace.ts](../../src/ui/workspace.ts) drop handler).

### 2.2 Standalone app

- IndexedDB database `pixel-editor`, version 2, store `autosave`, two keys: `current` and `previous` ([autosave.ts](../../app/autosave.ts)). Every tab shares them.
- Writes are compare-and-swap on the whole record (`docId`, `seq`, `savedAt`, `title`, project text, `needsFileSave`) and resolve on transaction commit. The write runs in a worker ([recovery-writer.ts](../../app/recovery-writer.ts)) with a page fallback. A same-drawing write with an unexpected stored record raises `RecoveryConflict` (shown as a toast).
- A write for drawing B while `current` holds drawing A moves A to `previous`, overwriting whatever was there.
- Startup loads `current` onto the canvas; `previous` is offered in Recover work, where recovering swaps the two in one transaction ([main.ts](../../app/main.ts)).
- Leaving the page (`visibilitychange` hidden, `pagehide`, `freeze`) flushes the pending write. A PWA update backs up `current` and reads it back before reloading ([pwa.ts](../../app/pwa.ts)).
- `launchQueue` opens `files[0]`; the manifest has no `launch_handler`.

**Bug: three drawings in flight lose one.** With tabs A, B and C each editing a different unsaved drawing, every autosave pushes the occupant of `current` into `previous`, and the third drawing's record is overwritten. If the browser then crashes, only two of the three survive, and which two depends on write order. Two tabs also ping-pong: each write of A moves B to `previous` and back. The same happens in one tab when a person opens drawing 1, edits, opens 2, edits, opens 3: drawing 1's unsaved record is gone. Phase 1 fixes this whether or not phase 2 ever ships.

**Compatibility constraint.** Older builds open `pixel-editor` at version 2. Bumping that version makes an open older tab fail every write (`VersionError` on open, or `versionchange` blocking), so new storage must go in a **new database**, not a schema bump (§6.4).

## 3. UI

### Phase 1

- No new controls. Each browser tab or app window is one drawing, as today.
- Recover work lists every recoverable drawing not open in a live tab, newest first, with title, compact time and thumbnail (all existing chooser features). The attention badge marks unseen records that need a file save.
- Open in another tab is not offered from the chooser. A record held by a live tab is not listed (§6), so recovering never fights a tab.
- Opening files with the installed app: add `"launch_handler": { "client_mode": "navigate-new" }` so each launch gets its own window. Several files in one launch: the app opens the first and says how many it did not open (§5).

### Phase 2 (if approved)

- A **session switcher in the Document menu**, not a tab strip: "Open drawings" lists the open sessions (title, unsaved dot), plus New drawing. Keyboard: Ctrl+Alt+PageUp/PageDown, avoiding the browser's Ctrl+Tab. The canvas stays the whole screen (Product principle 1). A visible tab strip is a separate owner decision under [design-principles.md](design-principles.md).
- Switching keeps the inactive drawing's document and undo history in memory; the view is restored from a small saved view record.
- Cap: 8 open sessions per tab, and a total undo budget of 256 MB shared across them (the active one keeps its full limit, inactive ones are trimmed first). Hitting the cap says so; nothing is closed silently.
- Close session: the existing unsaved-changes prompt ([close.ts](../../src/ui/close.ts)) applies per session. Closing leaves its recovery record in place when it needs a file save.

## 4. What is saved and recovered

| Item | Saved | Notes |
| --- | --- | --- |
| Project (layers, frames, palette, title, Aseprite remainder) | Yes | As today: the project file text. |
| `seq`, `savedAt`, `needsFileSave` | Yes | As today. |
| Last opened time, size and frame count | Yes | Metadata for the list without reading the project. |
| Small PNG thumbnail | Yes | Written with the record, so the chooser never decodes projects to list them. |
| File handle (`FileSystemFileHandle`) | Chromium only | Handles are structured-cloneable; Save then writes back after recovery, after a permission prompt. Elsewhere Save asks again, as today. |
| Undo history, selection, floating paste, tool state | No | Unchanged: history is session-local ([known-issues.md](../project/known-issues.md)). |
| AI attachments and keys | No | Unchanged. |
| View (zoom, scroll) | Phase 2 only | Restores a switched-back session's view; not recovered after a crash. |

### Recover work semantics

- **What is listed:** every record whose drawing is not held by a live tab's lock. A record that needs a file save is listed until it is saved, recovered or discarded. A clean record (saved to a file) stays listed for 7 days as a convenience, then is removed. At most 20 clean records; records that need a file save are never removed automatically.
- **Recover** opens the exact revision. The tab takes that record's lock first, then rereads and compares the record (the existing exact-revision rule), then loads it. Phase 1: the current drawing is not swapped away. If it needs a file save it is already its own record, so recovering simply replaces the canvas and the old drawing appears in the list. The `swapWithPrevious` transaction goes away. Phase 2: the record opens as a new session; nothing is replaced.
- **Discard** deletes the exact revision after the existing confirmation, only if it is unlocked and unchanged.
- **Startup:** a fresh tab reopens the most recently edited unlocked record that needs a file save (today's behavior, generalized). If every such record is locked by other tabs, it starts a new canvas. Other records stay in Recover work with attention. A tab never auto-opens a record held by another tab.
- **Update reload** keeps today's rule: back up the tab's own record, read it back, reload, reopen that exact record (passed by `docId` in `sessionStorage`, so each window reopens its own drawing, not the newest).

## 5. Batch import

- **Library:** unchanged. Drop and `open()` take one image. Several files dropped on the canvas: open the first and show "Opened <name>. N other files were not opened." Today the rest are dropped silently. Importing several images as frames or layers is a separate feature, not part of sessions.
- **Phase 1 app:** a `launchQueue` with several files opens the first in this window. The notice says to open the rest one at a time. Whether the operating system's "Open with" on several files gives one launch with all of them or one launch per file was not verified here; the notice covers the first case and `navigate-new` the second.
- **Phase 2 app:** several files (drop, Open picker with `multiple`, launch) each open as their own session, up to the cap. Each file is decoded, then committed as a session, one at a time. A file that fails is reported by name, and the others still open. Each session gets its recovery record only after its first edit or when it needs a file save, so a batch of 8 PNGs does not write 8 records it does not need.

## 6. Storage, crash consistency and tab concurrency

### 6.1 Store

A new database `pixiful-recovery` (version 1) with two stores:

- `records`, keyed by `docId`: the full record above.
- `meta`, keyed by `docId`: everything but the project and thumbnail, so listing reads only small values.

Both are written in **one transaction**, so `meta` never describes a project that did not commit. The store stays compare-and-swap: a write states the record it expects (`seq` and `savedAt` of the last write it made or read) and aborts with `RecoveryConflict` otherwise. The worker writer and page fallback carry over unchanged; only the key changes from `current` to `docId`.

### 6.2 Crash consistency

- A write resolves on commit (`oncomplete`), as today. Use `durability: "strict"` for writes made while leaving the page and for the update backup, and the default for the debounced autosave.
- A record is deleted only by: a completed file save whose `seq` is at least the record's, under compare-and-swap (as `clearAutosave` does now); a confirmed discard; or the clean-record expiry. A save never deletes a record that newer edits replaced.
- Phase 2: the list of open sessions in a tab is not stored as truth. After a crash, each session's own record is what survives, and each surfaces in Recover work as it is unlocked. No manifest can disagree with the records, because there is none.
- Call `navigator.storage.persist()` the first time a record that needs a file save is written, so the browser does not evict recovery under storage pressure. A `QuotaExceededError` uses the existing "recovery unavailable" alert, and drops the thumbnail before failing the write.
- Startup validates every record (the existing `recoveryRecord` checks). An unreadable record is listed as unavailable and kept, never deleted automatically.

### 6.3 Browser-tab concurrency

- **Ownership by Web Lock.** A tab holds `navigator.locks.request("pixiful-doc:" + docId)` for each drawing it has open, for as long as it is open. The browser releases the lock when the tab closes, crashes or is discarded, which is exactly the "not open anywhere" signal recovery needs. Supported in all current engines (Safari 15.4+).
- **Listing** uses `navigator.locks.query()` to hide held records. Taking a record (recover, startup) uses `{ ifAvailable: true }` and re-checks the record afterwards, so two tabs cannot both open it.
- **Same drawing in two tabs** cannot happen through recovery any more. A second tab that opens the same *file* gets a new `docId`, as today: two independent drawings.
- **Change notices.** A `BroadcastChannel("pixiful-recovery")` posts `{ docId }` after each commit, delete or lock change, so other tabs refresh the Recover work list and badge. The `focus` and `visibilitychange` re-reads stay as the fallback.
- **Bfcache and freeze.** A page in the back/forward cache keeps its locks, so its drawing stays unlisted. That is correct: it can come back.
- **No Web Locks** (old browser or a blocked context): treat every record as unlocked, list all except the tab's own, and keep compare-and-swap as the only guard. That is no worse than today.

### 6.4 Migration and mixed versions

- On startup, the new build reads `pixel-editor` `current` and `previous` and copies each into `pixiful-recovery` under its own `docId`, unless a record there has the same `docId` with an equal or greater `seq`. It never writes to or deletes from `pixel-editor` during the transition release.
- During an update, older tabs keep writing `pixel-editor`. The new build repeats the import whenever it lists records, so their work still shows in Recover work. Any conflict resolves by `seq`, and ties keep both as separate entries.
- One release after the transition, the new build deletes `pixel-editor` once no older tab is alive. A `pixiful-app-version` Web Lock held by every tab of a build answers that question.

## 7. Implementation plan

Phase 1 is app-only (`app/`) except the library's drop notice. Phase 2 is app-only.

1. `app/recovery-store.ts`: the §6.1 store with `list`, `read`, `write` (compare-and-swap), `remove` and `importLegacy`. It replaces `autosave.ts`'s two-slot functions. The worker protocol keeps its shape.
2. `app/doc-locks.ts`: acquire, release and query per-`docId` locks, plus the broadcast channel.
3. `app/main.ts`: drop `previous` and `swapWithPrevious`; feed `RecoveryProvider.list()` from `meta` minus held locks; add `discard` and `attention`/`acknowledge`; startup picks the newest unlocked record; update reload passes its `docId`.
4. Library: a notice for several dropped files (new locale string; translate with `whisper-translate`).
5. Manifest `launch_handler`; a notice for several launched files.
6. ADR in `docs/architecture/adr/` recording §1 and the storage format; [public-api.md](../architecture/public-api.md) is unchanged.
7. Phase 2, only after owner approval: a session manager in `app/` that keeps several `<pixiful-editor>` elements, one connected. A disconnected element keeps its document and history (§2.1). Switching measures re-mount cost under [working-rules.md](../performance/working-rules.md) before any claim of speed. It adds the shared undo budget and the Document menu switcher.

## 8. Testing plan

- **Unit (Vitest):** the store against an in-memory IndexedDB shim: compare-and-swap conflicts, the one-transaction `meta`/`records` pair, expiry that never touches records that need a file save, legacy import by `seq`, and unreadable records kept.
- **E2E (Playwright, extending [recover.spec.ts](../../test/e2e/recover.spec.ts)):**
  - three tabs with three unsaved drawings, then close all: all three are listed in a new tab (fails on today's build: the regression test for §2.2);
  - a drawing open in tab A is not listed in tab B; closing A lists it in B within one broadcast;
  - two tabs recovering the same record at once: exactly one wins, and the other says it changed;
  - a crash simulated by closing the context without `pagehide`: the last committed `seq` is recovered;
  - a file save clears only its own record, and only at that `seq`;
  - legacy `pixel-editor` records appear once after upgrade, and an older-build tab writing during the overlap stays visible (keep the existing older-build tests in recover.spec.ts);
  - the update reload reopens each window's own drawing;
  - several dropped files open the first and show the notice;
  - without Web Locks (stubbed away), recovery still lists and recovers.
- Run in all three Playwright engines; Web Locks and BroadcastChannel differ most in WebKit.
- Not testable here: real browser crashes, storage eviction, iOS background kills. Record them in [known-issues.md](../project/known-issues.md) when phase 1 ships.

## 9. Open questions for the owner

1. Approve phase 1 as a recovery fix (no visible UI beyond a longer Recover work list)?
2. Is phase 2 (several drawings in one tab) wanted at all, or are browser tabs and app windows enough?
3. If phase 2: a menu switcher (proposed) or a visible tab strip?
4. Retention for clean records: 7 days and 20 records, or none at all?

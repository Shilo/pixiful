# ADR 0010 — Standalone drawing recovery

## Decision

Pixiful keeps one drawing in each browser tab or installed app window. Recover work lists independent local drafts. The editor's existing host APIs, document model and Undo history stay scoped to one drawing. The standalone shell owns persistence and calls a private replacement hook after preparing a destination. A dirty replacement settles the outgoing edit, commits the exact project, then rechecks the editor and installs the prepared destination synchronously.

The `pixiful-recovery` database keeps compact heads, project text and a legacy import ledger. An IndexedDB transaction commits the head and artwork together. The worker and page fallback submit the same logical write. WebKit refused IndexedDB artwork Blobs in the review probe, so project Blobs are converted before entering the transaction. Listing reads only heads. The chooser reads and decodes the selected revision.

The app registers a random drawing ID and writer authority before sending a first write. Adopting a draft requires a Web Lock and rotates that authority in IndexedDB. A write checks authority, its logical write ID, the current sequence and the clean watermark. A saved or undone revision cannot revive after a delayed write. The same live owner can write a higher sequence. Discard retires authority for the displayed revision. A context without Web Locks cannot adopt an existing ID. Drafts created by a writer without locks remain copy-only until that writer explicitly leaves the drawing. Abrupt shutdown can leave such drafts copy-only. Explicit copies receive independent IDs.

A normal reload uses the tab's exact recorded draft pointer. A tab without a pointer starts blank, since cold return and a new tab beside a suspended peer can appear identical. A copied or stale pointer can fall back to Recover work. Update reloads have a separate pointer to an immutable checkpoint. A dirty update checkpoint also commits the same project bytes as an ordinary draft. The app can retire its checkpoint after a successful restore, since the ordinary draft already exists. It holds a restored clean checkpoint until the handoff window ends so copied pointers can still open it explicitly. If automatic restore is unavailable, the checkpoint remains visible. After its handoff window, any page retires a dirty checkpoint while the ordinary draft still holds its exact revision, and a clean checkpoint once its restore was acknowledged. An untouched launch that started blank writes no checkpoint, so a tab closed during a quiet update leaves nothing behind. The update stops if the app cannot write its pointer or a native launch has arrived. Installed apps defer quiet updates.

Legacy slots are read in one transaction and fingerprinted off the list and mount paths. The new database records each observed identity and its project atomically and keeps the identity if a draft is discarded. Older builds keep their two slots. They can overwrite revisions between scans, and the new build cannot use a later old-build Save to prove that an imported draft is obsolete. A legacy build cannot identify an update backup by exact tab revision, so imported backups are explicit recovery choices. When the old updater's marker is present, the app points the user to Recover work as soon as those drafts are available.

Recover work's notice is for unsaved work nobody has open. Clean checkpoints, dirty checkpoints that duplicate an ordinary draft, and drawings held by another window stay listed without attention. The app keeps the revision each drawing last showed in the chooser and the one the notice last announced in localStorage. A notice names a revision once across launches, and the badge stays until the chooser shows it.

## Alternatives checked

- Two slots with a replacement checkpoint still lose a third draft.
- Always-copy recovery restores duplicate drafts on ordinary reload. It also needs a rule to stop a delayed write after a Save.
- A lock-only writer depends on the lifetime of every queued worker transaction. The persisted authority and clean watermark distinguish an exact retry, a retired writer and a genuinely newer edit without making native Save wait for the worker to answer.
- Pinning a revision in the mutable drawing head does not keep its bytes if a peer takes the lock after reload starts and saves or edits that drawing. The separate immutable backup covers that interval.
- A fingerprint based on metadata and length can collide for different equal-length artwork. SHA-256 covers the project bytes, title, save state and original identity.
- A switcher would introduce live history, focus and render-lifecycle requirements. Independent recovery works with the existing one-window workflow.

## Limits

IndexedDB completion and strict durability requests cannot prevent browser eviction or a process from being terminated before a transaction starts. A crash can leave the last committed draft ahead of a queued Undo that had yet to clear it. A draft-less ownership head can survive an abrupt tab close. It stores the clean watermark and no artwork. A downloaded file has no native close acknowledgement. Recovered drawings ask for a new destination on Save, and native OS redelivery remains an installed-browser verification step.

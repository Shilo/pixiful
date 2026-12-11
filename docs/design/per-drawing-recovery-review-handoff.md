# Pixiful per-drawing recovery review handoff

## Review target

- Review branch `t3/independent-drawing-recovery` in the worktree `C:/Users/shilo/.t3/worktrees/pixiful/t3-892f7958-c8837b30cd00a785`.
- Tested implementation and integration commit `121bfca`. The handoff was added in a later docs-only commit. Diff `4e6dd50..121bfca` for the implementation. `4e6dd50` is the exact `origin/main` revision integrated at the time of testing. `49c1bb2` is the production baseline used to reproduce the original defects. `7971429` added the initial implementation brief without changing production runtime.
- The [implementation brief](per-drawing-recovery-handoff.md) defines the original scope. The [multiple-session research](multiple-sessions.md) contains the original spike and alternatives. [ADR 0010](../architecture/adr/0010-standalone-drawing-recovery.md) records the accepted design. The [board card](https://github.com/users/Shilo/projects/9/views/3?pane=issue&itemId=337676116) is Done for local implementation and verification.
- The branch and its verification are local. No PR, push to `main`, npm publication, or production Pages verification has occurred. A shipping push to `main` runs CI and, if eligible, publishes to npm and deploys Pages. See [the release process](../project/releasing.md#verifying-a-push-to-main).

### Commit map

| Commit | Scope |
| --- | --- |
| `f0e68de` | Implemented independent drafts, the replacement hook, startup and update recovery, legacy migration, localization, and the first regression suite. |
| `f7def26` | Corrected failed-checkpoint feedback, dialog teardown before queued delivery, expired update pointers, peer-lock refresh, and chooser focus and preview handling. |
| `61f8ad0` | Fixed busy standalone Open overlap and further handoff cases. Added old-build recovery guidance and clean Undo handling for update checkpoints. |
| `4711ece` | Ordered native launches and user-confirmed opens, distinguished old and modern update markers, and made the ordinary dirty draft and update backup use the same captured bytes. |
| `88e3734` | Rechecked native launch freshness at the final mount, persisted acknowledgement of restored clean backups, and tightened legacy handoff notices. |
| `a1fe537` | Normalized layer and frame identities in the Aseprite round-trip test while keeping cel references, frame timing, provenance, and artwork assertions. |
| `666e998` | Kept the recovery action's label DOM stable on unchanged refreshes and read recovered project pixels directly in the contention test. |
| `121bfca` | Integrated the next 20 commits on `main`, adapted the upstream recovery metadata and preview regression to independent drafts, and updated the cold-start and autosave benchmark fixtures. |

## What failed on the old build

1. **The third drawing displaced the first.** Three concurrent tabs committed separate IDs, each with a unique opaque pixel. After all three closed, two snapshots remained in the shared `current` and `previous` slots. The first drawing's ID and pixels were absent.
2. **Replacing a drawing inside the debounce lost its last stroke.** The outgoing canvas contained an opaque stroke at `(5, 5)`. A larger image opened after confirmation. The old recovery entry retained a transparent pixel at that coordinate.
3. **Save could resurrect a draft.** Holding the first worker write, completing Save, then releasing the write recreated a draft for the saved drawing. Reload showed it as unsaved.
4. **Undo could resurrect artwork.** After autosave committed a stroke, Undo returned the canvas to its clean saved state. Reload restored the undone stroke from the stale slot.
5. **Update could reopen a peer's drawing.** With the real production update flow and an IndexedDB barrier, peer slot writes after the final backup readback caused the new page to reopen a peer. The original checkpoint disappeared from both slots. The interleaving used synthetic peer transactions. The resulting loss was reproduced in Chromium, Firefox, and WebKit.
6. **Opener pointers cannot identify a single tab.** A real popup inherited its opener's `sessionStorage`. Changing the opener afterwards did not change the inherited value. Automated candidate tests exercised copied pointers in a shared context. They did not exercise a browser-menu Duplicate Tab action.

The earlier local audit contains the exact fixture pixels, IDs, tool versions, and recovery-model results. It is listed under Evidence below.

## What changed in the shipped path

### Storage, ownership, and worker requests

- [Recovery store](../../app/recovery-store.ts) creates `pixiful-recovery` v1 with `heads`, `projects`, and `legacy`. A head contains small draft metadata, the owner token, lockless mode where applicable, and the highest clean sequence. The artwork sits in its own store. A transaction commits artwork and its head together. The `savedAt` index lets the chooser list metadata without cloning project text. Random `docId` and `writeId` values identify a drawing and a specific revision. A timestamp is useful for display and sorting.
- A new writer registers its authority before sending its first write. The transaction checks that authority and the clean watermark before the duplicate-success path. The same owner can replay the same live write idempotently, and a higher sequence can replace a lower one. A claim rotates the persisted owner. Save advances the clean watermark even with an empty draft head. Discard deletes the exact displayed record and its authority. A delayed physical write cannot create an absent head. See the [IndexedDB transaction scheduling rules](https://w3c.github.io/IndexedDB/#transaction-scheduling).
- [Recovery locks](../../app/recovery-locks.ts) use a per-drawing Web Lock for claiming and discarding. Lock snapshots are advisory for the UI. The action still checks the exact revision in IndexedDB. A writer that registered without locks keeps that fact in its head, since a lock-capable tab can otherwise see a free lock while the lockless tab is still editing. Explicit release clears the copy-only restriction. See [Web Locks termination](https://w3c.github.io/web-locks/#termination-of-locks).
- [Recovery session](../../app/recovery-session.ts) holds a drawing's authority, sequence, optional draft, current write and Save, and native handle. Leaving a session releases the persisted owner after pending work settles and releases the Web Lock even on a cleanup error. The native handle is scoped to that mounted session and kept in memory.
- [Worker client](../../app/recovery-writer.ts) and [worker](../../app/recovery.worker.ts) use the same store operation and logical ID for timed-out or failed worker requests. Conversion of project Blobs to text takes place before entering the transaction. A reviewer reproduced WebKit refusing an 8 MB Blob written directly to IndexedDB, which is why the store persists text. The reply includes compact metadata and the character count used by the autosave benchmark. A successful reconciliation re-arms recovery error reporting.

### One replacement path and exact Save semantics

- [Standalone app](../../app/main.ts) installs a private replacement hook through [standalone-file-open](../../src/ui/standalone-file-open.ts). [File IO](../../src/ui/file-io.ts), [New](../../src/ui/document-dialogs.ts), the standalone chooser, and the installed-file launch consumer use it. Coverage includes New, file picker, project paste or drop, image Open as new drawing, native launch, Recover, and standalone programmatic Open. [Element](../../src/element.ts) and [workspace](../../src/ui/workspace.ts) changes route standalone entry points through the hook while retaining the embedded host APIs and capability checks.
- Incoming data is prepared once. After user consent, the boundary refuses active mutations, playback, a host tool, or a floating selection that would clip. Settling otherwise commits the floating edit before capturing the outgoing revision. The app serializes transitions and in-flight writes, checkpoints a dirty outgoing drawing with strict durability requested, and rechecks session, document state, sequence, and request freshness before synchronously mounting the prepared result. Storage failures leave the outgoing drawing mounted with a visible explanation. Clean replacement clears a stale ordinary draft and the old tab pointer.
- A native file launch is registered before the early PWA startup path. The app numbers deliveries, retains the newest queued one, defers through transient dialogs, and checks unconfirmed native freshness at the final mount. A user-accepted dirty Open finishes before a native launch queued during its confirmation. Explicit later local and programmatic opens supersede older queued launches. Only a winning native mount binds its handle to Save. A picker cancellation leaves pending drop work available.
- Save settles floating pixels before capturing the file, title, history revision, drawing sequence, and destination. The native picker starts in the original gesture. Editing can continue while Save writes. Replacement and update wait or refuse while the captured Save remains pending. A file-backed Save acknowledges the revision after `FileSystemWritableFileStream.close()` succeeds. Recovery cleanup advances only through the captured sequence, preserves newer edits, and reports cleanup errors separately. Download fallback can observe the request to download. See the [File System Standard](https://fs.spec.whatwg.org/#api-filesystemfilehandle-createwritable).
- The important race is saved A → edit B → begin saving B → Undo to A. A is temporarily clean while the close is pending. Without the Save guard, replacement can leave A with no checkpoint just before the native write makes B the saved revision and A dirty. The lifecycle test holds `close()` so the app must keep A mounted through that reconciliation.

### Recover work, ordinary startup, and PWA updates

- [Recovery dialog](../../src/ui/recovery-dialog.ts) uses [private standalone chooser actions](../../src/ui/standalone-recovery-chooser.ts) for **Open a copy**, exact discard, and ownership refresh. Standalone previews decode the selected revision only. Selection changes cancel preview work, and a temporary preview read error still permits an explicit recovery attempt. The embedded provider retains its existing labels, events, and preview behavior. Revision changes require a fresh selection, and the action uses the selected `docId` and `writeId`. The app excludes its currently mounted drawing from the chooser.
- Normal reload reads the exact `pixiful:recovery-drawing` session pointer. Pointerless startup opens a blank canvas and offers Recover work for available drafts. A stale, unreadable, denied, or contested pointer falls back to an explicit choice with a notice where the failure is detectable. A successful ordinary recovery claims the drawing ID. **Open a copy** commits an independent dirty record before mounting it and keeps the source.
- [PWA updater](../../app/pwa.ts) uses `pixiful:recovery-update` for an immutable, separately addressed backup with a 120-second automatic handoff window. A dirty update commits a new ordinary revision using the exact same captured text, then writes and verifies the backup. A successful dirty startup mount can retire the backup because the exact ordinary draft already exists and supplies the next reload. The second backup check during service worker activation reuses the verified attempt while its editor and checkpoint are still current.
- A clean update can restore without creating an ordinary draft. A successful restore acknowledges the clean backup in IndexedDB and hides it in the restoring tab. A copied pointer can still use the explicit backup during the reservation. A later metadata refresh can retire an acknowledged, expired backup even if the first tab closed before its timer. Unacknowledged backups remain available for explicit recovery. Failed handoff or matching against a newer drawing does not consume the only backup. A native file arriving before reload or inability to write the update pointer stops the reload. Installed windows defer quiet updates.

### Migration, merge, and supporting checks

- [Legacy import](../../app/recovery-legacy.ts) reads `pixel-editor` v2 `current` and `previous` in one readonly transaction and uses a SHA-256 fingerprint over the exact project text and relevant identity fields. The new database stores each fingerprint with its imported payload atomically and retains the fingerprint after Save or discard. The older store remains compatible with older tabs. Legacy scans run after startup, on chooser open, and on return with a 30-second throttle and a single in-flight scan. The normal path runs the scan in the worker. The old updater's recent marker can trigger a Recover work notice for a recently imported legacy snapshot. Current builds use a different reload marker.
- Updated ten [standalone locale catalogs](../../app/locales/) and verified catalog keys and substitutions. [Known issues](../project/known-issues.md) now describe per-drawing recovery and its browser limits. ADR 0010 and [the design research](multiple-sessions.md) link the implemented decision.
- `121bfca` reconciled conflicts from upstream changes to the old two-slot runtime, recovery tests, image-import test imports, and known-issue content. The per-drawing stores cover the upstream compact-metadata intent. A new regression retains the upstream guarantee that a preview read failure does not prevent a later Recover action. The independent move and selection changes and their test coverage came from `main`. The cold-start fixture now seeds heads and projects, and the autosave benchmark recognizes modern worker replies and both old and new page-write formats.

## Review findings and disposition

| Challenge | Disposition |
| --- | --- |
| Put a checkpoint into the original two slots. | This preserves the outgoing stroke and still drops the third drawing. Giving each drawing a record resolves both defects. |
| Always open a copy. | Explicit copies are safe when adoption is unavailable. Routine reload uses fenced adoption so it does not accumulate lookalike drafts. |
| Use Web Locks as the only fence. | A late worker transaction, lockless writers, and retries after lost replies require authority checks inside IndexedDB. The store supports deterministic ordering in both claim/write orders. |
| Pin the current drawing's mutable head across an update. | A peer can replace or clear that head after the old tab exits. An immutable checkpoint preserves the intended bytes, and a dirty ordinary draft survives retirement and a second reload. |
| Fingerprint legacy records by metadata and payload length. | Equal-length snapshots can contain different pixels. The importer hashes full content and tests distinct observed payloads with matching metadata. |
| Auto-adopt the newest draft when the tab has no pointer. | A fresh tab can look like a cold return when a peer is suspended or closed around startup. The product uses an explicit chooser in the pointerless case. |
| Repair a stale pointer with the newest head for its previous owner. | Kept the exact pointer and visible chooser fallback. This trades automatic reload convenience for a smaller trust boundary around browser duplication and delayed receipts. |
| Retire a clean update backup as soon as the editor mounts. | Kept it through the bounded handoff so a duplicate tab can still copy it. Persisted acknowledgement allows a later page to clean it up after expiry. |
| A dialog closing can drop a queued native launch or invalidate the action just confirmed. | Drain deferred launches after teardown and the confirming action gets its turn. Later native and programmatic concurrency is also covered by request-generation tests. |
| A clean async native checkpoint can mount the wrong file and bind its Save handle. | Verify the latest request again immediately before mount, including when the newer file is invalid. Preserve an explicit confirmation's priority. |

The final core recovery review was on `88e3734`. GPT-6.2 Soul Medium verified the final native mount fence with deterministic Node probes. Opus 5.5 Medium reviewed clean backup acknowledgement and cleanup. DeepSeek 4.1 Flash Low rechecked the backup, picker, warning, and native race fixes. All three reported no material defects in their respective final review areas. The later test corrections, chooser label change, and upstream integration were verified by the coordinating agent. The three model reviews do not constitute a separate review of `121bfca`.

- [Verify final mount request fence](t3-thread://v2/4bd92ed5-5417-4d87-8dfb-d5737c6cb02d/thread:delegated-task:command%3Amcp%3A29fcd89c-fb8e-4b40-a378-21f21b9d2e92%3Adelegate-task%3A4fe3da15-bfe5-4195-ab35-98a1f43284af)
- [Verify acknowledged backup cleanup](t3-thread://v2/4bd92ed5-5417-4d87-8dfb-d5737c6cb02d/thread:delegated-task:command%3Amcp%3A29fcd89c-fb8e-4b40-a378-21f21b9d2e92%3Adelegate-task%3A140e7aa4-082f-401c-aa71-b13163f7838a)
- [Verify final recovery boundaries](t3-thread://v2/4bd92ed5-5417-4d87-8dfb-d5737c6cb02d/thread:delegated-task:command%3Amcp%3A29fcd89c-fb8e-4b40-a378-21f21b9d2e92%3Adelegate-task%3A34426bd3-f08f-4cf8-9478-5d63e59b749e)

## Verification and evidence

| Scope | Result and qualification |
| --- | --- |
| `121bfca` source, build, and catalogs | Node 24.22.1. `npm run typecheck`, `npm run build`, `npm run check:locales`, and `git diff --check` passed. |
| `121bfca` unit tests | `npm test -- --maxWorkers=1 --testTimeout=15000` passed 1,472 tests, with 17 configured skips. The preceding branch's default timeout had timed out one release-plan test under load. The longer timeout was a local runner option. |
| Integrated production browser matrix | 291 passed and 12 configured skips on Chromium, Firefox, and WebKit. Ran `recover`, `recovery-lifecycle`, `recovery-roundtrip`, `recovery-store`, `pwa`, `image-import`, `menu-actions`, and `editor` against production output using two workers. The extra metadata and preview retry test was added during this run and separately passed in all three engines. |
| Actual installed Windows PWA | Installed the loopback production candidate as a Chromium app in a temporary profile. Verified its real Windows `.pixiful` registration. Windows launched a real project through that registered handler. After an unsaved pencil edit, a second file opened in an installed window while the dirty window still awaited **Update now**. The dirty window restored its title and identical cel data after the update, and a third disk file opened on the updated build. Uninstalled the temporary PWA and verified that its test association was removed. This is desktop PWA behavior on Windows, with a real OS file handler. |
| Benchmark smoke | Cold startup with a seeded independent draft and autosave with worker acknowledgement ran successfully in Chromium. One sample per variant confirms fixture operation only. |
| Earlier integration and device tests | 24 packaged host integration tests passed across three engines on the earlier recovery candidate. A separate production device emulation run passed 99 with 36 configured skips. Mocked host and AI lifecycle checks ran on an earlier candidate. No live paid AI tests ran. |
| Earlier browser diagnostics | WebKit intermittently missed an **Open a copy** click during a heavily loaded run. The chooser now leaves unchanged button text intact during refresh. A separate WebKit trace showed the recovered pixel on canvas while a PNG-based sample helper returned transparent. The contention test now asserts exact pixels from the editable project. The final integrated matrix passed those cases. Firefox once timed out on an unattended update in the pre-merge matrix and passed three isolated reruns. The integrated matrix passed it in all engines. |
| Size | The integrated hard checks passed. The editor chunk measured 118.38 KiB against its 117.00 KiB soft target, and first interaction measured 143.71 KiB against 142.00 KiB. On the recovery branch before the upstream merge they were 117.75 KiB and 142.44 KiB. The old baseline was 117.04 KiB and 141.73 KiB. These bundle measurements do not establish a runtime speedup. |

### Regression entry points

- [Store tests](../../test/e2e/recovery-store.spec.ts) exercise real IndexedDB ordering, watermark advancement with no draft, higher-sequence edits, idempotent retry, claim, exact discard, and an injected atomic transaction abort. Those tests simulate a lost reply by retrying a committed operation. [Writer unit tests](../../test/unit/recovery-writer.test.ts) use a scripted worker to exercise fallback and timeout behavior.
- [Chooser and autosave tests](../../test/e2e/recover.spec.ts) cover three drawings, last stroke before debounce, contention, mixed lock capability, clean Undo and Redo, delayed first write after Save, distinct legacy bytes, corrupt builds, flush on page hide, host acknowledgement and keyboard actions, and an injected preview read failure.
- [Lifecycle tests](../../test/e2e/recovery-lifecycle.spec.ts) cover Save and Undo overlap, outgoing pointers, expiry, failed checkpoints, busy programmatic Open, legacy update help, native ordering, and a newer launch received inside a real IndexedDB checkpoint transaction. Native launch inputs in this suite are synthetic.
- [Round-trip tests](../../test/e2e/recovery-roundtrip.spec.ts) compare editable Aseprite content and frame metadata, preserve exact imported origin payload, and exercise a copied clean update pointer followed by expiry cleanup after the first window closes. [PWA tests](../../test/e2e/pwa.spec.ts) also verify a dirty update through a second reload and the interaction of file delivery and update backup.

### Local artifacts

The following files are in the original worktree under `test-results/`. They are git-ignored and available on the original machine. A reviewer with a separate checkout can reproduce the tracked suites without them.

- `recovery-handoff-review.md`, `recovery-handoff-probe.spec.ts`, `recovery-handoff-model.test.mjs`, and `recovery-update-probe.spec.ts` contain the baseline investigation.
- `recovery-integrated-unit.log`, `recovery-integrated-browser.log`, `recovery-integrated-preview.log`, and `recovery-integrated-bench-smoke.log` contain results for the combined branch.
- `pixiful-installed-windows-pending.log` contains the successful OS before, pending, and after update run. `pixiful-installed-probe.mjs`, `pixiful-shell-open.ps1`, and `pixiful-installed-ui.ps1` are disposable local harnesses. The probe used Chromium's experimental PWA installation control and a Windows Shell open against the temporary app's registered ProgID. Scratch files under protected AppData could not be opened in an early attempt. Ordinary user Documents fixtures opened successfully. The final test files and temporary app registration were removed afterwards. See [Chromium's Windows PWA integration notes](https://github.com/chromium/chromium/blob/main/docs/windows_pwa_integration.md).
- `recovery-integration.log` and `recovery-devices.log` contain the earlier packaged host and emulated device runs.

## Residual risks and reviewer priorities

1. **Storage durability and quota.** The app starts a write on hide, page leave, or freeze. A browser can kill the renderer before the transaction starts or evict site data after a commit. The dirty debounce can leave a prior committed draft if the browser terminates the page before Undo cleanup or a later edit is durable. `strict` is a transaction hint. Injected aborts establish atomicity, not real-device power-loss behavior. Multiple independent drafts, backups, and legacy imports consume the same origin quota. There is no automatic time-based eviction of unsaved artwork.
2. **Recovery metadata lifetime.** A draftless authority head can survive an abrupt tab close. The head carries a watermark without artwork. A backup whose clean restore was interrupted before the acknowledgement will remain as an explicit recovery entry. If cleanup fails later, another refresh can retry. No-lock writers can leave permanently copy-only sources when they terminate without releasing authority. These policies favor preserving artwork.
3. **Mixed-version limits.** A running old build still has two slots and can overwrite a snapshot between bounded scans. A Save by an old build cannot clean up an already imported copy. The legacy update marker cannot prove ownership of an exact old revision, so that flow surfaces an explicit recovery choice. A rollback to an old app build cannot read new per-drawing records, even though it still sees its old slots. Existing new records stay in the new database for a later compatible build.
4. **Startup and file handles.** An exact pointer can lag IndexedDB when a worker commits and the page dies before updating `sessionStorage`. The newer draft remains in Recover work. Restored and copied drawings ask for a new save destination. Actual Windows file opens were exercised before, during a pending update, and after update. Browser auto-redelivery of an identical OS event into the exact window while it is reloading was not forced with the real shell. Ordering at the application boundary is covered by deterministic simulated launches.
5. **Platform and performance validation.** Automated WebKit is not desktop Safari, Safari Private Browsing, or physical iOS. Browser data eviction, storage pressure on devices, and independent OS association behavior on macOS and Linux remain unverified. The integrated bundle exceeds soft size targets. The benchmark smoke establishes that the fixtures run. It does not establish first-interaction or 4K autosave latency relative to current `main`.
6. **Independent review of integration and release.** Review the merge delta and Windows verification alongside the earlier runtime review. No live-site or CI evidence exists for this branch until it is submitted. Packaged hosts and device emulation are earlier evidence. Release CI should validate the exact integrated revision, and a fresh production session should check the published version and recover three distinct disposable drawings after deployment.

For review, start with `git diff 4e6dd50..121bfca`, `git show --cc 121bfca`, and the store, lifecycle, and PWA tests above. Compare the same transaction in both possible event orders before changing the fence, and use the exact production build for startup and installed-app checks. Read the machine's `browser-tests.md` before launching browser tests and use the available worker budget, unique port base, and output directory.

### Local reproduction commands

From the root with Node 24 and the lockfile dependencies installed, run:

```powershell
npm run typecheck
npm test -- --maxWorkers=1 --testTimeout=15000
npm run build
npm run check:locales
npm run size
```

After checking the browser budget, choose a free port base and output directory. The integrated production matrix used the following command with up to two workers available:

```powershell
$env:PE_TEST_PORT_BASE = '4879'
$results = Join-Path $env:TEMP 'pixiful-recovery-review'
npm run test:e2e -- recover.spec.ts recovery-lifecycle.spec.ts recovery-roundtrip.spec.ts recovery-store.spec.ts pwa.spec.ts image-import.spec.ts menu-actions.spec.ts editor.spec.ts --workers=2 --timeout=60000 --reporter=list --output $results
```

For a reviewer on the same Git repository, create a separate review worktree from the local branch. For a separate clone, fetch the review bundle into a new local review branch after fetching the base `4e6dd50` from `origin/main`. The bundle contains the branch commits after that base and can be verified with `git bundle verify` before fetching.

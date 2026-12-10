# Host controller and viewport extension API

Status: implemented on `main` after `2293673`. It implements the [implementation handoff](host-editor-implementation-handoff.md). The API reference is in [public API §8](public-api.md#8-host-controller), and a walkthrough is in the [embedding guide §5](../guides/embedding.md#5-a-host-controlled-editor).

## 1. Decision

The library now has three surfaces. Each one builds on the previous one.

| Surface | For | Entry |
|---|---|---|
| Drop-in embed | Apps that want an editor and a saved image or project | `editImage`, `createPixelEditor`, `<pixiful-editor>`. Unchanged. |
| Host controller | Apps with their own shell, structure, storage and save flow | `await editor.getController()` |
| Viewport hooks | Apps that add a tool or a passive overlay to the same canvas | `controller.setInteraction()`, `controller.addOverlay()`, `controller.setDisplay()` |

**Chosen approach: integrate with the existing viewport.** The feasibility gate (§2) passed with the existing `Editor`, `Viewport`, `PixelDocument` and `History`. No second canvas or separate adapter was needed.

The controller is a narrow façade over those internals. Every controller call goes through the same document methods, policy checks and history as the built-in UI, so a refusal or an Undo behaves the same whichever surface triggered it.

**What the host retains:**
- its own identities, as host keys;
- durable storage and conflict handling;
- its compositor for any preview presentation;
- the meaning of guide records;
- its app-level actions and inspectors, including the state and callbacks for controls it places in the editor's native chrome.

**What the editor retains:**
- the working draft: pixels, draft records, history and the edit cursor;
- the view.

**Rejected or deferred:**
- **A host-owned replacement history.** No second consumer needs it yet; one timeline already covers both raster and guide edits.
- **A plugin registry, catalogue or loader.** Hosts register their tool and overlays directly.
- **Writable host presentations.** The first release makes a host composite read-only (§4.4).
- **Linked cels**, where one source is shown in several frames. Equal images remain separate cels.

## 2. Feasibility probe (handoff §1)

The probe is reproducible and offline, with synthetic pixels only:
- `test/unit/host-fixture.ts` holds the fixture;
- `test/unit/host-probe.test.ts` covers the model and history half;
- `test/e2e/host.spec.ts` renders through the real viewport in Chromium, Firefox and WebKit.

The fixture is a 20×14 document with three frames (`walk-1`, `walk-2` and a protected `standing` reference) and three layers:
- **Back part:** 5×5 at (2, 5), including a translucent row.
- **Body:** protected context, 7×10 at (6, 2).
- **Front part:** 4×6 at (13, 3), with an opaque pixel on its native right edge.

The back parts in `walk-1` and `walk-2` start with identical RGBA.

| Scenario | Result |
|---|---|
| **1. Source and display.** Ingest keys and read each cel back exactly, with offset and alpha. Show a composite that recolors a shade and hides one pixel. Switch to source, pick the shade, paint it. Undo and Redo, then recompose. | **Pass.** Reads match the input byte for byte. While the composite is shown it is read-only, so painting is refused and nothing enters history. In source, the Eyedropper picks `#3366cc` and the saved cel holds that exact color, while the recomposed display shows the variant. Undo and Redo recompose the display. The e2e test reads the screen through one transform and gets `#3366cc` in source and the variant in preview at the same client point. |
| **2. Move with offsets.** Move a front/back pair one pixel. Try a move that fits the document but clips one native part. Drag past the edge and back. | **Pass.** After the move, native size and offset are unchanged and the content is shifted exactly. The clipping move is refused as a whole with `code: "clipped"`, naming the front part. All bytes stay equal, history is unchanged and no commit event fires. Dragging past the edge and back loses no pixels: the preview keeps the originals until release. |
| **3. One timeline.** Move one cel, paint another, and move a marker on the protected reference. Undo and Redo all three. Play and pause; visit the reference and return. | **Pass.** Undo and Redo replay the three edits in chronological order. Pausing playback returns the display to the edit target. Visiting the reference and returning restores target, zoom and pan. The reference raster stays byte-identical. |
| **4. Fallback.** | Not needed. Native cels fit the common integer projection: a full-size cel buffer plus a per-cel write boundary. Source and host display share one transform. |

**Scale caveat.** Storage is a dense matrix: every allocated cel is a full document-size buffer.
- **Copy cost.** A session costs about `allocated cels × width × height × 4` bytes, within the 512 MiB live budget; `load` refuses anything larger with `code: "budget"`. A character-wide working set (many items × facings × frames) must be bounded by the host before load. The library does not page cels in or out.
- **Read cost.** `readCel` copies only the cel's native rectangle. `capture()` copies every allocated or declared cel.

## 3. Coordinates

- **Document space** uses pixel edges. Pixel (3, 4) covers x ∈ [3, 4) and y ∈ [4, 5); its centre is (3.5, 4.5). Pointer samples and guide positions keep fractions. Snapping is a raster or host decision.
- **Native to document.** A cel loaded at placement (x, y) maps native (nx, ny) to document (nx + x, ny + y). Placement is an integer. The native rectangle is also the cel's **write boundary**: painting, fills, pastes and Move never put pixels outside it, and pixels outside it are never changed.
- **Client space** is CSS pixels, as in `PointerEvent.clientX`. Conversion uses one transform: `documentToClient` and `clientToDocument` are the exact inverse of what the canvas draws. That transform accounts for zoom, pan, device pixel ratio, scrolling and layout.
- **Overlay drawing** uses canvas device pixels. `documentToCanvas` in the render context applies the same transform. Hit targets should be sized in screen space: `GestureContext.zoom` is CSS pixels per document pixel.

## 4. Contracts

### 4.1 Lifetime and identity

- **Acquiring.** `getController()` waits for `ready` and rejects if `ready` rejects. The controller code loads in its own chunk on first call, about 6.8 kB gzip, so standalone editors never fetch it.
- **One controller per mount.** Removing the element disposes it:
  - every subscriber gets `{ type: "disposed" }`;
  - overlays and the host tool are dropped;
  - every method then throws `InvalidStateError`.
- **Re-inserting the element** keeps the document, its history, draft records and policy, because they all live on the document. The old controller stays disposed; call `getController()` again and register overlays and tools again.
- **`load(input)`** validates everything before replacing anything:
  - duplicate, missing, empty or unknown keys are refused;
  - so are cels outside the document, data of the wrong length and over-budget sessions.
  On success it returns `{ sessionId, layers: {key → id}, frames: {key → id} }`.
- **Runtime ids** survive reorder within a session. **Host keys** survive reopening, through the mapping.
- **Replacing the document**, through `load` or a permitted New, Open or drop:
  - creates a new `sessionId`;
  - invalidates old ids and tokens;
  - cancels any gesture;
  - starts a new history.
- The project file format and its id remapping are unchanged. Host keys are not stored in `.pixiful` project files.

### 4.2 State and events

`getState()` returns a frozen, detached snapshot. It includes:
- `target`, the edit cursor;
- `displayFrameId` and `playing`;
- `tool` and `hostTool`;
- `presentation` (`source` or `display`);
- `capabilities`, `dirty`, undo and redo availability and labels;
- `token`, `sequence` and `zoom`.

`subscribe(listener)` returns an idempotent disposer. Events are delivered **in order, in a microtask after the operation that caused them**, so listeners see settled state. A listener that throws is reported through `reportError` and the remaining listeners still run. A listener may call the controller.

| Event | When |
|---|---|
| `commit` | Exactly once per successful edit, Undo or Redo. Carries `origin` (`user`, `host`, `undo`, `redo`), `label`, the addressed `changes`, `token`, `sequence` and `dirty`. Never sent for a no-op, a refusal or a cancellation. |
| `preview` | Uncommitted pixels changed on screen, as during a stroke or a Move drag. The document is never encoded for this event. |
| `refused` | A policy or validation refusal, with a typed `reason`. |
| `cancelled` | A host gesture ended without committing. |
| `save-requested` | The user pressed Save (Ctrl/⌘+S) in a host session. The host captures and saves; the editor saves nothing itself. |
| `target`, `playback`, `view`, `tool`, `dirty`, `saved`, `document`, `disposed` | As named. |

The existing `onChange` callback is unchanged and remains a coarse signal.

The committed-change feed records each transition before any observer runs. An `onChange`, `onDirtyChange` or `onDocumentChange` callback that throws is reported and cannot drop or reorder a commit event.

### 4.3 Source I/O

- **Committed reads wait for settled state.** `readCel()` and `capture()` throw `EditRefusedError` with `busy` while a change is being checked or applied, for example when called from inside `preflight` or in the middle of a transaction. `acknowledgeSaved()` returns `busy` and changes nothing. Inside `preflight`, read the proposed bytes with `proposal.readProposed(address)` instead.
- **`readCel(address)`** returns a detached copy of the cel's native rectangle:
  - straight-alpha RGBA, row-major, `width × height × 4` bytes;
  - `status` is `content`, `transparent` (allocated but all zero) or `unallocated`;
  - `writable` is false, with `protectedReason`, for display-only context.
  It reads the last committed state, so an open stroke is excluded. It returns `undefined` for unknown or stale addresses.
- **`execute(command, expected?)`** validates every member before changing anything, and runs the host's `preflight`, before anything enters history. It returns `{ ok: true, changed, token, sequence }` or `{ ok: false, reason }` and does not throw for refusals. Commands:
  - **`translate`:** moves whole cels by integer document pixels.
  - **`write`:** replaces rectangles inside each cel's boundary.
  - **`draft`:** sets JSON draft records. Values are copied and frozen; `undefined` deletes a record. A label is required.
  - **`insert-frame`:** `{ index, key?, duration?, cels?, clipPositions?, label? }` inserts a frame at document index `index` (0 to the frame count).
    - `key` is optional and must be unique among live frames. Read the new frame's id from `mapping()` or `getState().frames` after the command.
    - `cels` are `{ layerId, x?, y?, width, height, data? }`: the cel's native rectangle (its write boundary, as in `load`) and optional RGBA. They are initial content, so `writable` does not apply; preflight sees the change as `structure`. Layers without a cel start unallocated with a full-document boundary.
    - `clipPositions` are `{ clip, occurrence }`: the frame is inserted before position `occurrence` of that clip (the clip's length appends). They apply in order, each to the clip as the earlier ones left it. An unknown clip or position is refused.
  - **`delete-frame`:** `{ frameId, label? }` deletes a frame and its cels; refused for the last frame. Its clip positions go with it, and a clip left empty is dropped, since `setClips` does not accept empty clips.
  - Frame commands change the structure the host defined, so the user's `frames` capability (off in `fixed-structure`) does not limit them. Preflight still runs, with origin `host`. Their commit carries `{ kind: "structure" }`.
  - **`transaction`:** applies several commands as one Undo step, all or nothing.
- **`expected`** makes a command conditional on the current state. It is checked after any pending gesture or floating paste has been settled, at the point where the command applies. A token from another session or an older state is refused with `stale`.
- **Re-entrancy.** A write while an Undo or Redo is still running is refused with `busy`. A gesture in progress is settled before a command runs, so history keeps the order things happened in.
- **History budget.** A command or transaction too large for the history budget is refused with `budget`. It is never applied and then discarded, and the existing Undo history is kept.
- **Allocation.** A refused or undone change that had created a cel leaves it `unallocated` again, not `transparent`.
- **Structural changes and pending edits.** Duplicate layer or frame, and Delete layer or frame, run in this order: capability, preflight, settle open edits, then capture. A paste that its settle refuses never reaches a copy or an Undo set, and a refused structural change leaves a floating selection untouched.

### 4.4 Presentation and color

- **`setDisplay({ render(frameId) })`** shows a host picture of the document size through the same transform. It is redrawn after every commit, Undo and Redo, and on `invalidateDisplay()`. While a display is shown:
  - painting tools are refused with `display-read-only`;
  - the Eyedropper samples the **source** composite, never the display.
- Host pictures, overlays and the playback frame never appear in `readCel`, `capture()`, the project file, exports or thumbnails.
- Without a host display, standalone picking and export behave as before.

### 4.5 Policy

`setPolicy({ preset, capabilities, tools, writable, preflight, moveGroup })`, or `load({ policy })`, is checked at the command boundary. It covers:
- pointer tools, keyboard shortcuts, paste and drop;
- menus and built-in buttons;
- element methods (`open`, `loadProject`, `newDocument`, `setTool`);
- controller calls.

Hidden chrome does not bypass it. The parts of a policy:
- **`preset: "fixed-structure"`** fixes layers, frames, timing, canvas size, the document itself and the built-in Export. Layer properties and the palette stay editable unless you also pass `capabilities: { layerProperties: false, palette: false }`; PixelDoll should. `fixedStructure()` from `/core` builds the same policy.
- **`tools`** lists the built-in tools the user may pick. Others are hidden from the tool rail and refused by API calls, shortcuts, the keyboard crosshair and a pen's eraser end. After `load` or `setPolicy`, a disallowed current tool switches to the first allowed one. An empty list (`[]`) leaves navigation (Hand) only.
- **Built-in input is inert** while a host tool is active and during playback. That covers pointer, keyboard Enter, nudges, paste and selection commands.
- **File actions in a host session.** Save (Ctrl/⌘+S, `element.save()`) emits `save-requested`. It never downloads and never marks the document saved: a project file holds neither draft records nor keys. Open, New, Canvas size and Export are checked before any file chooser or dialog opens. An image `open()` that is still loading when the host calls `load()` is dropped and never replaces the new session.

- **`writable(address)`** protects cels. They stay visible and pickable.
- **`preflight(proposal)`** sees the label, origin and addressed changes of every proposed change, and `proposal.readProposed(address)` gives the proposed native RGBA of each changed cel, for example to enforce approved shades. It runs synchronously, before history or draft state changes, and must be fast and free of side effects.
- **`previewPaint(proposal)`** optionally checks each built-in pencil, eraser, shape or fill update before it appears. It uses the same proposal format and synchronous callback contract as preflight. A refused first update leaves the canvas untouched. A refusal later in a stroke keeps its last approved pixels. Commit preflight still checks the final state.
- **`moveGroup(target)`** names the cels that Move translates together with the target.

Refusals are typed `{ code, message, address? }`. The UI shows `message` as a notice, except for refusals of controller calls, which go back to the host only. Chrome options (`chrome="minimal"` and so on) control presentation; policy controls what is allowed.

#### Preview a host-supplied image

Set `PixelEditorOptions.imageDownload` before mounting when users need to confirm an image prepared by your application. It replaces the interactive Export dialog, including its menu and shortcut routes. It explicitly enables this download even with `export: false`, which still disables native document export and project downloads. Save, programmatic `exportImage()`, and the host's persistence remain independent. Omit the option to retain the native Export behavior and its policy.

`prepare(signal)` runs once per opening. Capture the pixels and identifying information synchronously, then encode if needed. Return `{ blob, filename, label? }` as a `HostImageDownload`. Supply an encoded PNG, JPEG, or WebP `Blob`, a suggested name, and optionally a short label identifying the image. The dialog previews the same bytes it offers to download and lets the user edit the base name. For example, a host can supply a composite sprite, an approved crop, or a flattened redacted image. The provider only prepares the image. The user's Download action requests the browser download.

Honor the `AbortSignal` when possible. Closing the dialog, replacing the document, or removing the editor cancels pending preparation. A late result is discarded. If preparation or decoding fails, Pixiful shows an error and does not fall back to a document export. Browser download restrictions still apply. For uploads, batches, format choices, or destinations managed by the host, use your own controls and the programmatic APIs.

### 4.6 Move

- **Layer order and cel translation are different operations.** Layer order changes stacking. Move translates pixels within one cel, for one layer in one frame, or within the policy's group.
- **In a host session**, the Move tool with no selection previews the drag as an offset while keeping every original pixel. On release it applies one checked translation. Keyboard nudges use the same command.
- **Clipping.** Interactive whole-cel drag and arrow nudges stop at the shared boundary of their move group. An explicit host translation that would push any visible pixel outside its cel is refused with `clipped` unless clipping is allowed. Fully transparent words that land outside are dropped, and vacated pixels become `0,0,0,0`. Untouched pixels and other cels are never rewritten.
- **Duplicate addresses** are refused. A zero delta, or content that is already all zero, is a no-op.
- **Selections.** Moving a selection, and the standalone Move with its floating paste, are unchanged. Standalone Move may still clip at the canvas edge, as before.
- **Floating pixels and transforms in a host session.** Floating pixels come from a selection being moved, a paste, or a flip or rotate. They are never placed with a visible pixel outside the cel's write boundary:
  - **A flip or rotate** whose result would spill over stays floating. The part outside the piece is drawn half transparent, so the user can drag or nudge it back inside, or cancel with Escape or Undo.
  - **Enter and Done** refuse to place an overhanging block, with `clipped`; it keeps floating.
  - **An implicit settle** puts the block back where it came from, unchanged, with `clipped`, instead of clipping it. An implicit settle is a change of tool, target, frame or document, or a host command (`execute`).
  - **`capture()` and `readCel()` do not settle.** They read the last committed state and leave a floating block live, so a capture taken while a block floats is the revision before it. Save goes through the editor's Save request (the button, the Document menu, Ctrl/⌘+S), which refuses while a block overhangs; keep every host Save control on that path (`setSaveControl`), rather than calling `capture()` directly from a separate button.

  Standalone documents keep clipping at the canvas edge on Enter.

### 4.7 Playback and reference

- **Playback moves only the display cursor.** The edit target does not change.
- **Pause.** In a host session, pausing returns to the edit target. In the standalone editor the timeline stays on the frame where playback stopped, as before.
- **Tapping the canvas during playback** pauses and never paints or starts a gesture.
- **Onion skin** is off by default everywhere. `setOnionSkin(on)` sets it for the session, which keeps the choice across a re-insert. A user toggle arrives as `{ type: "onion-skin", on }`, and `getState().onionSkin` reports it.
- **`saveView()` and `restoreView()`** park and restore the target, zoom and pan, so a host can visit a protected reference frame and come back. Changing target, tool, document or playback cancels a host gesture in progress.

### 4.7a Clips

`setClips(clips)` scopes the timeline to host-supplied sequences, so one document can hold several animations (Walk, Cross punch) and frames outside them (a Standing reference). A clip is `{ key, name, occurrences: [{ frameId, duration?, label? }] }`. A frame may appear at several positions (A, B, A).
- **While a clip is active:**
  - **the filmstrip** shows its positions in order, under the clip's name, with a tile per position; a tile repeating an earlier frame says so in its accessible name;
  - **`,` and `.`** move between its positions and wrap within it;
  - **playback** plays its positions with their durations (a position's `duration` overrides the frame's, for playback only);
  - **the onion skin** ghosts its previous and next positions. The target's own frame is never ghosted, and a frame both before and after is drawn once.
- **A position is state.** `getState().activeOccurrence` is the edit target's position and `displayOccurrence` the position playing. The `clip` event (`{ key, occurrence }`) and the `playback` event (`occurrence`) carry them.
- **Every position edits its source frame.** Selecting a repeated position sets the target to that frame; an edit there is the same edit at every position that shows it.
- **Leaving and returning.** `setTarget()` to a frame outside the active clip ends it (a `clip` event with `key: null`). With clips set and none active, the strip is empty ("No clip"), and stepping, playback and the onion skin do nothing. `setActiveClip(key, occurrence?)` returns. `setClips(null)` restores whole-document behaviour.
- **Lifetime.** Clips are view state: `setClips` is not in history, clips are kept by `restoreView` and cleared by `load`. `setClips` keeps the active clip when its key remains and it still holds the target. `getState().clips` reports the current clips.
- **Frame changes carry clips.** Inserting or deleting a frame, by the user or with `insert-frame` and `delete-frame`, changes the clips in the same Undo step, and Undo and Redo restore the clips, the active clip and position, and the target as they were around that change.
  - Deleting a frame drops its positions, clears it where it is an alternate and drops a clip left empty. The target keeps its place in the active clip.
  - A user New or Duplicate frame while a clip is active goes right after the target's position, so the new frame stays in the clip.
  - Accepted limit: Undo or Redo of a frame change restores the clips as they were around it, replacing any `setClips` made since.
- **Validation.** Unknown frames, empty clips, duplicate keys, a duration outside 1–65535 ms and a label over 40 characters are refused with `EditRefusedError`; nothing changes.

### 4.8 Viewport hooks

- **`addOverlay({ render }, { order })`** draws after the selection outline and before the tool cursor. Overlays draw in ascending `order`, then in registration order. Each one draws in a saved and restored context, so it cannot leak state into the artwork. It returns an idempotent disposer. Call `invalidateOverlays()` to redraw.
  - **Overlays draw on a transparent canvas over the artwork when a GPU backend is active** (WebGL 2, the default where the browser has it, or WebGPU; ADR-0009). Stroking, filling, text, images and `globalAlpha` look the same as on Canvas 2D. Reading artwork pixels from `ctx` (`getImageData`) returns only overlay pixels there, and `globalCompositeOperation` modes that combine with what is below (`multiply`, `destination-out`, `difference`, …) combine with the other overlays only, not with the art. This is a behavior change from versions that drew everything on one canvas. Read artwork pixels with `readDisplayCel`, `readCel` or `capture()` instead. PixelDoll's overlays only stroke and fill. The active backend is `data-renderer` on the `.stage` element.
- **`setInteraction({ label, cursor, begin, hover, keydown })`** activates one host tool. If the tool is removed or replaced inside `begin()`, a returned gesture gets a single `cancel("tool-change")` and never a `commit`. A declined contact stays tracked, so a second finger can still pinch. A pen landing cancels a touch gesture. The built-in tool choice is kept and returns when the user selects any built-in tool. While the host tool is active:
  - **Navigation keeps priority:** middle-button pan, Space-pan, wheel and pinch zoom.
  - **Other primary input goes to `begin`.** If `begin` returns nothing, the input stays inert and never reaches Pencil.
  - **A claimed gesture receives coalesced `update(samples)` and exactly one terminal call**: `commit(sample)`, or `cancel(reason)`. The reasons are `pointercancel`, `capture-lost`, `escape`, `pinch`, `second-pointer`, `tool-change`, `target-change`, `playback`, `blur`, `document` and `teardown`.
  - **Hover** is separate from dragging.
  - **`keydown`** may claim keys while the canvas has focus.
- **`setHostChrome({ controls, toolOptions, status })`** describes the host's native workspace controls and status. The editor manages fit, layout, keyboard access, and control identity. The host keeps ownership of values and callbacks. See [Native host chrome](public-api.md#native-host-chrome).
- **`dismissTransient()`** lets a host dismiss an editor-owned dialog or popover before processing a Back action.
- **`setHostTools([{ button, interaction }])`** puts host tools in the editor's own tool controls, after the built-in tools: the desktop rail, the compact dock on phones and the tools popover. `button` is `{ label, icon, key?, about? }`. The icon is SVG path data on a 24 × 24 grid, stroked like the built-in icons; the editor builds the elements itself, so no host markup is inserted.
  - **Pressing it, or its shortcut,** is `setInteraction(interaction)`. It shows as pressed while that interaction is active, and a built-in tool ends it as before.
  - **In a collapsed dock** (narrow or short hosts), the active host tool is the one tool shown; pressing it opens every tool.
  - **The shortcut** is one letter that none of the editor's own shortcuts uses (today J, K, P, Q, R or T). It follows the other tool keys.
  - **At most eight.** `[]` removes them, and so does disposal. Malformed input throws `TypeError`; a taken or duplicate shortcut throws `EditRefusedError`; nothing changes.
- **Host errors.** An overlay, display or interaction that throws is reported and does not break the editor. Unmatched `save()` calls in an overlay are unwound, so no clip or transform leaks into later drawing.
- **Playback** marks the frame on screen in the timeline; the edit frame keeps its own highlight.

### 4.9 History and save

- **One bounded history per session.** Raster edits, structure edits and host draft edits share it.
- **Revisions.** History has a revision identity, separate from its monotonic `sequence`. Revisions are unique per realm and never reused:
  - Undo back to a saved point returns its token again;
  - a branch at the same depth, trimming, clearing and an oversized command each get new identities.
- **One Undo rule for every route:** keyboard, toolbar, Document menu, `element.undo()`, `controller.undo()` and the two-finger tap.
  - **Something live is cancelled first, and nothing else changes.** That covers a host gesture (its `cancel("undo")`, exactly once, and never a late commit), a stroke or drag, or a floating selection.
  - **Only when nothing is live** does Undo reverse the last committed step.
  - **The announcement names what happened:** "Cancelled", "Stroke cancelled", "Selection put back" or "Undid <label>".
  - **`controller.undo()`** returns `changed: false` when it only cancelled.
  - **Redo** does nothing while anything is live.
- **Undo and Redo apply the command before moving the cursor.** If applying throws, the cursor and content stay put and the error is rethrown.
- **`capture()`** is synchronous and detached. It holds the committed pixels of every allocated or declared cel, the draft records and the token, all from one state.
- **`acknowledgeSaved(token)`** returns one of:
  - `saved`, with `dirty` true when newer edits exist;
  - `superseded`, for an older capture after a newer one was acknowledged;
  - `stale-session`;
  - `invalid`;
  - `busy`, when called while a change is being checked or applied.
  After a failed save, simply capture and acknowledge again. Undo after a save makes the document dirty again.
- **Existing flow.** `markSaved()`, `onSave` and the `save` event are unchanged. Persistence is the host's job; history is session-local and is not restored across reloads.
- **Leaving the page.** The element's `persistrequest` event (`{ reason: "hidden" | "pagehide" | "freeze" }`, [public-api.md](public-api.md#events)) fires when the page is hidden, unloaded or frozen while the document is dirty. A host with a debounced save starts it there (`capture()`, then the write), as the standalone app flushes its autosave.

## 5. Package and size

Gzip sizes were measured with `node scripts/size-check.mjs` (`npm run size`, also part of `test:all`), against [the budget](../performance/performance-budget.md).

| Part | Baseline `2293673` | Now | Budget |
|---|---|---|---|
| Loader entry (`index.js` and static imports) | 3,018 B | 3,032 B | ≤ 3 KiB (3,072 B) |
| Editor chunk (`mount-*.js`) | 48.16 KiB | 50.88 KiB | ≤ 60 KiB |
| First interaction, aggregate (loader, editor, `core.js`) | 63.84 KiB | 70.13 KiB | ≤ 80 KiB |
| Controller chunk (only on `getController()`) | none | 6.75 kB | none |
| GIF encoder in the initial graph | no | no | must be no |

- **Package.** The manifest is still `private: true`. `npm pack` (as in `scripts/integration.mjs`) produces the installable tarball with the full `dist/` tree, including lazy chunks, declarations, the GIF worker and source maps. Publishing, the registry name and Pages deployment are separate steps.
- **Compatibility, covered by `npm run test:integration` from a fresh tarball:**
  - vanilla JS with Vite;
  - TypeScript 7 with Vite 8, including `checkJs` over the shared host logic;
  - React;
  - the bundled host-controller example;
  - a no-build static page under a sub-path, using an import map for the host example;
  - Node import of the root entry with no DOM;
  - `/core` with no DOM globals.
  
  Browsers: Chromium, Firefox and Playwright WebKit.

## 6. Review round 1 (2026-11-30)

An independent review of `3430f6b` returned "not ready" with four blockers and six important findings. All were fixed in the follow-up commit, each with a regression test (`test/unit/host-controller.test.ts` "review fixes", `test/e2e/host.spec.ts` "review fixes").

| Finding | Fix |
|---|---|
| A capture taken inside a refused transaction's preflight was acknowledged as saved | Committed reads and acknowledgements refuse with `busy` while a change is checked or applied; `proposal.readProposed()` gives preflight the proposed pixels |
| Ctrl+S, Ctrl+O and Ctrl+Shift+E downloaded, picked or exported in a host session | Save routes to the host (`save-requested`); Open, New and Canvas size are checked before any picker; new `export` capability, off in the preset; a project download never marks a host session saved |
| An `open()` still loading replaced a session loaded afterwards | `load()` invalidates pending opens; policy is checked again before an open applies |
| Enter, playback and a retained tool could paint past the policy | One gate in `Editor.pointerDown` and `canPaint`; tool policy enforced on load and `setPolicy`; held tools (pen eraser, Alt picker) are checked too |
| An older save overwrote a newer one in the example's storage | The example orders the durable write; PixelDoll must do the same inside its storage transaction |
| A grouped change over the history budget discarded Undo; rollback left cels allocated | The group is refused before it is recorded; undo and rollback restore `unallocated` |
| An interaction removed in `begin()` still got `commit()`; a declined touch blocked pinch; a pen could orphan a touch gesture | Each is fixed as described in §4.8 |
| The token was checked before settling; observers could drop or reorder commits | The token is checked after settling; transitions are recorded before observers run; host callbacks are isolated |
| `__proto__` keys vanished from the mapping and captured drafts | Mappings and drafts are built from own properties |
| A window-wide error suppressor; overlay state could leak | Removed; refusals are handled where they arise; overlay `save()` calls are unwound |

**Re-check of `a06d95d`** ("ready with changes"). The reviewer re-ran the gate and replayed the original scenarios, which passed, and found four more edge cases, fixed in the next commit:

| Finding | Fix |
|---|---|
| A stroke committed after its cel became protected mid-stroke | Write permission is checked again when a stroke commits; a refused stroke rolls back |
| A gesture whose target changed inside `begin()` still committed | After `begin()`, the session, target and playback state are compared; a stale gesture gets one `cancel` (`target-change`, `document` or `playback`) |
| `load()` called from preflight let a command report success for the replaced session | Replacing the document while a change is checked or applied is refused with `busy`; a command re-checks the document after settling |
| A capture during an open stroke reported a never-committed cel as `transparent` | Captures and `readCel` use committed allocation state as well as committed bytes |

**Studio dogfood of `c682936`** passed offline in a disposable PixelDoll checkout:
- direct entry into the intended frame, layer and tool;
- shared Undo for raster and joint edits;
- file-free Save and retry through PixelDoll's IndexedDB writer;
- reload, and export of the accepted pixels.

It found one packaging issue: the inlined GIF worker carried a `sourceMappingURL` comment that PixelDoll's distribution guard rejects. The library now builds with `sourcemap: "hidden"`. The `.map` files still ship, but no file references them. `npm run test:integration` fails if any packaged file carries the comment.

**Not changed, by decision:** tokens stay opaque in-memory objects (persist your own baselines). `PixelDocument.host` and the other session bookkeeping on `/core` are internal, not part of the supported contract. The Studio dogfood remains a separate task.

## 7. For the PixelDoll integration session

- **Adapter.** Build PixelDoll's adapter on `load` with host keys (one layer per piece and facing slot, one frame per pose frame), `writable` for protected context, `moveGroup` for the pieces of one item, and `setDisplay` for its canonical compositor. Paint only in source. The probe's front/back pair is the pattern for padded item pieces.
- **Native cels.** Pass each cel's native size and integer placement as `x, y, width, height`. Read and write back with `readCel` and `execute({ type: "write" })`, or take a `capture()`. Bytes round-trip exactly. Pixels outside the native rectangle can never appear.
- **Joints.** Store joints and other guide metadata as draft records (JSON) and change them with `execute({ type: "draft", label })`. They then share Undo with pixels and are captured with the same token. The example's `Guides` tool shows drag, named selection of overlapping guides, numeric entry and keyboard nudges. Give Joints a native button with `setHostTools` (for example key J) instead of a button outside the editor.
- **Clips.** Pass the working set's clips to `setClips` with each clip's frame order, repeats included, and switch with `setActiveClip`. Standing and other references stay outside every clip and are reached with `setTarget`. With clips set, onion skin only ever shows the active clip's neighbours.
- **Saving.** Use `capture()`, then the host save, then `acknowledgeSaved(token)`, and check `status`. Never acknowledge a token from before a `document` event. Order the durable write itself: check the stored baseline inside the storage transaction, so an older, slower save can never overwrite a newer one. Listen for `save-requested` to handle Ctrl/⌘+S.
- **Policy.** Use `preset: "fixed-structure"` with `capabilities: { layerProperties: false, palette: false }` and an explicit `tools` list. Use `preflight` with `readProposed` for approved shades and body-region rules. Keep `writable`, `moveGroup` and `preflight` fast, synchronous and free of side effects.
- **Working set.** Load the current clip or facing plus the context it needs. As a reference point, 128×128 × 20 layers × 8 facings × 8 clips × 12 cells is about 960 MiB, over the 512 MiB budget.
- **Scope.** Recolored preview, occlusion and tuck rules belong in the host compositor passed to `setDisplay`. That view is read-only, and the Eyedropper samples source.
- **Not provided:**
  - linked cels sharing one source across frames (a clip may show one frame at several positions, but `mirror` relations and a mirrored display are the adapter's job);
  - a writable "as worn" view;
  - a setter for mirror or shape tool settings;
  - durable history.
- **Not verified:** real Safari, Apple Pencil and other pens, and screen readers (see [known issues](../project/known-issues.md)). Touch arbitration is covered only by emulation.

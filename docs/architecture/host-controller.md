# Host controller and viewport extension API

Status: implemented on `main` after `2293673`. It implements the [implementation handoff](host-editor-implementation-handoff.md). The API reference is in [public API §8](public-api.md#8-host-controller), and a walkthrough is in the [embedding guide §5](../guides/embedding.md#5-a-host-controlled-editor).

## 1. Decision

The library now has three surfaces. Each one builds on the previous one.

| Surface | For | Entry |
|---|---|---|
| Drop-in embed | Apps that want an editor and a saved image or project | `editImage`, `createPixelEditor`, `<pixel-editor>`. Unchanged. |
| Host controller | Apps with their own shell, structure, storage and save flow | `await editor.getController()` |
| Viewport hooks | Apps that add a tool or a passive overlay to the same canvas | `controller.setInteraction()`, `controller.addOverlay()`, `controller.setDisplay()` |

**Chosen approach: integrate with the existing viewport.** The feasibility gate (§2) passed with the existing `Editor`, `Viewport`, `PixelDocument` and `History`. No second canvas or separate adapter was needed.

The controller is a narrow façade over those internals. Every controller call goes through the same document methods, policy checks and history as the built-in UI, so a refusal or an Undo behaves the same whichever surface triggered it.

**What the host retains:**
- its own identities, as host keys;
- durable storage and conflict handling;
- its compositor for any preview presentation;
- the meaning of guide records;
- its own buttons and inspectors.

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
| **1. Source and display.** Ingest keys and read each cel back exactly, with offset and alpha. Show a composite that recolours a shade and hides one pixel. Switch to source, pick the shade, paint it. Undo and Redo, then recompose. | **Pass.** Reads match the input byte for byte. While the composite is shown it is read-only, so painting is refused and nothing enters history. In source, the Eyedropper picks `#3366cc` and the saved cel holds that exact colour, while the recomposed display shows the variant. Undo and Redo recompose the display. The e2e test reads the screen through one transform and gets `#3366cc` in source and the variant in preview at the same client point. |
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
- The project file format and its id remapping are unchanged. Host keys are not stored in `.pxproj`.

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
| `target`, `playback`, `view`, `tool`, `dirty`, `saved`, `document`, `disposed` | As named. |

The existing `onChange` callback is unchanged and remains a coarse signal.

### 4.3 Source I/O

- **`readCel(address)`** returns a detached copy of the cel's native rectangle:
  - straight-alpha RGBA, row-major, `width × height × 4` bytes;
  - `status` is `content`, `transparent` (allocated but all zero) or `unallocated`;
  - `writable` is false, with `protectedReason`, for display-only context.
  It reads the last committed state, so an open stroke is excluded. It returns `undefined` for unknown or stale addresses.
- **`execute(command, expected?)`** validates every member before changing anything, and runs the host's `preflight`, before anything enters history. It returns `{ ok: true, changed, token, sequence }` or `{ ok: false, reason }` and does not throw for refusals. Commands:
  - **`translate`:** moves whole cels by integer document pixels.
  - **`write`:** replaces rectangles inside each cel's boundary.
  - **`draft`:** sets JSON draft records. Values are copied and frozen; `undefined` deletes a record. A label is required.
  - **`transaction`:** applies several commands as one Undo step, all or nothing.
- **`expected`** makes a command conditional on the current state. A token from another session or an older state is refused with `stale`.
- **Re-entrancy.** A write while an Undo or Redo is still running is refused with `busy`. A gesture in progress is settled before a command runs, so history keeps the order things happened in.
- **History budget.** A command too large for the history budget is refused with `budget`. It is never applied and then discarded.

### 4.4 Presentation and colour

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
- **`preset: "fixed-structure"`** fixes layers, frames, timing, canvas size and the document itself. `capabilities` overrides individual flags. `fixedStructure()` from `/core` builds the same policy.
- **`tools`** lists the built-in tools the user may pick. Others are hidden from the tool rail and refused by API calls and shortcuts.
- **`writable(address)`** protects cels. They stay visible and pickable.
- **`preflight(proposal)`** sees the label, origin and addressed changes of every proposed change. It runs synchronously, before history or draft state changes.
- **`moveGroup(target)`** names the cels that Move translates together with the target.

Refusals are typed `{ code, message, address? }`. The UI shows `message` as a notice, except for refusals of controller calls, which go back to the host only. Chrome options (`chrome="minimal"` and so on) control presentation; policy controls what is allowed.

### 4.6 Move

- **Layer order and cel translation are different operations.** Layer order changes stacking. Move translates pixels within one cel, for one layer in one frame, or within the policy's group.
- **In a host session**, the Move tool with no selection previews the drag as an offset while keeping every original pixel. On release it applies one checked translation. Keyboard nudges use the same command.
- **Clipping.** A visible pixel (alpha > 0) that would leave its cel's boundary refuses the whole move with `clipped`. Fully transparent words that land outside are dropped, and vacated pixels become `0,0,0,0`. Untouched pixels and other cels are never rewritten.
- **Duplicate addresses** are refused. A zero delta, or content that is already all zero, is a no-op.
- **Selections.** Moving a selection, and the standalone Move with its floating paste, are unchanged. Standalone Move may still clip at the canvas edge, as before.

### 4.7 Playback and reference

- **Playback moves only the display cursor.** The edit target does not change.
- **Pause.** In a host session, pausing returns to the edit target. In the standalone editor the timeline stays on the frame where playback stopped, as before.
- **Tapping the canvas during playback** pauses and never paints or starts a gesture.
- **`saveView()` and `restoreView()`** park and restore the target, zoom and pan, so a host can visit a protected reference frame and come back. Changing target, tool, document or playback cancels a host gesture in progress.

### 4.8 Viewport hooks

- **`addOverlay({ render }, { order })`** draws after the selection outline and before the tool cursor. Overlays draw in ascending `order`, then in registration order. Each one draws in a saved and restored context, so it cannot leak state into the artwork. It returns an idempotent disposer. Call `invalidateOverlays()` to redraw.
- **`setInteraction({ label, cursor, begin, hover, keydown })`** activates one host tool. The built-in tool choice is kept and returns when the user selects any built-in tool. While the host tool is active:
  - **Navigation keeps priority:** middle-button pan, Space-pan, wheel and pinch zoom.
  - **Other primary input goes to `begin`.** If `begin` returns nothing, the input stays inert and never reaches Pencil.
  - **A claimed gesture receives coalesced `update(samples)` and exactly one terminal call**: `commit(sample)`, or `cancel(reason)`. The reasons are `pointercancel`, `capture-lost`, `escape`, `pinch`, `second-pointer`, `tool-change`, `target-change`, `playback`, `blur`, `document` and `teardown`.
  - **Hover** is separate from dragging.
  - **`keydown`** may claim keys while the canvas has focus.
- **Host errors.** An overlay, display or interaction that throws is reported and does not break the editor.

### 4.9 History and save

- **One bounded history per session.** Raster edits, structure edits and host draft edits share it.
- **Revisions.** History has a revision identity, separate from its monotonic `sequence`. Revisions are unique per realm and never reused:
  - Undo back to a saved point returns its token again;
  - a branch at the same depth, trimming, clearing and an oversized command each get new identities.
- **Undo and Redo apply the command before moving the cursor.** If applying throws, the cursor and content stay put and the error is rethrown.
- **`capture()`** is synchronous and detached. It holds the committed pixels of every allocated or declared cel, the draft records and the token, all from one state.
- **`acknowledgeSaved(token)`** returns one of:
  - `saved`, with `dirty` true when newer edits exist;
  - `superseded`, for an older capture after a newer one was acknowledged;
  - `stale-session`;
  - `invalid`.
  After a failed save, simply capture and acknowledge again. Undo after a save makes the document dirty again.
- **Existing flow.** `markSaved()`, `onSave` and the `save` event are unchanged. Persistence is the host's job; history is session-local and is not restored across reloads.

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

## 6. For the PixelDoll integration session

- **Adapter.** Build PixelDoll's adapter on `load` with host keys (one layer per piece and facing slot, one frame per pose frame), `writable` for protected context, `moveGroup` for the pieces of one item, and `setDisplay` for its canonical compositor. Paint only in source. The probe's front/back pair is the pattern for padded item pieces.
- **Native cels.** Pass each cel's native size and integer placement as `x, y, width, height`. Read and write back with `readCel` and `execute({ type: "write" })`, or take a `capture()`. Bytes round-trip exactly. Pixels outside the native rectangle can never appear.
- **Joints.** Store joints and other guide metadata as draft records (JSON) and change them with `execute({ type: "draft", label })`. They then share Undo with pixels and are captured with the same token. The example's `Guides` tool shows drag, named selection of overlapping guides, numeric entry and keyboard nudges.
- **Saving.** Use `capture()`, then the host save, then `acknowledgeSaved(token)`, and check `status`. Never acknowledge a token from before a `document` event.
- **Scope.** Recoloured preview, occlusion and tuck rules belong in the host compositor passed to `setDisplay`. That view is read-only, and the Eyedropper samples source.
- **Not provided:**
  - linked or repeated cels sharing one source (`mirror` and `repeat` relations are the adapter's job);
  - a writable "as worn" view;
  - a setter for mirror or shape tool settings;
  - durable history.
- **Not verified:** real Safari, Apple Pencil and other pens, and screen readers (see [known issues](../project/known-issues.md)). Touch arbitration is covered only by emulation.

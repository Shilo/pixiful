# Embeddable pixel editor implementation handoff

## Mission and authority

Implement the reusable editing interfaces in this repository. The delivery is an embeddable npm library with a useful default standalone pixel editor, a supported host-controlled canvas, and a way for a host to supply interactive guides and tools. PixelDoll is the first demanding consumer. Use a small generic fixture in this repository to demonstrate the contract; all actual PixelDoll integration belongs to a later task.

The starting point is `main` at `2293673`. Run `git status --short` and read the current branch before making changes. Use the current source and verify any subsequent changes against this handoff. The study branch `prototype/unified-sprite-editor` at `c746322` is interaction evidence: it renders sample frames, demonstrates a joint overlay and shared history, and uses a bespoke sample shell. Use it to understand the workflow. Its fixture, custom move implementation, storage, and reference coordinates are not the implementation base.

This handoff grants implementation scope in `C:/Programming_Files/Shilocity/pixeldoll-image-editor`. PixelDoll paths and its GitHub card are read-only design evidence for the implementing agent. Leave package publication, GitHub Pages deployment, production PixelDoll code, its board, and paid PixelLab work to their respective follow-up tasks.

### Deliverables

1. Supported, typed host controller for the existing lazy-mounted browser editor.
2. Generic cel I/O and a reusable whole-cel translation command, with a fixed-structure host session and a preview cursor independent of the edit target.
3. A viewport API for passive overlays and a scoped active interaction, with one gesture router and one Undo history for raster and host draft operations.
4. A generic packed-package host example and acceptance coverage. Preserve the default editor experience and the current embed options.
5. Updated API reference and embedding guide. Document real input, lifecycle, coordinate, history, ownership, and package contracts, including failure cases.

## Intended product behavior

The end user in PixelDoll opens one Sprite Editor. The selected frame answers **when**. The selected layer answers **what**. Move, Pencil, and Eraser act on the active editable target. Play reviews the draft without moving the edit cursor. The host can put Joints beside those tools and open a clearly named standing reference in the same canvas. Joint positions are guides for future work; the reference pixels keep their appearance. Switching back resumes the prior frame, layer, and view. One Undo reverts the most recent completed edit, in order across the two tools.

The default standalone library serves artists making icons, sprite sheets, and short animations, and should continue to hide its complexity from users who simply want to draw. A normal embed should still need only `createPixelEditor(...)` or `editImage(...)`. Give complex hosts access to the same primitives via a separate opt-in controller surface. The library should require no application framework, provider account, or service.

| Library contract | Future PixelDoll adapter |
| --- | --- |
| Pencil, eraser, fill, picker, selection, floating paste; generic layer ordering and cell translation | Body and item targets, fixed pivots and padding, moving all front/back pieces of a single item |
| Image, layers, frame selection, timing, playback; fixed-structure capability options | Moves, facings, mirrored and repeated cells, stable project keys, coverage and scope |
| Unflattened RGBA reads and validated writes; generic palettes and composited display | Native source bounds, material/ramp identity, recolored preview policy, tuck/occlusion and wardrobe fitting |
| View transform, overlay drawing, pointer lifecycle, accessible host command entry, reversible draft operations | Standing-reference mapping, joint hit targets and accessible inspector, PixelLab metadata and generation policy |
| Snapshot/token, committed edit feed, local history and save acknowledgement | Durable drafts, conflict detection, atomic character saves, candidate review, export and billing |

Generic Move should be built in. Layer order changes stacking; cel translation moves pixels within one layer and one frame. Label and model them as distinct operations. A PixelDoll adapter can compute a group of cels from item membership and submit one checked translation. An external icon editor can call that same command on one layer.

## Architecture decision

### Expose three complementary surfaces

- **Existing embed** for drop-in apps. Keep `<pixel-editor>`, `createPixelEditor`, `editImage`, the current save events, and full/minimal/none chrome behavior for unmodified callers.
- **Host controller** for custom shells. Use a narrow, supported façade backed by the existing `Editor`, `Viewport`, and core. Return readonly or detached data. Expose selection, frame/layer inventory and capabilities, viewport commands, checked edits, history, snapshots and subscriptions. All user-facing routes and controller operations must share the same policy and mutation paths.
- **Viewport hooks** for advanced interaction. Use typed instance-scoped registrations for overlay drawing and an active host tool. The embedding app can provide and activate the tool with its own accessible button and inspector. Keep built-in tool IDs and existing alias behavior compatible. Reuse the existing DOM-free `/core` entry for code that needs only raster/document primitives.

Call this the **host controller and viewport extension API** in docs. It is a code-level integration surface, so users see the tool in the host’s workflow. Begin with one active custom interaction and one or more passive overlays with deterministic ordering. Constructor-time configuration is sufficient for the minimum when it gives each instance its own tool and supports disposal. A runtime registration function is reasonable when needed to mount or unmount it with the host UI. Avoid locking the package into a wide catalog of UI widgets, subclass contracts, a plugin loader, dependency ordering, third-party manifests, or mutable shadow DOM internals.

Evaluate the fallback early. If a representative host cannot preserve exact source bytes and layer offsets through the existing canvas architecture, keep the headless core and extract a separately supported canvas/view adapter only as far as demonstrated by the spike. Do not force the default project file or coordinate system to pretend to be PixelDoll’s data model.

### Source seams to inspect

| Area | Current code and useful seam |
| --- | --- |
| Public surface and readiness | [src/index.ts](../../src/index.ts), [src/element.ts](../../src/element.ts), [src/types.ts](../../src/types.ts), [public API](public-api.md). The element is the lazy loader and owns mount/reconnect. Its current state lacks active IDs and its generic Save result includes flattened PNG and editable JSON. |
| Working document | [src/core/document.ts](../../src/core/document.ts), [src/core/project.ts](../../src/core/project.ts). A fixed-size layer/frame matrix with sparse cels and validated project load. Project load remaps IDs to defend against malformed or duplicate identities. |
| Editing and history | [src/editor/editor.ts](../../src/editor/editor.ts), [src/core/history.ts](../../src/core/history.ts). Target selection, raster tools, floating selection, pointer samples and tiled patches already exist. History currently derives its reported revision from undo entries, and `batch()` can expose intermediate events. |
| Canvas and input | [src/ui/viewport.ts](../../src/ui/viewport.ts), [src/ui/workspace.ts](../../src/ui/workspace.ts). Use the existing client/document transform and pointer-capture router. Workspace registers keyboard and paste even when chrome is hidden. Inspect playback and context changes before exposing host controls. |
| Packaging and quality | [package.json](../../package.json), [vite.lib.config.ts](../../vite.lib.config.ts), [scripts/integration.mjs](../../scripts/integration.mjs), [testing strategy](../testing/testing-strategy.md). Test more than workspace imports; consumers should install the actual tarball and use the documented entries. |


## 1. Prove the source/display seam before freezing the API

Build an offline, reproducible probe inside this repository. Use two animation frames, a protected reference, a body-like context layer and a movable foreground/background pair with different local bounds and offsets. Include translucent pixels, an opaque pixel near a native edge, and two distinct cel addresses initially holding identical RGBA. The fixture may refer to a generic “guide” or “marker” and use a simple generic compositor. Keep all sample pixels synthetic.

1. Ingest source cels and resolve host keys to session IDs. Read each unflattened cel back exactly, including alpha and its offset. Display a fixture-composited frame in which one known source shade is recolored and another pixel is occluded. Switch to Source artwork, pick the source shade, and paint it. The saved source contains the exact source shade while the refreshed display contains the variant. Undo/Redo recompose the working preview.
2. Exercise Move with two parts at different offsets. Translate both by one document pixel. Round-trip the native RGBA with offset and dimensions intact. Then try a move that fits the shared projection but clips one native part. The entire action rejects, identifying that address, with byte equality and no commit. Drag beyond the edge and back before release to demonstrate that the preview does not lose pixels.
3. Move one cel, paint another and move a marker on the protected reference. Undo and redo all three in chronological order. Switch to playback and back, and to the reference and back. Verify that the edit cursor, frame, layer, zoom and source mapping are restored and that the reference raster remains byte-identical.
4. If a common integer projection cannot preserve these source bytes and offsets or cannot render distinct source/composed views through the same transform, stop before freezing the contract. Record which scenario failed and why. Extract a small supported canvas adapter around the existing renderer and input lifecycle if needed. Continue to reuse the controller and core. An opt-in host-driven surface is preferable to a second full editor implementation.

Define native/document projection in pixel-edge coordinates. For a native point `(x,y)` and integer placement `(ox,oy)`, document space is `(x+ox,y+oy)`. A CSS client position is transformed separately by the viewport. Full matrix storage is acceptable for the small fixture. Production integration may load a bounded working set. Address the size and copy budget explicitly before promising an unrestricted character-wide projection.

## 2. Public controller contract

Use the following sketch to size the API. Method names may change to fit the repository after the probe. The guarantees and separations below are acceptance requirements.

```ts
type CelAddress = Readonly<{ frameId: string; layerId: string }>;
type ClientPoint = Readonly<{ x: number; y: number }>;
type DocumentPoint = Readonly<{ x: number; y: number }>;

// Opaque, scoped to the loaded document/session. Never derive this from stack depth.
type SnapshotToken = /* branded, opaque value */ unknown;

interface HostEditorController {
  getState(): HostEditorState;
  subscribe(listener: (event: HostEditorEvent) => void): () => void;
  setTarget(address: CelAddress): void;
  setTool(tool: BuiltInToolOrAlias): void;
  readCel(address: CelAddress): SourceCelCopy | undefined;
  execute(command: HostEditorCommand, expected?: SnapshotToken): CommandResult;
  capture(): CommittedSnapshot;
  acknowledgeSaved(token: SnapshotToken): SaveAcknowledgement;
  documentToClient(p: DocumentPoint): ClientPoint;
  clientToDocument(p: ClientPoint): DocumentPoint;
}
```

**Lifetime and identity.** Acquire after `ready`; helpers may await it. A controller belongs to one mounted instance. A session/document replacement invalidates its old IDs and tokens, cancels active gestures, and resets or deliberately restores history. Initial load accepts explicit host keys and returns their resolved layer/frame mappings, separate from display indexes. Duplicate, missing, reserved and unknown identities receive explicit handling. Keep existing project-deserialization remapping and its safety tests. Runtime IDs survive reorder within a loaded session; host keys survive reopening through the mapping. Avoid inventing a new file format solely for durable host identity. Undo closures and host draft data live at least as long as their history. Disconnect/reconnect must either preserve both together or invalidate host entries before replacement. Subscriptions and disposers are scoped and idempotent.

**State and events.** Expose read-only/detached active tool, edit target, visible playback/reference cursor, layers/frames, capabilities, dirty flag, undo/redo availability and current document identity. Use explicit events for target/viewport changes, transient preview invalidation, a committed operation and a document replacement. A successful commit, Undo and Redo each report one state transition with origin, label, addressed changes and revision. No-op, cancellation, policy refusal, playback, save acknowledgement and redraw are separate signals. The existing coarse `onChange` remains compatible and is insufficient as a committed patch feed. Give listeners a consistent post-operation state, and define behavior on listener failure or reentrancy. Never encode an entire document on a pointer move.

**Source I/O.** Accept and return detached straight-alpha RGBA in a documented channel order, with exact integer dimensions and known origin/bounds. Reject invalid shapes, out-of-budget inputs and duplicate writes before mutating. Return a clear distinction among intentionally transparent content, an unallocated/missing cel, and display-only protected context. Offer bounded single- or multi-cel updates with expected identity/revision and rollback semantics. Do not expose live typed arrays, `Editor`, `Viewport`, shadow DOM selectors, `history.push`, or underscore-prefixed core methods as the contract. A programmatic caller should be able to save exact source pixels without PNG compositing or a whole-project serialize/reload cycle.

**Display and color.** Offer a host-controlled frame/reference presentation or composed display source on the same transform, with an explicit invalidation mechanism. Define whether a presentation permits input and where it samples. A safe first release can make As worn read-only when the host supplies a composite and require Source artwork for painting. If writable As worn is offered, hit testing and picking must still resolve the selected editable source cel rather than sample the display. Preview-only layers, recoloring, overlays and playback frames never write or appear in a raw source snapshot. Document which generic exports include ordinary document layers and timing; exported art must exclude UI overlays and host-only presentation. Preserve existing standalone picker/export behavior unless the new embed explicitly configures source mode.

**Policy.** Provide a fixed-structure preset and enough generic capability controls to restrict writable cels and tools, with typed refusal reasons the host can present. Validate at the command boundary, even if chrome is hidden. Cover pointer tools, keyboard bindings, paste/drop, menus, built-in controls, save shortcuts, element methods and parallel controller calls. Explicit host lifecycle methods may replace the document in a controlled manner. An optional synchronous preflight should see the full addressed proposal and permit or reject it before history or durable draft changes. Keep opaque app-specific logic in the host. Avoid after-the-fact correction by a listener, which would leave history and save events inconsistent.

**Playback and context.** Keep the displayed frame separate from the authoritative edit cursor. Pause reviews the working draft and restores the edit target. A canvas tap during playback pauses without drawing. Reference navigation takes a source or display image with edit capabilities independently defined. Returning restores the parked frame/layer, viewport and draft. Use explicit resolution of pending work for the new host workflow. In particular, tool/target/reference transitions must cancel an incomplete gesture or require an explicit commit. Preserve ordinary built-in floating-selection behavior for existing standalone callers.

## 3. Generic Move and draft mutation

Keep Move available in the standalone editor. Build a checked translation primitive as part of the library, and use it from the suitable editor path instead of copying the study branch algorithm. A translation request names one or more cel addresses, an integer delta in source/document pixels under the declared projection, a destination/write boundary for each address, and the expected current revision. Validate every target before applying any change. The operation must hold the layer and document dimensions fixed. Frame duration, stacking, metadata and other cels are outside a raster-only move.

- Represent the drag preview as a temporary offset, and retain the complete source during the gesture. A valid release makes one edit. Pointer cancel, clipping refusal, modal/context interruption or a stale target leave the prior bytes intact.
- Embedded translations reject visible-pixel loss by default. If a standalone caller can allow clipping explicitly, document the separate path and its undo. Vacated pixels become transparent when moving whole content. Define treatment of fully transparent RGBA on moved/cleared pixels and test that untouched bytes and preserved source pixels stay exact. Reject duplicate target addresses or normalize them before recording one operation.
- Keep selection movement and full-cel movement distinct. PixelDoll can compose a multipart target in its adapter, with policy enforced on every addressed source cell. A native-cell boundary may be smaller than the common view, even if the resulting projected image would still fit its viewport.
- Support keyboard and touch nudges using the same operation. Reject reentrant writes while commit, Undo or Redo is evaluating. Use one committed notification for a successful batch and none for a rejected or aborted transaction.
- Future host edits may update other draft records alongside pixels, such as attachment metadata for one operation. If the generic mixed-operation entry ships, prove atomicity over the session state using staged changes and reversible application. Defer mixed atomic commands if they are unnecessary for this delivery. The separate gestures still must interleave in one timeline of Undo.

## 4. Viewport hooks and a custom guide tool

Prefer a declarative, typed attachment to the existing viewport. A single active interaction handler may claim canvas input; passive overlays can render in an ordered pass without claiming it. A host can set its interaction when its own toolbar button is selected. Expose explicit overlay invalidation and an unsubscribe/dispose path. Validate options and document default ordering. Defer a named registry, discovery, tool packaging and a plugin manager until a real consumer needs to compose tools with the built-in chrome. Additional app-specific buttons and inspectors can be normal host UI.

```ts
interface ViewportInteraction {
  begin(sample: PointerSample, context: GestureContext): Gesture | undefined;
}
interface Gesture {
  update(samples: readonly PointerSample[]): void;
  commit(sample: PointerSample): void;
  cancel(reason: GestureCancelReason): void;
}
interface PassiveOverlay {
  render(context: OverlayRenderContext): void;
}
```

The example sketches input and overlay roles. It does not require public subclassing. The handler gets fractional document pixel-edge positions, CSS client positions or invertible transforms, pointer identity/type and modifiers, current editable and displayed contexts, and a restricted command surface. Keep pixel snapping a raster decision and hit target sizes a screen-space decision. Preserve fractional values for host markers. Size contrast and label policy belong to the host example. Apply the same transform to drawing and hit testing. Explicitly handle zoom, pan, scrolling, CSS layout, DPR changes, clipping, layer movement and invalidation. Use a saved/restored drawing context or isolated overlay surface; an overlay may not leak render state into image drawing. Keep overlay rendering out of exported pixels, thumbnails and palette sampling.

Give passive overlay rendering predictable z-order. Ignore rulers/navigation, wheel zoom, middle-button pan and pinch when they take precedence in the existing router. If a host tool declines a pointer, define whether the tool leaves it inert or delegates an allowed navigation event. While a host tool is active, an unclaimed tap must not unexpectedly start Pencil. Distinguish hover from drag and handle coalesced input. Route host interaction within the same capture router as the built-ins, with exactly one terminal callback. Cover pointer up, pointercancel, lost capture, Escape, second touch, tool/target/reference switch, playback, blur, teardown and a stale origin. Clear host preview state on cancellation. Focus-visible inspector buttons or numeric inputs and keyboard nudges invoke the same host draft operation without synthesizing a pointer event. The guide example should offer named selection for overlapping points and keep empty taps inert.

## 5. One Undo timeline and reliable Save

Put raster commands and prepared reversible host edits on the existing bounded session history through a private transaction boundary. A fixture should demonstrate one shared timeline, with unchanged pixels on a metadata-only gesture. The evidence for separate history is a workflow with clearly separate edit and save boundaries. This project needs users to interleave the tools, so two simultaneous Undo stacks are insufficient. A host-owned history protocol for every raster path remains a possible future design if a second host has that requirement.

**Command requirements.** Provide a narrowly scoped submission operation for a prepared, synchronous, deterministic and reversible change over live draft state. A label and a bounded retained-byte estimate are required. Prefer staging immutable before/after state and publishing it only after validation succeeds. If callback-based, keep side effects within the local session, establish how rollback works if a callback throws after a partial mutation, and guard against reentrancy. If partial host mutation cannot be recovered, narrow the allowed operation representation. No network, async persistence, global app state or durable storage effects belong in Undo/Redo closures. Apply an operation before advancing its history cursor, and restore cursor plus staged state on failure. The baseline history pops before invoking callbacks, and `PixelDocument.batch()` intercepts push while suboperations may already emit. Harden these seams before treating them as the public transactional path. Cancel or settle the prior gesture before opening a new command. No-op gestures retain no patch or history. History size/byte caps remain meaningful, including host snapshots. Reject a proposed host command that cannot fit the required budget before changing the draft, and define eviction and redo invalidation.

**Revision identity.** Separate a content/checkpoint identity from a monotonic event sequence and a document session identity. Undo may intentionally return to a saved content checkpoint. Branching after Undo, trimming older entries, a single oversized command, or clearing history may not reuse an identity for different content. The current history’s top-entry revision can become zero when the stack is empty, so passing it through as-is cannot satisfy the snapshot contract. Test undo to a saved point, undo and branch to a different state at the same stack depth, trimmed history, and document reload/replacement.

**Save.** Capture at an established committed checkpoint. Include detached source data/diffs and the token for precisely that state. A combined host snapshot must copy its guide draft against the same synchronous capture before encoding, awaiting, or publishing. Host rejection or storage failure keeps the session dirty and the working data available. Successful save acknowledges exactly the captured revision. A late response for an older request cannot supersede a newer acknowledged checkpoint, and another document cannot be acknowledged with an old token. Require ordered or explicitly sequenced acknowledgement semantics and test them. A save can finish while new edits are in progress; update the saved checkpoint without claiming the extra edit was saved. Undo after Save changes the draft and can make it dirty. Retain old `markSaved()` and `onSave` semantics for existing clients while documenting the safer host flow. Disk/IndexedDB persistence remains a host decision. History and callbacks are session-local. Restoring saved artwork and metadata across reload need not restore the previous process’s Undo stack.


## 6. Work order and verification gates

### A. Probe and document the API shape

- Read [architecture](architecture.md), [public API](public-api.md), the [embedding guide](../guides/embedding.md), and relevant source. Preserve ordinary standalone edits and the one-call embed.
- Use the gate in section 1 to compare a host-owned view, an existing-viewport integration, and the minimum adapter fallback. Document the selected approach, native and display coordinate definitions, and which data the host retains. Keep the initial probe private until its boundary is coherent.
- Identify device and package versions used in the existing tests. Record actual package sizes and compare the lazy root and heavy chunks to the baseline; set a performance check based on the current budget rather than copying stale approximate bundle sizes.

### B. Implement the fixed-structure host controller and checked Move

- Start with target and view snapshots, session identity and address mapping, bounded source reads/writes, committed notifications, command policy, and generic translation. Reuse the current raster engine and history patches. Build the smallest supported view controls needed by the probe, including fit/reset and coordinate conversion.
- Verify source/display parity, exact shape and alpha, and preservation of current frame, layer and selection after host control. Preserve ordinary raster tools and no-host usage. Gate everything through the same rules in full, minimal and canvas-only layouts.
- Implement protected source/view behavior and document how to supply a separate composed frame representation. Treat playback as presentation, with the edit cursor separate. Provide an explicit host control point for editability and timeline/viewport changes.
- Verify failure behavior before adding the custom guide tool. A stale address, invalid layer or context, clipping, memory-limit breach, unsupported operation or cancelled gesture leaves content and history intact.

### C. Add the guide hook and one Undo history

- Expose shared transforms and a scoped overlay before adding custom input. Use a small generic coordinate marker or annotation in the fixture. Integrate pointer claim, navigation priority, and gesture lifecycle in the existing viewport.
- Exercise a marker edit with an accessible labeled button and with drag. Use one reversible host operation per completed edit. Interleave a stroke, cel move, guide edit and return from reference in the same session. Demonstrate rejected and cancelled actions, layer/frame replacement, active-state reentrancy and shortcut ownership.
- Prove source and guide snapshot consistency, refusal, retry, acknowledgements out of order, and restoration of draft data in the sample host. If the sample offers a save button, it states where the result lives. Use a detached view of actual saved state and use the same controller from browser and framework hosts.

### D. Package the examples and docs

- Add or extend a generic TypeScript host example wired to the published entry names. Give it the real packed web component, a short host toolbar, a frame and layer selector, a guide toggle, playback, Undo/Redo and Save. Use no proprietary rig names or SDKs. Add a packed Svelte 5/Vite example or small compatibility fixture if necessary to prove the types, lifecycle and asset paths PixelDoll will use; keep the general integration matrix.
- Use the existing [clean-install integration harness](../../scripts/integration.mjs). Test the actual tarball in a fresh consumer that cannot resolve source aliases or private paths. Update the harness if needed to test the same generic host logic in the no-build static subpath consumer. Preserve the normal vanilla JS, TypeScript, React and static examples as regression coverage. Separately smoke test Node import of the root package without side effects and `/core` with DOM globals absent. Check ESM and declaration entry resolution in production consumer builds and documented targets.
- Keep the existing lazy root and complete `dist/` tree, including dynamic chunks, declarations, workers and CSS/assets emitted by the build. Document bundler/npm usage and a separate no-build static deployment that serves the entire package tree with relative paths and correct MIME types. Keep the standalone GitHub Pages app as `dist-app/`, built and tested under a subpath. The manifest currently has `private: true`; deliver an installable locally packed artifact or documented pack command and a compatibility matrix. Registry scope/name, changing private status, public publish and deployment are separate actions.
- Update [public API](public-api.md) and [embedding guide](../guides/embedding.md) with working framework-free examples, expected errors, inputs and outputs, readiness, disposal and ownership. Explain that CSS chrome options control presentation. Host policy controls allowed actions. Explain when a host would use the built-in element, customize its chrome, or use the DOM-free core.
- Report checks with actual commands and results. From this repository root, expected final checks are `npm run typecheck`, `npm test`, `npm run build`, `npm run test:e2e` and `npm run test:integration`. Run the applicable device tests for changes to touch arbitration, and compare package performance against the existing measures with the appropriate benchmark. Use the existing Playwright setups. Record unavailable browsers or failures explicitly; a synthetic document test cannot establish real pointer behavior.

## 7. Acceptance matrix

| Layer | Required observable result |
| --- | --- |
| Public type contract | Build and run a consumer against the packed package using only documented exports. Type-check normal embed, controller, viewport hooks and unsubscribe. Existing APIs work for an unchanged consumer. |
| Target identity | Edit the addressed cel when names, index or contents coincide. Verify host-key mappings after import/reopen and after reorder. An old session’s address/token cannot write or acknowledge the current session. A repeat occurrence can point to the same source without deduplicating distinct equal images. |
| Source/display | Round-trip native-sized translucent RGBA at two offsets with byte equality. Show a host composition variant and occlusion. Sample from Source artwork and assert original shade and changed placement. Recompose on edit/Undo/Redo without touching source bytes during view changes. |
| Checked Move | One- and multi-cel Move by integer delta. Test negative offsets, native bounds inside a larger valid viewport, overlap, transparency, duplicate addresses, and no-op. No changes or commit event if any member is invalid. Recover all pixels when dragging back inside. |
| Structure and policy | Exercise pointer, keyboard, paste, drop, menus, programmatic element methods, and controller methods with a fixed structure, protected target and selected display frame. Verify refusal and zero history change for disallowed paths. |
| Playback and standing view | Start from Frame 4 and show other frames with a separate playback cursor. Tap to pause without painting. Enter reference editing, nudge a named guide, and return to the same target and zoom. Visible frame and edit target remain explicit. |
| Canvas input and lifecycle | Verify alignment at zoom/pan, DPR, scrolling and after resize. Test pointer capture loss, Escape, pinch/touch takeover, pen interaction where feasible, blur, active-tool switch, target switch and removal or reconnect. End each gesture exactly once and leave no leaked listener, overlay or action. |
| Cross-tool history | Nudge paired cels, paint and move one guide. Undo and Redo each in order and compare bytes and metadata. Verify no-op, branch-after-undo, bounded history eviction, apply/undo failure rollback, stale gesture rejection and no cross-document leakage. |
| Save and snapshot | Capture raster and guide state before a simulated async host save. Edit again before acknowledgement. Check failure, retry, older acknowledgement arriving after newer, Undo after save, history trim, and document replacement. Published data matches its token; newer work stays dirty. |
| Packaging | Check default standalone and custom element, fresh npm tarball installs, lazy loading, Node import, TypeScript declarations, browser engines and static subpath. Confirm that the static example can load lazy chunks with no source repository present. |
| Simplicity and accessibility | A host user can nudge, draw, play and correct a marker without mode detours. Make frame/layer scope and marker purpose visible. Keyboard and touch have reachable equivalents, unclaimed taps are inert in guide mode, labels are accessible, and the canvas remains usable in a narrow container. |

## 8. PixelDoll follow-up boundary

The later PixelDoll agent will decide the character working set, adapt native cells and padded items using the canonical compositor and pivot contract, and map source/recolored artwork and guide records. PixelDoll will own draft recovery/atomic publication against accepted project versions, mirror/source relations, grouping actual item pieces and wardrobe alternatives, fitting review after body edits, source-palette roles, standing calibration and preserved observations, candidate Keep/finish, and engine export. The library provides exact addressed operations and state transitions that this adapter can use. Synthetic tests establish those seams; the real PixelDoll writers, compositing, GC and job recovery still need end-to-end proof. Paid model, cost, request, preview and retry policies belong with the later product task.

The Image Editor board card was **Ready · Needs decision** at review. The library work is an implementation dependency, and this handoff does not change the PixelDoll card’s status or approve E6. The branch standing editor is useful evidence for the user flow and future-generation semantics. It currently expects a complete standing calibration. Do not infer library requirements for provider-specific fields, observed motion, desired poses, or automatic skeleton generation from the generic guide example. [Image Editor card](https://github.com/users/Shilo/projects/7/views/1?pane=issue&itemId=282482235) · [Standing editor session](t3-thread://v2/4bd92ed5-5417-4d87-8dfb-d5737c6cb02d/db020abd-94bc-41e7-9920-e7b6dd5d2a23)

Relevant PixelDoll files, all read-only for this implementation:

- `C:/Programming_Files/Shilocity/PixelLab/PixelDoll/docs/design/image-editor/README.md` for the tool, frame and target model.
- `C:/Programming_Files/Shilocity/PixelLab/PixelDoll/docs/design/image-editor/data-and-safety.md` and `delivery-plan.md` for scope, native geometry, draft, and acceptance.
- `C:/Programming_Files/Shilocity/PixelLab/PixelDoll/docs/architecture/javascript-runtime.md` for the canonical runtime and export invariants.

## 9. Decision record and research

The first council round reviewed the editor’s internals, the PixelDoll production use case, and official public editor APIs independently. The second round used the shared proposal and peer findings to challenge API size, fidelity, and compatibility. One initial recommendation would defer combined Undo. The second round agreed it belongs in the fixture because the product explicitly interleaves artwork and guide adjustments. The selected architecture scopes Undo to the editing session. A formal plugin platform and a host-owned replacement history remain possible follow-ups with demonstrated demand.

- Initial reviews: [Audit the embeddable editor](t3-thread://v2/4bd92ed5-5417-4d87-8dfb-d5737c6cb02d/thread:delegated-task:command%3Amcp%3A4690e6a2-d2f3-4922-82ca-4873dca6df01%3Adelegate-task%3Acd4e378d-e656-4a8a-b1a6-42b005bd525f), [Trace PixelDoll integration requirements](t3-thread://v2/4bd92ed5-5417-4d87-8dfb-d5737c6cb02d/thread:delegated-task:command%3Amcp%3A4690e6a2-d2f3-4922-82ca-4873dca6df01%3Adelegate-task%3A241f288a-324a-46ab-a7ab-78684cb264bb), and [Research editor extension API patterns](t3-thread://v2/4bd92ed5-5417-4d87-8dfb-d5737c6cb02d/thread:delegated-task:command%3Amcp%3A4690e6a2-d2f3-4922-82ca-4873dca6df01%3Adelegate-task%3Adbbba4f5-1095-4b00-bfae-55bcea068268).
- Cross-reviews: [Council challenge: keep the API tractable](t3-thread://v2/4bd92ed5-5417-4d87-8dfb-d5737c6cb02d/thread:delegated-task:command%3Amcp%3A4690e6a2-d2f3-4922-82ca-4873dca6df01%3Adelegate-task%3A79f5789a-166d-4f5e-8f8c-01adc2712601), [Council challenge: prove host fidelity](t3-thread://v2/4bd92ed5-5417-4d87-8dfb-d5737c6cb02d/thread:delegated-task:command%3Amcp%3A4690e6a2-d2f3-4922-82ca-4873dca6df01%3Adelegate-task%3Ad8e2a3d9-d8ed-4c30-998f-7b5e3484e114), and [Council challenge: public contract and packaging](t3-thread://v2/4bd92ed5-5417-4d87-8dfb-d5737c6cb02d/thread:delegated-task:command%3Amcp%3A4690e6a2-d2f3-4922-82ca-4873dca6df01%3Adelegate-task%3A115535e2-e738-438b-8824-00f95c148bd0).

tldraw shows how an imperative editor, scoped tool routing, overlays and history can share one canvas. Its full tool hierarchy is larger than this problem requires. CodeMirror illustrates reversible extension state alongside ordinary edits. ProseMirror shows why host dispatch and view cleanup are separate contracts. Fabric illustrates controls that handle input where it occurs. These are API design references; do not add them as dependencies. [tldraw editor](https://tldraw.dev/sdk-features/editor) · [tldraw tools](https://tldraw.dev/sdk-features/tools) · [tldraw overlays](https://tldraw.dev/sdk-features/overlay-utils) · [CodeMirror undoable effects](https://codemirror.net/examples/inverted-effect/) · [ProseMirror dispatch](https://prosemirror.net/docs/ref/#view.DirectEditorProps.dispatchTransaction) · [Fabric controls](https://www.fabricjs.com/api/classes/control/)

### Prompt to give the implementing agent

> Implement this handoff in `C:/Programming_Files/Shilocity/pixeldoll-image-editor` only. Begin with section 1’s source/display, padded Move and shared-history probe, then use sections 2–5 to define the smallest supported contract that passes it. Keep the library general-purpose and compatible with its existing standalone and drop-in embed users. Use a generic guide tool to prove host overlays and reversible metadata. Deliver the reusable APIs, generic packed-package demo, docs, and verification in sections 6–7. Treat the PixelDoll card, implementation, and study branch as evidence. Do not add PixelLab rigging or publish the npm package in this task. If the viewport fails the stated fidelity gate, record the failed case and adapt the shared renderer and router before freezing the API.


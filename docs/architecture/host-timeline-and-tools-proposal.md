# Proposal: scoped timeline and native host tools

Status: **implemented** on `feat/host-clips-and-tools` (2026-11-30), from `96f7d8f`. The contract is in [host-controller.md](host-controller.md) §4.7a and §4.8, and the differences from this draft are in §3b below. Drafted 2026-11-30 after PixelDoll's dogfood of `00200d2`. Review it against the [unified integration handoff](../../../PixelLab/PixelDoll-frame-editor/docs/handoff/unified-frame-editor-integration.md), §"Build the real integration", steps 2 and 3.

## 1. The problem

A PixelDoll working set puts many clips in one document: Walk, Cross punch, a protected Standing reference and other facings, each a run of frames. The native timeline treats the document's frames as one animation. As a result:
- **Stepping** (`,` and `.`) crosses from Walk into Cross punch and Standing.
- **Playback** runs through every frame in document order.
- **Onion skin** ghosts whatever frame is adjacent in document order. The dogfood saw protected Standing art ghost into Walk.
- **The filmstrip** shows every frame, with no notion of which clip is active or which frames are linked or repeated occurrences of one source.

A host tool such as Joints has no place in the native tool rail or the compact dock. The host builds its own button outside the editor, so it cannot match the editor's selection state, shortcuts or touch layout.

## 2. Smallest generic API

Both pieces are additions to the host controller. No standalone or drop-in behaviour changes, and no PixelDoll concept enters the package.

### 2.1 Clips: a host-supplied playback sequence

```ts
interface ClipOccurrence {
  /** The source frame shown (runtime id from the session mapping). Repeats are allowed: A → B → A. */
  frameId: string;
  /** Milliseconds for this occurrence (overrides the frame's own duration for playback only). */
  duration?: number;
  /** Optional short label for the filmstrip tile, e.g. "3" or "3 (mirrored)". */
  label?: string;
}

interface Clip {
  /** Stable host key, unique within the session. */
  key: string;
  /** Shown as the timeline's title, e.g. "Walk · east". */
  name: string;
  occurrences: readonly ClipOccurrence[];
}

controller.setClips(clips: readonly Clip[] | null): void;    // null restores whole-document behaviour
controller.setActiveClip(key: string | null, occurrence?: number): void; // null: no clip, e.g. on Standing
controller.getState().activeClip: string | null;
controller.getState().activeOccurrence: number | null;       // index into the active clip
event { type: "clip"; key: string | null; occurrence: number | null }
```

**Behaviour while a clip is active:**
- **Filmstrip:** shows that clip's occurrences in order, with their labels. A repeated source frame shows once per occurrence, marked as the same source. Selecting a tile sets the edit target's frame to that occurrence's `frameId` and keeps the layer.
- **Stepping** (`,` and `.`) moves between occurrences of the active clip only, and wraps within it.
- **Playback** plays the clip's occurrences with their durations; the display cursor is the occurrence index. Pause returns to the edit target, as now.
- **Onion skin neighbours** are the previous and next occurrences in the clip. If both are the same source frame (A → B → A, at B) it is drawn once. The current occurrence's own source frame is never ghosted. While clips are set and none is active, the onion skin draws nothing. With `setClips(null)`, today's whole-document behaviour applies.
- **The occurrence is state.** A repeated source frame has several tiles, so `getState().activeOccurrence` and the `clip` event carry the occurrence index. The filmstrip, the playing-frame mark and the thumbnail cache key tiles by occurrence, not by frame id (today they key by frame id).
- **Leaving the clip.** `setTarget()` to a frame that is not in the active clip sets the active clip to `null` (a `clip` event says so). While no clip is active, `,` and `.` do nothing. Returning is the host's call (`setActiveClip`), for example on the way back from Standing.
- **Frames outside every clip** (Standing, other facings) are reachable only by `setTarget()` or a host control, never by stepping or playback.

**Edits are unchanged:**
- Pencil and Eraser write the edit target's cel.
- Move with `moveGroup` translates the target and its group.
- A host that wants Move over a range of occurrences supplies that range through `moveGroup`, deduplicated by source cel. The editor already refuses a duplicate address.

**Validation:** `setClips` refuses unknown frame ids, empty clips and duplicate keys (`EditRefusedError`, nothing changes). Clips are view state, like onion skin: they are not in history, and they survive `restoreView`.

**Why not a host-drawn filmstrip?** The integration handoff asks to reuse the native timeline and replace it only if testing shows it misleads. Supplying the sequence keeps the editor's touch, keyboard and accessibility work, and keeps one display cursor.

### 2.2 A native tool-rail entry for the host tool

```ts
interface HostToolButton {
  /** Accessible name and tooltip title, e.g. "Joints". */
  label: string;
  /** Icon as SVG path data (`d` strings) on a 24 × 24 viewBox, drawn with currentColor. The editor builds the
   *  elements itself with createElementNS: no host markup ever reaches innerHTML, so nothing needs sanitising. */
  icon: readonly string[];
  /** Optional single-letter shortcut, e.g. "J"; refused if it clashes with a built-in key. */
  key?: string;
  /** Optional one-line tooltip description. */
  about?: string;
}

controller.setHostTools(tools: ReadonlyArray<{ button: HostToolButton; interaction: ViewportInteraction }>): void;
```

**Behaviour:**
- **The button joins the rail** after the built-in tools, and joins the compact dock and the tools popover as well. It is pressed while that interaction is active.
- **Selecting it** is the same as `setInteraction(interaction)`. Selecting a built-in tool deactivates it, as now.
- **Its shortcut** follows the same canvas-focus rule as the other tool keys.
- **The rail's collapsed state** (`tools-collapsed`): while a host tool is active, its button carries `data-current`, not the editor's own tool, so the collapsed dock shows the host tool.
- **Policy:** the host button is never filtered by `tools`, because the host owns it.

**What stays host-owned:** the inspector (named selection, numeric entry and nudges), labels for individual guides, and the overlay. The editor only provides the entry point and its active state.

### 2.3 Already in place, for reference

- Save from the toolbar, menu and Ctrl/⌘+S routes through `save-requested`, with `setSaveControl` and `setSaveState`.
- Policy hides refused file and structure actions.
- `setOnionSkin` is on the controller.
- Undo cancels a live gesture first (reason `"undo"`).

## 3. Open questions

These need a decision before implementation; challenge them.
1. Should a clip-scoped Move range be a first-class option (`clip.moveRange`) rather than going through `moveGroup`? `moveGroup` already works and keeps one mechanism; a range option is clearer for users. Recommendation: keep `moveGroup` until the PixelDoll integration shows it is awkward.
2. Should occurrence-specific durations be editable from the native timeline? Recommendation: no. In a host session, durations belong to the host's clip definition; `capabilities.timing` stays off.
3. Mirrored occurrences: should the filmstrip draw a mirrored tile (a flipped display) when the source is shared? Recommendation: a label only, at first. A mirrored display needs the host compositor, through `setDisplay`.
4. Several host tools: **decided, an array from the start** (`setHostTools`). The cost is the same, and both sessions agreed.

## 3a. Review record

The iteration 6 session challenged the first draft. Adopted:
- the occurrence index in state and events, with tiles keyed by occurrence;
- the behaviour when the target leaves the clip;
- drawing a repeated neighbour once;
- keeping `setClips(null)` as the whole-document behaviour;
- an icon as path data rather than sanitised SVG;
- several host tools;
- `data-current` on the active host tool.

## 3b. As implemented: differences from this draft

- **State and events.** `getState()` also reports `displayOccurrence`, the position playing, and the `playback` event carries `occurrence`. Otherwise as drafted (`activeClip`, `activeOccurrence`, the `clip` event).
- **No clip active.** The filmstrip is empty and titled "No clip"; Play, Previous and Next are disabled.
- **The onion skin does not wrap** at a clip's ends, as in whole-document mode.
- **Validation.** Durations are 1–65535 ms, labels at most 40 characters and names at most 200; at most 256 clips. Host tools: at most eight, a label of 1 to 40 characters, 1 to 16 path strings of path-data characters only. A shortcut is one letter not used by the editor (today J, K, P, Q, R or T): a taken or duplicate one is `EditRefusedError`, other malformed input `TypeError`.
- **Removing a host tool's button** does not end its interaction; call `setInteraction(null)`.
- **The compact timeline** is now never wider than the host, so a long clip scrolls inside it. Before, more than three frames overflowed a 320 px phone; that was not limited to clips.
- **Open questions 1–3** were left as recommended: Move ranges go through `moveGroup`; clip durations are not editable in the timeline; mirrored positions are a label only.

## 4. Size

The estimate is about 1.5 to 2.5 KiB gzip in the editor chunk (the filmstrip and stepping changes) and about 1 KiB in the lazy controller chunk. The editor chunk has about 2.2 KiB left of its 60 KiB soft target. The owner accepts going over a soft target for worthwhile features; record the measured sizes when this lands.

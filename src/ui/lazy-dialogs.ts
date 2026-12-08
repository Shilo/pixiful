/**
 * The dialogs that drawing does not need (New, Rename, Canvas size, Shortcuts, Export, Recover
 * work and the close prompt) and the color popover ship in a chunk of their own, so the first stroke does not wait for them. The chunk is
 * fetched once the first editor is idle after its first frame, so opening one later is as
 * synchronous as before. An open asked for before then waits for the fetch; while it loads, the
 * latest request wins, and a failed fetch is reported as a notice and retried on the next open.
 */
import type { RecoveryProvider } from "../types.js";
import { browserIdle } from "./render/frame-source.js";
import type { Workspace } from "./workspace.js";

type Chunk = typeof import("./rare-dialogs.js");

let chunk: Chunk | undefined;
let loading: Promise<Chunk> | undefined;
/** The open asked for last while the chunk loads, with the editor that asked (editors share the chunk). */
let queued: { ws: Workspace; run: (m: Chunk) => void } | undefined;
let prefetching = false;

/** Loads the rare dialogs chunk (once; again after a failure). */
export function loadRareDialogs(): Promise<Chunk> {
  return (loading ??= import("./rare-dialogs.js").then(
    (m) => (chunk = m),
    (err: unknown) => {
      loading = undefined;
      throw err;
    },
  ));
}

/** Fetches the chunk in idle time after the next frame; once per page. */
export function prefetchRareDialogs(): void {
  if (prefetching || chunk || typeof requestAnimationFrame !== "function") return;
  prefetching = true;
  requestAnimationFrame(() => browserIdle()(() => void loadRareDialogs().catch(() => (prefetching = false))));
}

function open(ws: Workspace, run: (m: Chunk) => void): void {
  if (chunk) return run(chunk);
  const waiting = !!queued;
  queued = { ws, run };
  if (waiting) return;
  loadRareDialogs().then(
    (m) => {
      const next = queued;
      queued = undefined;
      if (next && !next.ws.destroyed) next.ws.attempt(() => next.run(m));
    },
    () => {
      const next = queued;
      queued = undefined;
      if (next && !next.ws.destroyed) next.ws.notify("Could not load this dialog. Check the connection and try again.", "error");
    },
  );
}

export const openNewDialog = (ws: Workspace): void => open(ws, (m) => m.openNewDialog(ws));
export const openRenameDialog = (ws: Workspace): void => open(ws, (m) => m.openRenameDialog(ws));
export const openResizeDialog = (ws: Workspace): void => open(ws, (m) => m.openResizeDialog(ws));
export const openShortcuts = (ws: Workspace): void => open(ws, (m) => m.openShortcuts(ws));
export const openExportDialog = (ws: Workspace): void => open(ws, (m) => m.openExportDialog(ws));
export const openRecovery = (ws: Workspace, provider: RecoveryProvider): void => open(ws, (m) => m.openRecovery(ws, provider));
export const openColors = (ws: Workspace, initial: "primary" | "secondary"): void => open(ws, (m) => m.openColors(ws, initial));

/** Close.requestClose from the chunk: resolves false (with a notice) when the chunk cannot load. */
export function requestClose(ws: Workspace): Promise<boolean> {
  if (chunk) return chunk.requestClose(ws);
  return loadRareDialogs().then(
    (m) => (ws.destroyed ? false : m.requestClose(ws)),
    () => {
      if (!ws.destroyed) ws.notify("Could not load this dialog. Check the connection and try again.", "error");
      return false;
    },
  );
}

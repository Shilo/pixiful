/// <reference lib="webworker" />
/**
 * The app's autosave, off the main thread (recovery-writer.ts). Reads the project Blob as text and
 * runs the same conflict check and IndexedDB write as the page (storeAutosave), so reading the
 * stored record (about 37 MB at 4K) and cloning the new one never hold up input or painting.
 *
 * It keeps the text of the last record it wrote: when the next write expects that record, the
 * comparison uses it instead of reading the Blob again.
 */
import { loadPrevious, RecoveryConflict, recordInfo, storeAutosave, type Autosave, type RecordInfo } from "./autosave.js";

export interface StoreRequest {
  id: number;
  record: Omit<Autosave, "project"> & { project: Blob };
  /** The record the tab last stored or loaded (its project as text, or as the Blob written here). */
  expected: (Omit<Autosave, "project"> & { project: string | Blob }) | null;
  /** The id of the request that wrote `expected`, when it was written here. */
  expectedId: number | null;
}

export type RecoveryRequest = StoreRequest | { id: number; readPrevious: true };

export type RecoveryReply =
  /** "Previous" as read by the worker or moved by a write, without the project. */
  | { id: number; ok: true; previous?: RecordInfo | null; chars?: number }
  | { id: number; ok: false; conflict: boolean; message: string };

let last: { id: number; project: string } | null = null;

self.onmessage = async (e: MessageEvent<RecoveryRequest>) => {
  const { id } = e.data;
  const reply = (msg: RecoveryReply) => self.postMessage(msg);
  try {
    if ("readPrevious" in e.data) {
      const record = await loadPrevious();
      reply({ id, ok: true, previous: record && recordInfo(record) });
      return;
    }
    const { record, expected, expectedId } = e.data;
    const project = await record.project.text();
    const known = !expected || typeof expected.project === "string" ? expected
      : { ...expected, project: last && last.id === expectedId ? last.project : await expected.project.text() };
    const moved = await storeAutosave({ ...record, project }, known);
    last = { id, project };
    // Its project stays here: the page lists "previous" from the rest and reads the project only to show it.
    reply({ id, ok: true, chars: project.length, ...(moved !== undefined ? { previous: moved && recordInfo(moved) } : {}) });
  } catch (err) {
    reply({ id, ok: false, conflict: err instanceof RecoveryConflict, message: err instanceof Error ? err.message : String(err) });
  }
};

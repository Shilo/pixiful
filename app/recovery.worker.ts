/// <reference lib="webworker" />
/**
 * The app's autosave, off the main thread (recovery-writer.ts). Reads the project Blob as text and
 * runs the same conflict check and IndexedDB write as the page (storeAutosave), so reading the
 * stored record (about 37 MB at 4K) and cloning the new one never hold up input or painting.
 *
 * It keeps the text of the last record it wrote: when the next write expects that record, the
 * comparison uses it instead of reading the Blob again.
 */
import { RecoveryConflict, storeAutosave, type Autosave } from "./autosave.js";

export interface StoreRequest {
  id: number;
  record: Omit<Autosave, "project"> & { project: Blob };
  /** The record the tab last stored or loaded (its project as text, or as the Blob written here). */
  expected: (Omit<Autosave, "project"> & { project: string | Blob }) | null;
  /** The id of the request that wrote `expected`, when it was written here. */
  expectedId: number | null;
}

export type StoreReply =
  | { id: number; ok: true; chars: number }
  | { id: number; ok: false; conflict: boolean; message: string };

let last: { id: number; project: string } | null = null;

self.onmessage = async (e: MessageEvent<StoreRequest>) => {
  const { id, record, expected, expectedId } = e.data;
  const reply = (msg: StoreReply) => (self as unknown as Worker).postMessage(msg);
  try {
    const project = await record.project.text();
    const known = !expected || typeof expected.project === "string" ? expected
      : { ...expected, project: last && last.id === expectedId ? last.project : await expected.project.text() };
    await storeAutosave({ ...record, project }, known);
    last = { id, project };
    reply({ id, ok: true, chars: project.length });
  } catch (err) {
    reply({ id, ok: false, conflict: err instanceof RecoveryConflict, message: err instanceof Error ? err.message : String(err) });
  }
};

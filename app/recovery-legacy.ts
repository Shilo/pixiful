/** Read v2 slots without modifying the legacy database or blocking older builds. */
import { importLegacyDraft, recoveryId } from "./recovery-store.js";

interface LegacyRecord {
  docId: string;
  title: string;
  project: string;
  savedAt: number;
  seq: number;
  needsFileSave?: boolean;
}

function valid(value: unknown): value is LegacyRecord {
  if (!value || typeof value !== "object") return false;
  const record = value as Partial<LegacyRecord>;
  return typeof record.docId === "string" && !!record.docId && typeof record.title === "string"
    && typeof record.project === "string" && typeof record.savedAt === "number"
    && Number.isFinite(new Date(record.savedAt).getTime()) && typeof record.seq === "number"
    && Number.isSafeInteger(record.seq) && record.seq >= 0
    && (record.needsFileSave === undefined || typeof record.needsFileSave === "boolean");
}

function legacySlots(): Promise<LegacyRecord[]> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("pixel-editor");
    let missing = false;
    request.onupgradeneeded = () => {
      missing = true;
      request.transaction?.abort();
    };
    request.onerror = () => { if (missing) resolve([]); else reject(request.error); };
    request.onsuccess = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("autosave")) {
        db.close();
        resolve([]);
        return;
      }
      const tx = db.transaction("autosave");
      const store = tx.objectStore("autosave");
      const current = store.get("current");
      const previous = store.get("previous");
      tx.oncomplete = () => { db.close(); resolve([current.result, previous.result].filter(valid)); };
      tx.onabort = () => { db.close(); reject(tx.error); };
    };
  });
}

export async function scanLegacy(): Promise<void> {
  for (const record of await legacySlots()) {
    const { docId, title, seq, savedAt, project } = record;
    const needsFileSave = record.needsFileSave ?? seq > 0;
    const bytes = await new Blob([JSON.stringify([docId, title, seq, needsFileSave]), "\n", project]).arrayBuffer();
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    const fingerprint = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
    await importLegacyDraft(fingerprint, {
      docId: recoveryId(), writeId: recoveryId(), seq, title, savedAt, project, needsFileSave,
      kind: needsFileSave ? "drawing" : "backup",
      legacy: true,
    });
  }
}

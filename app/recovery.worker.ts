/// <reference lib="webworker" />
/** The worker and the page fallback run the same fenced transaction. */
import { RecoveryConflict, writeDraft, type Authority, type Draft, type DraftRecord } from "./recovery-store.js";

export type RecoveryCommand = { scan: true } | {
  authority: Authority;
  record: DraftRecord;
  durability: IDBTransactionDurability;
};

export type StoreRequest = RecoveryCommand & { id: number };

export type StoreReply =
  | { id: number; ok: true; draft?: Draft; chars?: number }
  | { id: number; ok: false; conflict: boolean; message: string };

self.onmessage = async (event: MessageEvent<StoreRequest>) => {
  const command = event.data;
  const { id } = command;
  const reply = (message: StoreReply) => (self as unknown as Worker).postMessage(message);
  try {
    if ("scan" in command) {
      const { scanLegacy } = await import("./recovery-legacy.js");
      await scanLegacy();
      reply({ id, ok: true });
    } else {
      const { record, authority, durability } = command;
      const project = typeof record.project === "string" ? record.project : await record.project.text();
      const draft = await writeDraft(authority, { ...record, project }, durability);
      reply({ id, ok: true, draft, chars: project.length });
    }
  } catch (error) {
    reply({ id, ok: false, conflict: error instanceof RecoveryConflict, message: String(error) });
  }
};

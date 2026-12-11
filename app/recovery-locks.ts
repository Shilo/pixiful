import type { Revision } from "./recovery-store.js";

export type Release = () => Promise<void>;
const prefix = "pixiful-recovery:";
const name = (docId: string) => prefix + docId;

/** The transaction still checks the persisted owner. A lock only admits a claim. */
export function holdDraft(docId: string): Promise<Release | undefined> {
  return new Promise((resolve) => {
    try {
      if (!navigator.locks) return resolve(undefined);
      const request = navigator.locks.request(name(docId), { ifAvailable: true }, (lock) => {
        if (!lock) { resolve(undefined); return; }
        return new Promise<void>((release) => resolve(() => {
          release();
          return released;
        }));
      });
      // The callback promise merely starts the release. The request settles after the manager releases the lock.
      const released = request.catch(() => resolve(undefined));
    } catch {
      resolve(undefined);
    }
  });
}

export async function heldDrafts(): Promise<Set<Revision["docId"]> | undefined> {
  try {
    if (!navigator.locks) return undefined;
    const { held } = await navigator.locks.query();
    return new Set(held?.map((lock) => lock.name ?? "").filter((key) => key.startsWith(prefix))
      .map((key) => key.slice(prefix.length)));
  } catch {
    return undefined;
  }
}

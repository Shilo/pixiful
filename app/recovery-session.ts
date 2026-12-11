import { holdDraft, type Release } from "./recovery-locks.js";
import { claimDraft, newAuthority, readDraft, registerAuthority, releaseAuthority,
  type Authority, type Draft, type DraftRecord, type Revision } from "./recovery-store.js";

export const DRAWING_POINTER = "pixiful:recovery-drawing";
export const UPDATE_POINTER = "pixiful:recovery-update";

export type SaveFileHandle = {
  name: string;
  createWritable(): Promise<{ write(blob: Blob): Promise<void>; close(): Promise<void> }>;
};

/** A mounted canvas's identity, durable writer authority and native destination. */
export class RecoverySession {
  seq: number;
  draft?: Draft;
  handle: SaveFileHandle | null = null;
  cleanThrough = -1;
  writing?: Promise<void>;
  queuedRecovery?: "default" | "strict";
  saving?: Promise<void>;
  private release?: Release;
  private registration?: Promise<void>;

  constructor(readonly authority = newAuthority(), adopted?: { draft: Draft; release: Release }) {
    this.seq = adopted?.draft.seq ?? 0;
    this.draft = adopted?.draft;
    if (adopted) {
      this.release = adopted.release;
      this.registration = Promise.resolve();
    }
  }

  register(): Promise<void> {
    return this.registration ??= (async () => {
      this.release = await holdDraft(this.authority.docId);
      try {
        await registerAuthority(this.authority, !this.release);
      } catch (error) {
        await this.release?.();
        this.release = undefined;
        this.registration = undefined;
        throw error;
      }
    })();
  }

  async leave(): Promise<void> {
    try {
      await Promise.allSettled([this.writing, this.saving]);
      if (this.registration) {
        await this.registration;
        await releaseAuthority(this.authority);
      }
    } finally {
      await this.release?.();
      this.release = undefined;
    }
  }
}

export function setPointer(key: string, draft: Revision | undefined): void {
  if (draft) sessionStorage.setItem(key, JSON.stringify({ docId: draft.docId, writeId: draft.writeId }));
  else sessionStorage.removeItem(key);
}

function getPointer(key: string): Revision | undefined {
  const raw = sessionStorage.getItem(key);
  if (!raw) return;
  const { docId, writeId } = JSON.parse(raw) as Partial<Revision>;
  if (typeof docId === "string" && typeof writeId === "string") return { docId, writeId };
  throw new Error("Invalid recovery pointer");
}

/** Claim exactly what was selected and keep the lease until the canvas leaves it. */
export async function adoptDraft(draft: Revision, release: Release): Promise<RecoverySession | undefined> {
  const claimed = await claimDraft(draft);
  if (claimed) return new RecoverySession(claimed.authority, { draft: claimed.draft, release });
}

export interface Startup {
  record?: DraftRecord;
  session?: RecoverySession;
  backup?: { record: DraftRecord; release: Release };
  missed: boolean;
}

export async function readStartup(): Promise<Startup> {
  let backupLease: Release | undefined;
  let drawingLease: Release | undefined;
  let loaded = false;
  try {
    const update = getPointer(UPDATE_POINTER);
    const pointer = update ?? getPointer(DRAWING_POINTER);
    if (!pointer) return { missed: false };

    let record: DraftRecord | undefined;
    if (update) {
      backupLease = await holdDraft(pointer.docId);
      if (!backupLease) return { missed: true };
      record = await readDraft(pointer);
      if (record?.kind !== "backup" || (record.reservedUntil ?? 0) <= Date.now()) return { missed: true };
    }

    const drawing = update ? record?.source : pointer;
    let session: RecoverySession | undefined;
    if (drawing) {
      drawingLease = await holdDraft(drawing.docId);
      if (!drawingLease) return { missed: true };
      session = await adoptDraft(drawing, drawingLease);
      if (!session) return { missed: true };
      if (!record) record = await readDraft(drawing);
    }
    if (!record) return { missed: true };
    loaded = true;
    return { record, session, backup: update && backupLease ? { record, release: backupLease } : undefined, missed: false };
  } catch {
    return { missed: true };
  } finally {
    if (!loaded) { drawingLease?.(); backupLease?.(); }
  }
}

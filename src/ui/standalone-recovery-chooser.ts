import type { RecoveryProvider } from "../types.js";

/** App-only recovery options. Embedded providers retain their existing behavior. */
export const standaloneRecoveryChooser = new WeakMap<RecoveryProvider, {
  copyLabel(id: string): string | undefined;
  discardBlocked(id: string): string | undefined;
  refresh(opening?: boolean): void;
}>();

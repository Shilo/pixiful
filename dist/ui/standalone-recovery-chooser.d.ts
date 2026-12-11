import type { RecoveryProvider } from "../types.js";
/** App-only recovery options. Embedded providers retain their existing behavior. */
export declare const standaloneRecoveryChooser: WeakMap<RecoveryProvider, {
    copyLabel(id: string): string | undefined;
    discardBlocked(id: string): string | undefined;
    refresh(opening?: boolean): void;
}>;

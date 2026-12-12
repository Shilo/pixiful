import type { RecoveryEntry } from "../types.js";
/** Keep the ordinary label short and add precision only when it distinguishes two drafts. */
export declare function recoveryTimes(records: readonly RecoveryEntry[], locale?: string, now?: Date): string[];

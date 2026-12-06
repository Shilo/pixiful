export declare const releaseInputs: string[];
export declare function formatVersion(n: number): string;
export declare function countVersion(cwd: string, revision?: string): { commit: string; count: number; version: string };
export declare function buildIdentity(cwd: string): { version: string; commit: string | undefined };
export declare function planRelease(cwd: string, revision?: string): { source: string; version: string; previousSource: string; existing: boolean };

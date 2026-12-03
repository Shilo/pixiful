export interface Commit { sha: string; subject: string; body: string }
export declare function planAnnouncement(input: { tags: string[]; released: string[]; liveSource: string; sourceOf: (tag: string) => string }): { tag: string | null; previous: string | null; reason: string };
export declare function renderNotes(input: { tag: string; previous: string | null; commits: Commit[]; repo: string; sourceSha: string; previousSourceSha: string }): string;
export declare function shippedCommits(cwd: string, from: string, to: string): Commit[];

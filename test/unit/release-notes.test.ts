import { expect, test } from "vitest";
import { planAnnouncement, renderNotes } from "../../scripts/release-notes.mjs";

const sources: Record<string, string> = { "v0.0.78": "a78", "v0.0.80": "a80", "v0.0.85": "a85" };
const sourceOf = (t: string) => sources[t] ?? "";
const tags = ["v0.0.78", "v0.0.80", "v0.0.85", "sprite-editor-prototype"];

test("announces the newest tag that is live on Pages", () => {
  expect(planAnnouncement({ tags, released: [], liveSource: "a85", sourceOf })).toEqual({ tag: "v0.0.85", previous: null, reason: "" });
  expect(planAnnouncement({ tags, released: ["v0.0.78"], liveSource: "a85", sourceOf })).toEqual({ tag: "v0.0.85", previous: "v0.0.78", reason: "" });
});

test("a tag whose deploy has not succeeded is not announced; the live one is", () => {
  expect(planAnnouncement({ tags, released: ["v0.0.78"], liveSource: "a80", sourceOf }).tag).toBe("v0.0.80");
});

test("does nothing when nothing is new, nothing is live, or the live build is untagged", () => {
  expect(planAnnouncement({ tags, released: ["v0.0.85"], liveSource: "a85", sourceOf })).toMatchObject({ tag: null, reason: "Nothing new since v0.0.85." });
  expect(planAnnouncement({ tags, released: [], liveSource: "", sourceOf }).tag).toBeNull();
  expect(planAnnouncement({ tags, released: [], liveSource: "zzz", sourceOf }).reason).toMatch(/no version tag/);
  // Never announces backwards over a newer Release.
  expect(planAnnouncement({ tags, released: ["v0.0.85"], liveSource: "a80", sourceOf }).tag).toBeNull();
});

test("notes group commits by type, drop reverts with what they undo, and link the changes", () => {
  const notes = renderNotes({
    tag: "v0.0.85", previous: "v0.0.78", repo: "Shilo/pixiful", sourceSha: "b".repeat(40), previousSourceSha: "c".repeat(40),
    commits: [
      { sha: "1111111aaaa", subject: "feat(ui): add a lasso tool", body: "" },
      { sha: "2222222bbbb", subject: "fix: keep focus after undo", body: "" },
      { sha: "3333333cccc", subject: "perf: faster fill", body: "" },
      { sha: "4444444dddd", subject: "feat: risky thing", body: "" },
      { sha: "5555555eeee", subject: "Revert \"feat: risky thing\"", body: "This reverts commit 4444444dddd." },
      { sha: "6666666ffff", subject: "ci: tidy the workflow", body: "" },
    ],
  });
  expect(notes).toContain("npm install pixiful@0.0.85");
  expect(notes).toContain("https://cdn.jsdelivr.net/npm/pixiful@0.0.85/dist/index.js");
  expect(notes).toContain("## New\n\n- Add a lasso tool (1111111)");
  expect(notes).toContain("## Improved\n\n- Faster fill (3333333)");
  expect(notes).toContain("## Fixed\n\n- Keep focus after undo (2222222)");
  expect(notes).toContain("## Other changes\n\n- Tidy the workflow (6666666)");
  expect(notes).not.toMatch(/risky|Revert/);
  expect(notes).toContain("compare/cccccccccccc...bbbbbbbbbbbb");
});

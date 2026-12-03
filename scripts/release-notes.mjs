import { execFileSync } from "node:child_process";
import { appendFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { releaseInputs } from "./release-plan.mjs";

// Weekly GitHub Releases (.github/workflows/release.yml). Tags are made per shipped push by pages.yml;
// this announces the newest tag that is live on Pages and newer than the last Release. Deterministic:
// the notes come from commit subjects only.

const versionTag = /^v(\d+)\.(\d+)\.(\d+)$/;
const compareTags = (a, b) => {
  const [x, y] = [a, b].map((t) => versionTag.exec(t).slice(1).map(Number));
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
};

/**
 * Picks the tag to announce, or null with a reason.
 * @param {{ tags: string[], released: string[], liveSource: string, sourceOf: (tag: string) => string }} input
 */
export function planAnnouncement({ tags, released, liveSource, sourceOf }) {
  const versions = tags.filter((t) => versionTag.test(t)).sort(compareTags);
  const announced = released.filter((t) => versionTag.test(t)).sort(compareTags);
  const last = announced.at(-1) ?? null;
  if (!liveSource) return { tag: null, previous: last, reason: "No successful Pages deployment found." };
  const live = versions.findLast((t) => sourceOf(t) === liveSource);
  if (!live) return { tag: null, previous: last, reason: `The live Pages build (${liveSource.slice(0, 7)}) has no version tag yet.` };
  if (last && compareTags(live, last) <= 0) return { tag: null, previous: last, reason: `Nothing new since ${last}.` };
  return { tag: live, previous: last, reason: "" };
}

const groups = [
  ["New", /^feat$/],
  ["Improved", /^perf$/],
  ["Fixed", /^fix$/],
];

/**
 * Release notes from commits (oldest first): grouped by conventional type, reverts dropped with what they undo.
 * @param {{ sha: string, subject: string, body: string }[]} commits
 */
export function renderNotes({ tag, previous, commits, repo, sourceSha, previousSourceSha }) {
  const reverted = new Set();
  for (const c of commits) {
    const m = /This reverts commit ([0-9a-f]{7,40})/.exec(c.body);
    if (m) {
      reverted.add(c.sha);
      for (const o of commits) if (o.sha.startsWith(m[1])) reverted.add(o.sha);
    }
  }
  const sections = new Map([...groups.map(([name]) => [name, []]), ["Other changes", []]]);
  for (const c of commits) {
    if (reverted.has(c.sha)) continue;
    const m = /^(\w+)(?:\([^)]*\))?!?:\s*(.+)$/.exec(c.subject);
    const type = m ? m[1].toLowerCase() : "";
    const text = m ? m[2] : c.subject;
    const line = `- ${text.charAt(0).toUpperCase()}${text.slice(1)} (${c.sha.slice(0, 7)})`;
    const group = groups.find(([, re]) => re.test(type));
    sections.get(group ? group[0] : "Other changes").push(line);
  }
  const out = [
    `Try it at https://pixiful.app. Install this version:`,
    "",
    "```sh",
    `npm install github:Shilo/pixiful#${tag}`,
    "```",
    "",
    `No build step: \`https://cdn.jsdelivr.net/gh/Shilo/pixiful@${tag}/dist/index.js\``,
  ];
  for (const [name, lines] of sections) {
    if (!lines.length) continue;
    const shown = lines.slice(0, 100);
    out.push("", `## ${name}`, "", ...shown);
    if (lines.length > shown.length) out.push(`- …and ${lines.length - shown.length} more`);
  }
  if (previous && previousSourceSha) out.push("", `**Full changes:** https://github.com/${repo}/compare/${previousSourceSha.slice(0, 12)}...${sourceSha.slice(0, 12)}`);
  else out.push("", `**Source:** https://github.com/${repo}/commit/${sourceSha}`);
  return out.join("\n") + "\n";
}

/** Shipped commits between two source commits, oldest first. */
export function shippedCommits(cwd, from, to) {
  const range = from ? `${from}..${to}` : to;
  const raw = execFileSync("git", ["log", "--reverse", "--no-merges", "--full-history", "--format=%H%x1f%s%x1f%b%x1e", range, "--", ...releaseInputs], { cwd, encoding: "utf8" });
  return raw.split("\x1e").map((r) => r.trim()).filter(Boolean).map((r) => {
    const [sha, subject, body = ""] = r.split("\x1f");
    return { sha, subject, body };
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  // Inputs: LIVE_SOURCE (the live Pages deployment's commit), RELEASED (newline-separated released tags),
  // NOTES_FILE (where to write the notes), GITHUB_REPOSITORY. Outputs tag, previous and reason.
  const cwd = process.cwd();
  const git = (...args) => execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
  const tags = git("tag", "--list", "v*").split("\n").filter(Boolean);
  const sourceOf = (tag) => git("rev-parse", `${tag}^1`);
  const plan = planAnnouncement({
    tags,
    released: (process.env.RELEASED ?? "").split("\n").map((s) => s.trim()).filter(Boolean),
    liveSource: (process.env.LIVE_SOURCE ?? "").trim(),
    sourceOf,
  });
  if (plan.tag) {
    const sourceSha = sourceOf(plan.tag);
    const previousSourceSha = plan.previous && tags.includes(plan.previous) ? sourceOf(plan.previous) : "";
    const notes = renderNotes({
      tag: plan.tag, previous: plan.previous, repo: process.env.GITHUB_REPOSITORY ?? "Shilo/pixiful", sourceSha, previousSourceSha,
      commits: shippedCommits(cwd, previousSourceSha, sourceSha),
    });
    if (process.env.NOTES_FILE) writeFileSync(process.env.NOTES_FILE, notes);
    else console.log(notes);
  }
  const output = `tag=${plan.tag ?? ""}\nprevious=${plan.previous ?? ""}\nreason=${plan.reason}\n`;
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, output);
  console.log(output.trimEnd());
}

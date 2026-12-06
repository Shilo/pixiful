import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { buildIdentity, formatVersion } from "../../scripts/release-plan.mjs";

const script = resolve("scripts/release-plan.mjs");
let repo: string;
let n = 0;
const git = (...args: string[]) => execFileSync("git", args, { cwd: repo, encoding: "utf8", stdio: "pipe" }).trim();

beforeEach(() => {
  repo = mkdtempSync(join(tmpdir(), "pixiful-release-plan-"));
  git("init", "-b", "main");
  git("config", "user.name", "Pixiful test");
  git("config", "user.email", "test@example.invalid");
  git("config", "commit.gpgsign", "false");
});
afterEach(() => rmSync(repo, { recursive: true, force: true }));

/** Commits a change to a shipped file (counts) or to a docs file (does not). */
function commit(kind: "shipped" | "docs" = "shipped") {
  mkdirSync(join(repo, "src"), { recursive: true });
  writeFileSync(join(repo, kind === "shipped" ? "src/index.ts" : "notes.md"), `// ${++n}`);
  git("add", ".");
  git("commit", "-m", `${kind} ${n}`);
  return git("rev-parse", "HEAD");
}

/** Publishes the current commit as the workflow does: a snapshot commit with dist, tagged vX.Y.Z. */
function release(version: string) {
  git("switch", "--detach");
  writeFileSync(join(repo, "package.json"), JSON.stringify({ version }));
  mkdirSync(join(repo, "dist"), { recursive: true });
  writeFileSync(join(repo, "dist/index.js"), "export {};");
  writeFileSync(join(repo, "dist/core.js"), "export {};");
  git("add", ".");
  git("commit", "-m", `Release v${version}`);
  git("update-ref", `refs/tags/v${version}`, "HEAD");
  git("switch", "main");
}

function plan() {
  const result = execFileSync(process.execPath, [script], {
    cwd: repo, encoding: "utf8", stdio: "pipe", env: { ...process.env, GITHUB_OUTPUT: "" },
  });
  return Object.fromEntries(result.trim().split("\n").map((line) => line.split("=")));
}

test("formats the commit count like PixelDoll: patch 0-99, minor 0-9, major unbounded", () => {
  expect(formatVersion(1)).toBe("0.0.1");
  expect(formatVersion(99)).toBe("0.0.99");
  expect(formatVersion(100)).toBe("0.1.0");
  expect(formatVersion(1234)).toBe("1.2.34");
  expect(formatVersion(12000)).toBe("12.0.0");
});

test("builds identify the release package or the archived source revision", () => {
  vi.stubEnv("PIXIFUL_RELEASE_VERSION", "");
  try {
    const archive = join(repo, "archive");
    mkdirSync(archive);
    const manifest = join(archive, "package.json");
    const revision = "0123456789abcdef0123456789abcdef01234567";
    writeFileSync(join(archive, ".git-archive-revision"), revision);
    writeFileSync(manifest, JSON.stringify({ version: "0.0.0" }));
    expect(buildIdentity(archive)).toEqual({ version: "dev (0123456789ab)", commit: revision });
    vi.stubEnv("PIXIFUL_RELEASE_VERSION", "0.0.41");
    expect(buildIdentity(archive)).toEqual({ version: "0.0.41", commit: revision });
    vi.stubEnv("PIXIFUL_RELEASE_VERSION", "");
    writeFileSync(manifest, JSON.stringify({ version: "0.0.42" }));
    expect(buildIdentity(archive)).toEqual({ version: "0.0.42", commit: revision });
    rmSync(join(archive, ".git-archive-revision"));
    expect(buildIdentity(archive)).toEqual({ version: "0.0.42", commit: undefined });
  } finally {
    vi.unstubAllEnvs();
  }
});

test("the version is the number of commits that changed what ships", () => {
  commit();
  commit("docs");
  const sha = commit();
  git("update-ref", "refs/tags/sprite-editor-prototype", sha); // non-release tags are ignored
  expect(plan()).toEqual({ source: sha, version: "0.0.2", previousSource: "", existing: "false" });
});

test("a docs-only push after a release publishes nothing; the next shipped change does", () => {
  const first = commit();
  release("0.0.1");
  commit("docs");
  expect(plan().version).toBe("");
  const next = commit();
  expect(plan()).toEqual({ source: next, version: "0.0.2", previousSource: first, existing: "false" });
});

test("several shipped commits in one push give one release numbered by its tip", () => {
  commit();
  release("0.0.1");
  commit();
  commit();
  expect(plan().version).toBe("0.0.3");
});

test("a rerun after the tag was pushed resumes that release", () => {
  const first = commit();
  release("0.0.1");
  const sha = commit();
  release("0.0.2");
  expect(plan()).toEqual({ source: sha, version: "0.0.2", previousSource: first, existing: "true" });
});

test("an older queued source never publishes over a newer release", () => {
  const old = commit();
  commit();
  release("0.0.2");
  git("switch", "--detach", old);
  expect(plan().version).toBe("");
});

test("refuses a shallow clone, which would count too few commits", () => {
  commit();
  commit();
  const clone = mkdtempSync(join(tmpdir(), "pixiful-release-shallow-"));
  try {
    execFileSync("git", ["clone", "-q", "--depth", "1", `file://${repo.replace(/\\/g, "/")}`, clone], { stdio: "pipe" });
    expect(() => execFileSync(process.execPath, [script], { cwd: clone, stdio: "pipe", env: { ...process.env, GITHUB_OUTPUT: "" } }))
      .toThrow(/full git history/);
  } finally {
    rmSync(clone, { recursive: true, force: true });
  }
});

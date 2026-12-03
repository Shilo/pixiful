import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";

const script = resolve("scripts/release-plan.mjs");
let repo: string;
const git = (...args: string[]) => execFileSync("git", args, { cwd: repo, encoding: "utf8", stdio: "pipe" }).trim();

beforeEach(() => {
  repo = mkdtempSync(join(tmpdir(), "pixiful-release-plan-"));
  git("init", "-b", "main");
  git("config", "user.name", "Pixiful test");
  git("config", "user.email", "test@example.invalid");
  git("config", "commit.gpgsign", "false");
});
afterEach(() => rmSync(repo, { recursive: true, force: true }));

function source(version: string) {
  writeFileSync(join(repo, "package.json"), JSON.stringify({ version }));
  git("add", "package.json");
  git("commit", "--allow-empty", "-m", `Source ${version}`);
  return git("rev-parse", "HEAD");
}

function snapshot(version: string) {
  git("switch", "--detach");
  writeFileSync(join(repo, "package.json"), JSON.stringify({ version }));
  mkdirSync(join(repo, "dist"));
  writeFileSync(join(repo, "dist/index.js"), "export {};");
  writeFileSync(join(repo, "dist/core.js"), "export {};");
  git("add", ".");
  git("commit", "-m", `Snapshot ${version}`);
  git("update-ref", `refs/tags/v${version}`, "HEAD");
  git("switch", "main");
}

function plan(before = "") {
  const result = execFileSync(process.execPath, [script], {
    cwd: repo, encoding: "utf8", stdio: "pipe", env: { ...process.env, GITHUB_OUTPUT: "", PUSH_BEFORE: before },
  });
  return Object.fromEntries(result.trim().split("\n").map((line) => line.split("=")));
}

test("starts at the declared series and ignores non-release tags", () => {
  const sha = source("0.1.0");
  git("update-ref", "refs/tags/sprite-editor-prototype", sha);
  expect(plan()).toEqual({ source: sha, version: "0.1.0", previousSource: "", existing: "false" });
});

test("reuses a partially published tag and bumps the next source's patch without rollover", () => {
  const sha = source("0.1.0");
  snapshot("0.1.99");
  expect(plan()).toEqual({ source: sha, version: "0.1.99", previousSource: "", existing: "true" });
  writeFileSync(join(repo, "vite.app.config.ts"), "// changed app config");
  git("add", "vite.app.config.ts");
  expect(planAfterSource("0.1.0")).toMatchObject({ version: "0.1.100", previousSource: sha, existing: "false" });
});

test("skips docs-only pushes and checks for unreleased shipped changes across pushes", () => {
  const first = source("0.1.0");
  writeFileSync(join(repo, "notes.md"), "Docs");
  git("add", "notes.md");
  source("0.1.0");
  expect(plan(first).version).toBe("");

  snapshot("0.1.0");
  writeFileSync(join(repo, "notes.md"), "More docs");
  git("add", "notes.md");
  source("0.1.0");
  expect(plan().version).toBe("");

  writeFileSync(join(repo, "vite.app.config.ts"), "// changed app config");
  git("add", "vite.app.config.ts");
  const changed = source("0.1.0");
  writeFileSync(join(repo, "notes.md"), "Even more docs");
  git("add", "notes.md");
  source("0.1.0");
  expect(plan(changed).version).toBe("0.1.1");
});

test("starts a new minor or major series at patch zero and will not publish an older queued source", () => {
  const old = source("0.1.0");
  snapshot("0.1.4");
  expect(planAfterSource("0.2.0")).toMatchObject({ version: "0.2.0", previousSource: old });
  snapshot("0.2.0");
  expect(planAfterSource("1.0.0")).toMatchObject({ version: "1.0.0" });
  snapshot("1.0.0");
  git("switch", "--detach", old);
  expect(plan().version).toBe("");
});

test("rejects source versions that would lower the series or set a patch manually", () => {
  source("1.0.0");
  snapshot("1.0.0");
  source("0.2.0");
  expect(plan).toThrow("is older than");
  source("1.0.2");
  expect(plan).toThrow("major.minor.0 series");
});

function planAfterSource(version: string) {
  source(version);
  return plan();
}

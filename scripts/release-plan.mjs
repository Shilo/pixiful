import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

// The version is automatic, as in PixelDoll (app/version.ts there): it is the number of commits that changed what
// ships, written as major.minor.patch (1234 -> 1.2.34). Nobody edits a version by hand.
// What ships: the library and app sources, their build config and package files, and the workflows that build them.
// Only ever add paths: removing one lowers the count, and with it the next version.
export const releaseInputs = [
  "src", "app", "package.json", "package-lock.json", "vite.app.config.ts", "vite.lib.config.ts",
  "tsconfig.json", "tsconfig.build.json", "scripts/prepare.mjs", "README.md", "LICENSE", "THIRD_PARTY_NOTICES.md",
  "docs/brand/wordmark*.svg", "docs/brand/mark*.svg", "docs/brand/README.md", // Historical package paths.
  "docs/brand.md",
  ".github/workflows/ci.yml", ".github/workflows/pages.yml",
];
const versionPattern = /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/;

/** The commit count as major.minor.patch: patch 0-99, minor 0-9, major unbounded (1234 -> 1.2.34). */
export const formatVersion = (n) => `${Math.floor(n / 1000)}.${Math.floor(n / 100) % 10}.${n % 100}`;

/** Counts the commits that changed what ships, up to and including `revision`. */
export function countVersion(cwd, revision = "HEAD") {
  const git = (...args) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  // A shallow clone (actions/checkout's default) counts only the commits it has.
  if (git("rev-parse", "--is-shallow-repository") !== "false") throw new Error("version: full git history needed (fetch-depth: 0)");
  const commit = git("rev-parse", "--verify", "--end-of-options", `${revision}^{commit}`);
  // Whether a commit counts depends on that commit alone, so new commits never lower the count: --full-history walks
  // both sides of every merge, and --no-merges skips merges, which only combine counted commits.
  const count = Number(git("rev-list", "--count", "--full-history", "--no-merges", commit, "--", ...releaseInputs));
  if (!count) throw new Error("version: no commits touch the release inputs");
  return { commit, count, version: formatVersion(count) };
}

/** The version and source revision embedded in the standalone and library builds. */
export function buildIdentity(cwd) {
  const { version } = JSON.parse(readFileSync(join(cwd, "package.json"), "utf8"));
  const stamped = process.env.PIXIFUL_RELEASE_VERSION || (version !== "0.0.0" ? version : undefined);

  // npm can install a GitHub source ref from an archive without any Git history.
  const archiveRevision = join(cwd, ".git-archive-revision");
  if (existsSync(archiveRevision)) {
    const revision = readFileSync(archiveRevision, "utf8").trim();
    if (/^[a-f0-9]{40}$/.test(revision)) return { version: stamped ?? `dev (${revision.slice(0, 12)})`, commit: revision };
  }
  if (existsSync(join(cwd, ".git"))) {
    try {
      if (!stamped) {
        const counted = countVersion(cwd);
        return { version: `${counted.version}-dev`, commit: counted.commit };
      }
    } catch { /* Shallow Git checkouts still know their revision. */ }
    try {
      const commit = execFileSync("git", ["rev-parse", "--verify", "HEAD"], {
        cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"],
      }).trim();
      if (/^[a-f0-9]{40}$/.test(commit)) return { version: stamped ?? `dev (${commit.slice(0, 12)})`, commit };
    } catch { /* No usable revision metadata. */ }
  }
  return { version: stamped ?? "dev", commit: undefined };
}

const compare = (a, b) => {
  const [x, y] = [a, b].map((v) => v.split(".").map(Number));
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
};

export function planRelease(cwd, revision = "HEAD") {
  const git = (...args) => execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
  const { commit: source, version } = countVersion(cwd, revision);
  const tags = git("tag", "--list", "v*").split("\n").map((tag) => tag.slice(1)).filter((v) => versionPattern.test(v))
    .sort(compare).reverse();
  const releaseSource = (v) => {
    const tag = `v${v}`;
    const parents = git("rev-list", "--parents", "-1", tag).split(" ").slice(1);
    git("cat-file", "-e", `${tag}:dist/index.js`);
    git("cat-file", "-e", `${tag}:dist/core.js`);
    if (parents.length !== 1 || JSON.parse(git("show", `${tag}:package.json`)).version !== v) {
      throw new Error(`Invalid release snapshot ${tag}`);
    }
    return parents[0];
  };
  const skip = { source, version: "", previousSource: "", existing: false };
  // A rerun of a release whose tag was already pushed resumes it.
  if (tags.includes(version) && releaseSource(version) === source) {
    const previous = tags.find((v) => compare(v, version) < 0);
    return { source, version, previousSource: previous ? releaseSource(previous) : "", existing: true };
  }
  // Same count as a release: nothing shipped changed (a docs-only push). Lower: an older queued source.
  const latest = tags[0];
  if (latest && compare(version, latest) <= 0) return skip;
  return { source, version, previousSource: latest ? releaseSource(latest) : "", existing: false };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const plan = planRelease(process.cwd(), "HEAD");
  const output = Object.entries(plan).map(([key, value]) => `${key}=${value}`).join("\n") + "\n";
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, output);
  console.log(output.trimEnd());
}

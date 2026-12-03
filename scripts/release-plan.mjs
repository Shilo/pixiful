import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const versionPattern = /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/;
const releaseInputs = [
  "src", "app", "package.json", "package-lock.json", "vite.app.config.ts", "vite.lib.config.ts",
  "tsconfig.json", "tsconfig.build.json", "scripts/prepare.mjs", "README.md", "LICENSE", "THIRD_PARTY_NOTICES.md",
];

export function planRelease(cwd, revision = "HEAD", before = "") {
  const git = (...args) => execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
  const source = git("rev-parse", "--verify", `${revision}^{commit}`);
  const tags = git("tag", "--list", "v*", "--sort=-version:refname").split("\n")
    .filter((tag) => versionPattern.test(tag.slice(1)));
  const declared = JSON.parse(git("show", `${source}:package.json`)).version;
  if (!versionPattern.test(declared) || !declared.endsWith(".0")) {
    throw new Error("Set the source package version to the desired major.minor.0 series.");
  }
  const [latest, previous] = tags;
  const skip = { source, version: "", previousSource: "", existing: false };
  const shippedChanges = (base) => git("diff", "--name-only", "--no-renames", base, source, "--", ...releaseInputs) !== "";
  if (!latest) {
    if (before && !/^0+$/.test(before) && !shippedChanges(before)) return skip;
    return { ...skip, version: declared };
  }

  const releaseSource = (tag) => {
    const parents = git("rev-list", "--parents", "-1", tag).split(" ").slice(1);
    const version = JSON.parse(git("show", `${tag}:package.json`)).version;
    git("cat-file", "-e", `${tag}:dist/index.js`);
    git("cat-file", "-e", `${tag}:dist/core.js`);
    if (parents.length !== 1 || `v${version}` !== tag) throw new Error(`Invalid release snapshot ${tag}`);
    return parents[0];
  };
  const lastSource = releaseSource(latest);
  if (lastSource === source) {
    return { source, version: latest.slice(1), previousSource: previous ? releaseSource(previous) : "", existing: true };
  }
  const common = git("merge-base", lastSource, source);
  if (common === source) return skip;
  if (common !== lastSource) throw new Error(`Release ${latest} is outside this source history.`);
  if (!shippedChanges(lastSource)) return skip;

  const [major, minor] = declared.split(".").map(BigInt);
  const [lastMajor, lastMinor, lastPatch] = latest.slice(1).split(".").map(BigInt);
  if (major < lastMajor || (major === lastMajor && minor < lastMinor)) {
    throw new Error(`Source release series ${major}.${minor} is older than ${latest}.`);
  }
  const version = major === lastMajor && minor === lastMinor ? `${major}.${minor}.${lastPatch + 1n}` : declared;
  return { source, version, previousSource: lastSource, existing: false };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const plan = planRelease(process.cwd(), "HEAD", process.env.PUSH_BEFORE);
  const output = Object.entries(plan).map(([key, value]) => `${key}=${value}`).join("\n") + "\n";
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, output);
  console.log(output.trimEnd());
}

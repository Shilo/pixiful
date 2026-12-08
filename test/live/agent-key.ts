/**
 * The agent-only PixelLab key for live tests, under the same contract as PixelDoll and pixellab-gallery:
 * `PIXELLAB_API_KEY_AGENT_DEV` in the git-ignored repo-root `.env`, holding either the literal key or exactly
 * `${NAME}`, a reference to an inherited environment variable (for example `${PIXELLAB_SECRET}`). Never loaded
 * through Vite's env and never printed.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseEnv } from "node:util";

/** Resolve the agent-only .env entry. Same rules and messages as the sibling apps' `resolveAgentKey`. */
export function resolveAgentKey(source: string, env: NodeJS.ProcessEnv): string {
  const value = parseEnv(source).PIXELLAB_API_KEY_AGENT_DEV?.trim() ?? "";
  if (!value.startsWith("${")) return value;
  // One whole-value reference only, not interpolation, recursion, defaults or shell evaluation.
  const reference = /^\$\{([A-Za-z_][A-Za-z0-9_]*)\}$/.exec(value);
  const name = reference?.[1];
  if (!name) throw new Error("Agent token reference must use ${VARIABLE_NAME}.");
  const key = Object.hasOwn(env, name) ? env[name]?.trim() : undefined;
  if (!key) throw new Error("The referenced agent token environment variable is missing or blank.");
  return key;
}

/**
 * The repo-root .env. Git never copies an ignored file into a new worktree, so a worktree without one uses the
 * main checkout's (the parent of git's shared directory): one .env serves every worktree.
 */
export function agentEnvFile(root = resolve(import.meta.dirname, "../..")): string {
  const own = resolve(root, ".env");
  if (existsSync(own)) return own;
  try {
    const shared = execFileSync("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd: root, encoding: "utf8" }).trim();
    return resolve(shared, "..", ".env");
  } catch {
    return own;
  }
}

/** The live-test key, or "" when there is no .env or no entry (the suites then skip). A bad reference throws. */
export function agentKey(): string {
  const file = agentEnvFile();
  return existsSync(file) ? resolveAgentKey(readFileSync(file, "utf8"), process.env) : "";
}

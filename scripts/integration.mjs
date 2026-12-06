// Clean-install integration test.
//
// 1. Builds the library and packs it exactly as npm would publish it.
// 2. Copies each example host app into a fresh temp directory, installs the
//    tarball from scratch, and runs the example's own production build.
// 3. Vendors the installed package's dist/ into the no-build static example.
// 4. Runs Playwright against the built apps, each served under a sub-path.
//
// Usage: node scripts/integration.mjs [--keep]
import { execSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const repo = resolve(import.meta.dirname, "..");
const keep = process.argv.includes("--keep");
const run = (cmd, cwd = repo) => {
  console.log(`\n$ ${cmd}   (${cwd})`);
  execSync(cmd, { cwd, stdio: "inherit", env: { ...process.env, npm_config_audit: "false", npm_config_fund: "false" } });
};

const work = mkdtempSync(join(tmpdir(), "pixiful-integration-"));
console.log(`Working directory: ${work}`);

run("npm run build:lib");
run(`npm pack --pack-destination "${work}"`);
const tgz = readdirSync(work).find((f) => f.endsWith(".tgz"));
if (!tgz) throw new Error("npm pack produced no tarball");
renameSync(join(work, tgz), join(work, "pixiful.tgz"));

const examples = ["vanilla-js", "typescript", "react", "host-controller"];
mkdirSync(join(work, "examples"));
for (const name of examples) {
  const dir = join(work, "examples", name);
  cpSync(join(repo, "examples", name), dir, { recursive: true, filter: (p) => !p.includes("node_modules") && !p.includes(`${name}\\dist`) && !p.includes(`${name}/dist`) });
  if (name === "typescript") {
    writeFileSync(join(dir, "src", "version-check.ts"), [
      'import { pixifulVersion, pixifulVersionDetails } from "pixiful/version";',
      'export const version: string = pixifulVersion;',
      'export const details: string = pixifulVersionDetails;',
    ].join("\n"));
    // The AI subpaths resolve with types under the consumer's strict settings.
    writeFileSync(join(dir, "src", "ai-check.ts"), [
      'import { pixelLab, openAi, gemini, isAiError } from "pixiful/ai";',
      'import type { AiOptions, AiProviderDefinition } from "pixiful/ai";',
      'import { fromAiSdkImageModel } from "pixiful/ai/ai-sdk";',
      'import { http, poll, fail, type HttpOptions } from "pixiful/ai/http";',
      'export const transport: HttpOptions = { fetch };',
      'import type { PixelEditorOptions } from "pixiful";',
      'const providers: AiProviderDefinition[] = [pixelLab(), openAi(), gemini()];',
      'export const ai: AiOptions = { providers };',
      'export const options: PixelEditorOptions = { ai };',
      'export const checks = [isAiError, fromAiSdkImageModel, http, poll, fail] as const;',
    ].join("\n"));
  }
  run("npm install --no-audit --no-fund", dir);
  run("npm run build", dir);
  if (!existsSync(join(dir, "dist", "index.html"))) throw new Error(`${name}: build produced no dist/index.html`);
}

// Node: the root entry imports without a DOM and without side effects; /core runs with no DOM globals.
const nodeCheck = [
  'const metadata = await import("pixiful/version");',
  'const root = await import("pixiful");',
  'if (typeof metadata.pixifulVersion !== "string" || metadata.pixifulVersion !== root.pixifulVersion || metadata.pixifulVersionDetails !== root.pixifulVersionDetails) throw new Error("version entry must match the root exports");',
  'if (typeof root.createPixelEditor !== "function" || typeof root.EditRefusedError !== "function") throw new Error("root exports missing");',
  'if (typeof globalThis.customElements !== "undefined") throw new Error("unexpected DOM");',
  'const core = await import("pixiful/core");',
  'const doc = new core.PixelDocument({ width: 4, height: 4 });',
  'doc.host = { layerKeys: new Map(), frameKeys: new Map(), bounds: new Map(), policy: core.fixedStructure(), ackSequence: 0 };',
  'let refused = false; try { doc.addLayer(); } catch (e) { refused = e.name === "EditRefusedError"; }',
  'if (!refused) throw new Error("policy not enforced in /core");',
  'const ai = await import("pixiful/ai");',
  'const defs = [ai.pixelLab(), ai.openAi(), ai.gemini()];',
  'if (defs.map((d) => d.id).join() !== "pixellab,openai,gemini" || typeof ai.isAiError !== "function") throw new Error("pixiful/ai exports missing");',
  'const lab = await import("pixiful/ai/pixellab");',
  'if (typeof lab.createPixelLabProvider !== "function") throw new Error("pixiful/ai/pixellab exports missing");',
  'const sdk = await import("pixiful/ai/ai-sdk");',
  'if (typeof sdk.fromAiSdkImageModel !== "function") throw new Error("pixiful/ai/ai-sdk exports missing");',
  'const aiHttp = await import("pixiful/ai/http");',
  'if (["http", "poll", "fail", "sleep", "redact", "AiError", "isAiError"].some((k) => typeof aiHttp[k] !== "function")) throw new Error("pixiful/ai/http exports missing");',
  'if (typeof globalThis.customElements !== "undefined") throw new Error("AI entries touched the DOM");',
  'console.log("node import ok");',
].join(" ");
writeFileSync(join(work, "node-check.mjs"), nodeCheck);
cpSync(join(work, "node-check.mjs"), join(work, "examples", "vanilla-js", "node-check.mjs"));
run("node node-check.mjs", join(work, "examples", "vanilla-js"));

// Distribution guard: no shipped file (including the inlined GIF worker) may carry a sourceMappingURL comment.
const installed = join(work, "examples", "vanilla-js", "node_modules", "pixiful", "dist");
const withComment = readdirSync(installed, { recursive: true })
  .map(String)
  .filter((f) => /\.(js|mjs|css)$/.test(f) && readFileSync(join(installed, f), "utf8").includes("sourceMappingURL"));
if (withComment.length) throw new Error(`sourceMappingURL comments in the package: ${withComment.join(", ")}`);
console.log("no sourceMappingURL comments in the package");

// No-build static site: copy the *installed* package's files, proving the
// published tarball alone is enough. The host example's shared logic runs here too.
const staticDir = join(work, "examples", "static-site");
cpSync(join(repo, "examples", "static-site"), staticDir, { recursive: true });
cpSync(join(work, "examples", "vanilla-js", "node_modules", "pixiful", "dist"), join(staticDir, "vendor", "pixiful"), { recursive: true });
cpSync(join(repo, "examples", "host-controller", "src", "host-app.js"), join(staticDir, "host-app.js"));
cpSync(join(repo, "examples", "host-controller", "src", "host.css"), join(staticDir, "host.css"));

const roots = {
  "vanilla-js": join(work, "examples", "vanilla-js", "dist"),
  typescript: join(work, "examples", "typescript", "dist"),
  react: join(work, "examples", "react", "dist"),
  "host-controller": join(work, "examples", "host-controller", "dist"),
  "static-site": staticDir,
};
writeFileSync(join(work, "roots.json"), JSON.stringify(roots, null, 2));

let failed = false;
try {
  execSync("npx playwright test --config test/integration/playwright.config.ts", {
    cwd: repo,
    stdio: "inherit",
    env: { ...process.env, INTEGRATION_ROOTS: join(work, "roots.json") },
  });
} catch {
  failed = true;
}
if (!keep && !failed) rmSync(work, { recursive: true, force: true });
else console.log(`Kept ${work}`);
process.exit(failed ? 1 : 0);

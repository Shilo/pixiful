// npm runs `prepare` when Pixiful is installed from a git ref (for example
// `npm install github:Shilo/pixiful#main`) and before `npm pack`. Git refs on
// main carry no dist/, so build the library here. When dist/ is already
// present (a release tag, or a local build), skip: an explicit
// `npm run build:lib` is how to rebuild. PIXIFUL_FORCE_BUILD=1 forces a build.
import { execSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const outputs = ["dist/index.js", "dist/core.js", "dist/index.d.ts", "dist/core/index.d.ts", "dist/version.js", "dist/version.d.ts"];
const built = outputs.every((f) => existsSync(join(root, f)));

if (built && !process.env.PIXIFUL_FORCE_BUILD) {
  console.log("pixiful prepare: dist/ is present; skipping the library build.");
} else {
  console.log("pixiful prepare: building the library (dist/).");
  execSync("npm run build:lib", { cwd: root, stdio: "inherit" });
}

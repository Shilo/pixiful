import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import type { Plugin } from "vite";

const sha256 = (bytes: string | Uint8Array) => createHash("sha256").update(bytes).digest("hex");

export function writeOfflineWorker(directory: string): void {
  const root = resolve(directory);
  const worker = readFileSync(new URL("./pwa-worker.js", import.meta.url), "utf8");
  const files = readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((file) => file.isFile())
    .map((file) => relative(root, join(file.parentPath, file.name)).replaceAll("\\", "/"))
    .filter((file) => file !== "CNAME" && file !== "sw.js" && !file.endsWith(".map"))
    .sort();
  if (!files.includes("index.html")) throw new Error("The offline app needs index.html");
  const inventory = JSON.stringify(files.map((file) => [file, sha256(readFileSync(join(root, file)))]));
  const build = sha256(inventory + worker);
  writeFileSync(join(root, "sw.js"), `const BUILD = ${JSON.stringify(build)};\nconst FILES = ${inventory};\n${worker}`);
}

export function offlineApp(): Plugin {
  return {
    name: "pixiful-offline-app",
    apply: "build",
    writeBundle({ dir }) {
      if (!dir) throw new Error("The offline app needs a build directory");
      writeOfflineWorker(dir);
    },
  };
}

import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import type { Plugin } from "vite";

const sha256 = (bytes: string | Uint8Array) => createHash("sha256").update(bytes).digest("hex");

export interface OfflineWorkerOptions {
  /** The app version the worker reports, shown in the update notice ("Version 0.0.84 ready"). */
  version?: string;
  /** The worker's source; tests use it to stand in an older release's worker. */
  source?: string;
}

export function writeOfflineWorker(directory: string, { version = "dev", source }: OfflineWorkerOptions = {}): void {
  const root = resolve(directory);
  const worker = source ?? readFileSync(new URL("./pwa-worker.js", import.meta.url), "utf8");
  const files = readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((file) => file.isFile())
    .map((file) => relative(root, join(file.parentPath, file.name)).replaceAll("\\", "/"))
    // The installed app never loads the press artwork or social preview.
    .filter((file) => file !== "sw.js" && file !== "og.png" && !file.startsWith("brand/") && !file.endsWith(".map"))
    .sort();
  if (!files.includes("index.html")) throw new Error("The offline app needs index.html");
  const inventory = JSON.stringify(files.map((file) => [file, sha256(readFileSync(join(root, file)))]));
  const build = sha256(inventory + version + worker);
  writeFileSync(join(root, "sw.js"), `const BUILD = ${JSON.stringify(build)};\nconst VERSION = ${JSON.stringify(version)};\nconst FILES = ${inventory};\n${worker}`);
}

export function offlineApp(version: string): Plugin {
  return {
    name: "pixiful-offline-app",
    apply: "build",
    writeBundle({ dir }) {
      if (!dir) throw new Error("The offline app needs a build directory");
      writeOfflineWorker(dir, { version });
    },
  };
}

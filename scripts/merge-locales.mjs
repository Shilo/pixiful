// Temporary, for the localization work only: builds src/locales/en.json from src/locales/parts/*.json.
// Each part becomes one top-level group named after its file.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const dir = join(import.meta.dirname, "..", "src", "locales", "parts");
const out = {};
for (const file of readdirSync(dir).filter((f) => f.endsWith(".json")).sort()) {
  out[file.slice(0, -5)] = JSON.parse(readFileSync(join(dir, file), "utf8"));
}
writeFileSync(join(dir, "..", "en.json"), JSON.stringify(out, null, "\t") + "\n");
console.log(`en.json: ${Object.keys(out).length} groups`);

/**
 * Code without a language (the document, the tools, file formats, AI) names its messages by a plain
 * string, which the compiler cannot check (see `Keyed` in src/errors.ts). This suite reads the source
 * as text and checks that every key named there is a message of the English catalog, and that every
 * undo label written in the source has its `history.*` message.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import editorEn from "../../src/locales/en.json";
import aiEn from "../../src/locales/ai/en.json";
import { historyKey } from "../../src/ui/i18n.js";

const SRC = join(import.meta.dirname, "..", "..", "src");

/** Every TypeScript source file under src/, as [path relative to src/ with forward slashes, text]. */
const sources: [string, string][] = (readdirSync(SRC, { recursive: true }) as string[])
  .filter((file) => file.endsWith(".ts") && !file.endsWith(".d.ts"))
  .map((file) => [relative(SRC, join(SRC, file)).replaceAll("\\", "/"), readFileSync(join(SRC, file), "utf8")]);

/** Whether the catalog has this message: a text, or a plural group. */
const en = { ...editorEn, ...aiEn };

function hasMessage(key: string): boolean {
  let node: unknown = en;
  for (const part of key.split(".")) {
    if (!node || typeof node !== "object" || !Object.hasOwn(node, part)) return false;
    node = (node as Record<string, unknown>)[part];
  }
  return typeof node === "string" || (!!node && typeof node === "object" && Object.hasOwn(node, "other"));
}

/**
 * The arguments of the call whose opening parenthesis is at `open`, split at its own commas. Text in
 * quotes is skipped as a whole, so a comma or a parenthesis inside a message does not count.
 */
function callArguments(text: string, open: number): string[] {
  const args: string[] = [];
  let depth = 0;
  let start = open + 1;
  for (let i = open; i < text.length; i++) {
    const c = text[i]!;
    if (c === '"' || c === "'" || c === "`") {
      for (i++; i < text.length && text[i] !== c; i++) if (text[i] === "\\") i++;
    } else if (c === "(" || c === "[" || c === "{") depth++;
    else if (c === ")" || c === "]" || c === "}") {
      if (--depth === 0) {
        if (text.slice(start, i).trim()) args.push(text.slice(start, i).trim());
        return args;
      }
    } else if (c === "," && depth === 1) {
      args.push(text.slice(start, i).trim());
      start = i + 1;
    }
  }
  return args;
}

/** Every call of one of the named functions in a text: the function's name and the call's arguments. */
function calls(text: string, names: string): { name: string; args: string[] }[] {
  return [...text.matchAll(new RegExp(`\\b(${names})\\(`, "g"))].map((m) => ({ name: m[1]!, args: callArguments(text, m.index + m[0].length - 1) }));
}

const DOTTED = "[A-Za-z][A-Za-z0-9]*(?:\\.[A-Za-z][A-Za-z0-9]*)+";

/** The catalog keys a source text names, each with how it was written. */
function namedKeys(path: string, text: string): string[] {
  const keys: string[] = [];
  // keyed(value, "group.key", vars?). A key that is not written there (a variable, a table lookup) is found by the rules below.
  for (const { args } of calls(text, "keyed")) {
    const literal = new RegExp(`^"(${DOTTED})"$`).exec(args[1] ?? "");
    if (literal) keys.push(literal[1]!);
  }
  // { message, key: "group.key" }, and Object.assign(new Error(message), { key: "group.key" }).
  for (const m of text.matchAll(new RegExp(`\\bkey: "(${DOTTED})"`, "g"))) keys.push(m[1]!);
  // { label: "Outline", keys: { label: "group.key" } }
  for (const record of text.matchAll(/\bkeys: \{([^}]*)\}/g)) {
    for (const m of record[1]!.matchAll(new RegExp(`"(${DOTTED})"`, "g"))) keys.push(m[1]!);
  }
  // A table of keys, or a key passed to a helper such as fail(message, key): in code without a
  // language, any text that begins with one of its catalog groups is a key.
  if (/^(core|editor|io|host)\//.test(path)) {
    for (const m of text.matchAll(new RegExp(`"((?:refusal|notice|error|history)\\.[A-Za-z0-9.]+)"`, "g"))) keys.push(m[1]!);
  }
  return keys;
}

/** Functions that take an undo label, and the position of that argument. */
const LABEL_ARGUMENT: Record<string, number> = { structural: 0, lift: 0, batch: 0, setPalette: 1, beginEdit: 2, updateLayer: 2 };

/** A capitalized text in quotes: how an undo label is written. */
const capitalized = (code: string): string[] => [...code.matchAll(/"(\p{Lu}[^"]*)"/gu)].map((m) => m[1]!);

/** The undo labels a source text writes out. A label built at run time (a host's, an AI prompt) is not found, and shows as it is. */
function historyLabels(path: string, text: string): string[] {
  const labels: string[] = [];
  // doc.updateLayer(id, { locked: true }, "Lock layer"), also with a default (`label = "Edit palette"`) or a choice (`a ? "Hide layer" : "Show layer"`).
  for (const { name, args } of calls(text, Object.keys(LABEL_ARGUMENT).join("|"))) labels.push(...capitalized(args[LABEL_ARGUMENT[name]!] ?? ""));
  // { label: "Crop" }, `opts.label ?? "Move"` and `const label = { line: "Line", … }[kind]`. Only where
  // every label is an undo label: in the interface, `label:` also names menu rows and buttons.
  if (/^(core|editor|host)\//.test(path)) {
    for (const m of text.matchAll(/(?:\blabel: |[lL]abel \?\? |\bconst label = )([^\n]*)/g)) labels.push(...capitalized(m[1]!));
  }
  return labels;
}

/** The camelCase form of a label, as documented for `historyKey`: "Layer properties" is "layerProperties". */
const camelCase = (label: string): string =>
  label.replace(/[^\p{L}\p{N}]+/gu, " ").trim().split(" ").map((word, i) => (i ? word.charAt(0).toUpperCase() : word.charAt(0).toLowerCase()) + word.slice(1)).join("");

const allLabels = [...new Set(sources.flatMap(([path, text]) => historyLabels(path, text)))].sort();

describe("catalog keys named by code", () => {
  it("finds the keys and labels it is meant to check", () => {
    const text = 'throw keyed(new Error(`"${name}" is not (yet), an image.`), "error.notAnImage", { name });\nemit({ message: "No.", key: "notice.no" });\nconst d = { label: "Outline", keys: { label: "ai.outline" } };\nfail("Bad.", "error.bad");';
    expect(namedKeys("core/x.ts", text)).toEqual(["error.notAnImage", "notice.no", "ai.outline", "error.notAnImage", "notice.no", "error.bad"]);
    expect(historyLabels("ui/x.ts", 'doc.updateLayer(id, { visible: !on }, on ? "Hide layer" : "Show layer");\nitems.push({ label: "Not a step" });')).toEqual(["Hide layer", "Show layer"]);
    expect(historyLabels("core/x.ts", 'this.preflight({ label: "Merge down", origin: "user" });\nconst label = opts.label ?? "Move";')).toEqual(["Merge down", "Move"]);
    expect(sources.length).toBeGreaterThan(50);
    expect(allLabels.length).toBeGreaterThan(30);
  });

  it("only the AI tool's code names the AI tool's messages, which are fetched with it", () => {
    // Anything else may run before the tool has opened, when its catalog (src/locales/ai) is not there yet.
    const groups = Object.keys(aiEn).join("|");
    const named = new RegExp(`["'\`](?:${groups})\\.[\\w.]+["'\`]`, "g");
    const early = sources
      .filter(([path]) => !/^(ai|ui\/ai)\//.test(path))
      .flatMap(([path, text]) => [...text.matchAll(named)].map((m) => `${path}: ${m[0]}`));
    expect(early).toEqual([]);
  });

  it("every key is a message of the English catalogs", () => {
    const missing = sources.flatMap(([path, text]) => [...new Set(namedKeys(path, text))].filter((key) => !hasMessage(key)).map((key) => `${path}: ${key}`));
    expect(missing).toEqual([]);
  });

  it("every undo label in the source has its history message, with the label as its English text", () => {
    const history = en.history as Record<string, string>;
    expect(allLabels.filter((label) => history[camelCase(label)] !== label)).toEqual([]);
  });

  it("the editor looks an undo label up under that key", () => {
    expect(historyKey("Layer properties")).toBe("history.layerProperties");
    expect(allLabels.filter((label) => historyKey(label) !== `history.${camelCase(label)}`)).toEqual([]);
  });
});

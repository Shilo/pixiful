// Static inventory plus observed V8 function entries from --diagnostics. Run from repository root.
// Call names are syntactic hints, not statically resolved dispatch targets.
import { parseSync } from "rolldown/utils";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { SourceMap } from "node:module";
import { dirname, join, relative, resolve } from "node:path";

const directory = process.argv[2];
if (!directory) throw new Error("Pass the directory containing the survey profiles");
const slash = (file) => file.replaceAll("\\", "/");
const read = (f) => readFileSync(f, "utf8");
const files = ["src", "app", "scripts"].flatMap((dir) =>
  readdirSync(dir, { recursive: true })
    .filter((name) => /\.[cm]?[jt]s$/.test(name))
    .map((name) => slash(join(dir, name))),
);
files.push("vite.lib.config.ts", "vite.app.config.ts");
const entries = new Map(),
  references = new Map(),
  maps = new Map();

function name(node) {
  return node?.name ?? node?.property?.name ?? node?.value;
}

for (const file of files.sort()) {
  const source = read(file);
  const parsed = parseSync(file, source);
  if (parsed.errors.length) throw new Error(file + ": " + JSON.stringify(parsed.errors));
  const offsets = [0];
  for (const match of source.matchAll(/\n/g)) offsets.push(match.index + 1);
  const functions = [];
  const imports = new Set();
  const line = (start) => offsets.findLastIndex((n) => n <= start) + 1;
  const add = (node, label) => {
    const entry = {
      name: label,
      start: node.start,
      end: node.end,
      line: line(node.start),
      calls: new Set(),
      tasks: new Set(),
      samples: {},
    };
    functions.push(entry);
    return entry;
  };
  function walk(node, parent, fn) {
    if (!node || !node.type) return;
    if (node.type === "ImportDeclaration" || node.type === "ImportExpression" || node.type.startsWith("Export")) {
      if (node.source?.value) imports.add(node.source.value);
    }
    if (["ArrowFunctionExpression", "FunctionExpression", "FunctionDeclaration"].includes(node.type)) {
      // V8 points to the method name, before the FunctionExpression's opening parenthesis.
      fn = add(
        parent.type === "MethodDefinition" ? parent : node,
        name(node.id) ?? name(parent.key) ?? name(parent.id) ?? "<callback>",
      );
    }
    if (node.type === "CallExpression" || node.type === "NewExpression") {
      const key = name(node.callee);
      if (key) {
        fn.calls.add(key);
        if (!references.has(key)) references.set(key, new Set());
        references.get(key).add(file + ":" + fn.line);
      }
    }
    for (const child of Object.values(node)) {
      if (Array.isArray(child)) for (const item of child) walk(item, node, fn);
      else if (typeof child === "object") walk(child, node, fn);
    }
  }
  walk(parsed.program, null, add(parsed.program, "<module>"));
  entries.set(file, { functions, offsets, imports: [...imports] });
}

function bundle(file) {
  if (!maps.has(file)) {
    const code = read(file);
    const offsets = [0];
    for (const match of code.matchAll(/\n/g)) offsets.push(match.index + 1);
    maps.set(file, { offsets, map: new SourceMap(JSON.parse(read(file + ".map"))) });
  }
  return maps.get(file);
}

// Include resolved call edges separately. A property name alone cannot distinguish
// a DOM method from an editor method, and a signature can point to an interface.
const callers = new Map();
const platform = new Map();
const unresolved = [];
function addSite(index, key, site) {
  if (!index.has(key)) index.set(key, []);
  index.get(key).push(site);
}
// Optional TypeScript 6 path. The project uses TypeScript 7, without the old compiler API.
if (process.argv[3]) {
  const ts = createRequire(import.meta.url)(resolve(process.argv[3]));
  const config = ts.readConfigFile("tsconfig.json", ts.sys.readFile);
  const { options } = ts.parseJsonConfigFileContent(config.config, ts.sys, ".");
  const program = ts.createProgram(files, { ...options, allowJs: true, noEmit: true });
  const checker = program.getTypeChecker();
  for (const file of files) {
    const src = program.getSourceFile(file);
    function visit(node) {
      if (ts.isCallExpression(node) || ts.isNewExpression(node)) {
        const site = file + ":" + (src.getLineAndCharacterOfPosition(node.getStart()).line + 1);
        const declaration = checker.getResolvedSignature(node)?.declaration;
        if (declaration) {
          const target = declaration.getSourceFile();
          const path = slash(relative(".", target.fileName));
          if (entries.has(path)) {
            const key = path + ":" + (target.getLineAndCharacterOfPosition(declaration.getStart()).line + 1);
            addSite(callers, key, site);
          } else {
            // Include the declaring interface. Array.find and a host's find method
            // have very different costs even though the last token is the same.
            const group = program.isSourceFileDefaultLibrary(target)
              ? /lib\.(dom|webworker)/.test(path) ? "browser" : "JS"
              : "external";
            const owner = declaration.parent?.name?.getText(target);
            const member = declaration.name?.getText(target) ?? (ts.isNewExpression(node) ? "new" : "call");
            addSite(platform, [group, owner, member].filter(Boolean).join("."), site);
          }
        } else unresolved.push(site);
      }
      ts.forEachChild(node, visit);
    }
    visit(src);
  }
}
const unmapped = new Set();
function ownerAt(file, row, column) {
  const { map } = bundle(file);
  const pos = map.findEntry(row, column);
  if (!pos?.originalSource) return;
  const src = entries.get(slash(relative(".", resolve(dirname(file), pos.originalSource))));
  if (!src) return;
  const at = src.offsets[pos.originalLine] + pos.originalColumn;
  return src.functions.findLast((x) => x.start <= at && at < x.end);
}
for (const f of readdirSync(directory).filter((f) => f.endsWith(".profile.json"))) {
  const { params, coverage, profile } = JSON.parse(read(join(directory, f)));
  for (const script of coverage) {
    const file = new URL(script.url).pathname.slice(1);
    if (!/^dist(-app)?\/[^.]+\.js$/.test(file) || file.endsWith("/sw.js")) continue;
    if (!existsSync(file + ".map")) {
      unmapped.add(file);
      continue;
    }
    const { offsets } = bundle(file);
    for (const fn of script.functions) {
      const first = fn.ranges[0];
      if (!first.count || first.startOffset === 0) continue;
      const row = offsets.findLastIndex((n) => n <= first.startOffset);
      ownerAt(file, row, first.startOffset - offsets[row])?.tasks.add(params.task);
    }
  }
  for (const { callFrame, hitCount } of profile.nodes) {
    if (!hitCount || !callFrame.url.startsWith("http")) continue;
    const file = new URL(callFrame.url).pathname.slice(1);
    if (!maps.has(file)) continue;
    const owner = ownerAt(file, callFrame.lineNumber, callFrame.columnNumber);
    if (owner) owner.samples[params.task] = (owner.samples[params.task] ?? 0) + hitCount;
  }
}

let count = 0,
  seen = 0;
const graph = Object.fromEntries(
  [...entries].map(([file, { functions, imports }]) => [
    file,
    {
      imports,
      functions: functions.map(({ name, line, calls, tasks, samples }) => {
        if (name !== "<module>") {
          count++;
          if (tasks.size) seen++;
        }
        return { name, line, calls: [...calls], tasks: [...tasks].sort(), samples };
      }),
    },
  ]),
);
writeFileSync(
  join(directory, "inventory.json"),
  JSON.stringify(
    {
      graph,
      unmapped: [...unmapped],
      signatureCallers: Object.fromEntries(callers),
      platformCallers: Object.fromEntries(platform),
      unresolvedCalls: unresolved,
      possibleCallers: Object.fromEntries([...references].map(([k, v]) => [k, [...v]])),
    },
    null,
    1,
  ),
);
console.log({ files: files.length, functions: count, mappedEntries: seen });

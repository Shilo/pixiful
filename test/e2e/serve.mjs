// Tiny static server for e2e: the app under /pixiful/ (GitHub Pages
// project-site layout), the library under /lib/, examples under /examples/.
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize, resolve } from "node:path";

const port = Number(process.argv[2] ?? 4317);
const root = resolve(import.meta.dirname, "../..");
const mounts = [
  ["/pixiful/", join(root, "dist-app")],
  ["/lib/", join(root, "dist")],
  ["/examples/", join(root, "examples")],
];
const types = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png", ".ico": "image/x-icon", ".map": "application/json" };

createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://x");
  if (url.pathname === "/healthz") return res.end("ok");
  // The browser may request the origin's favicon from the blank health-check document.
  if (url.pathname === "/favicon.ico") return res.writeHead(204).end();
  for (const [prefix, dir] of mounts) {
    if (!url.pathname.startsWith(prefix)) continue;
    let file = normalize(join(dir, decodeURIComponent(url.pathname.slice(prefix.length))));
    if (!file.startsWith(dir)) break;
    try {
      if ((await stat(file)).isDirectory()) file = join(file, "index.html");
      const body = await readFile(file);
      res.writeHead(200, { "content-type": types[extname(file)] ?? "application/octet-stream" });
      return res.end(body);
    } catch {
      break;
    }
  }
  res.writeHead(404).end("not found");
}).listen(port, () => console.log(`e2e server on ${port}`));

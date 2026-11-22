// Serves each built example under its own sub-path (/<name>/), mimicking a
// GitHub Pages project site. Records every request so tests can assert lazy loading.
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize } from "node:path";

const port = Number(process.argv[2] ?? 4318);
const roots = JSON.parse(readFileSync(process.env.INTEGRATION_ROOTS, "utf8"));
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".json": "application/json", ".map": "application/json" };

createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://x");
  if (url.pathname === "/healthz") return res.end("ok");
  const [, name, ...rest] = url.pathname.split("/");
  const dir = roots[name];
  if (dir) {
    let file = normalize(join(dir, decodeURIComponent(rest.join("/"))));
    if (file.startsWith(dir)) {
      try {
        if ((await stat(file)).isDirectory()) file = join(file, "index.html");
        const body = await readFile(file);
        res.writeHead(200, { "content-type": types[extname(file)] ?? "application/octet-stream" });
        return res.end(body);
      } catch {
        /* fall through */
      }
    }
  }
  res.writeHead(404).end("not found");
}).listen(port);

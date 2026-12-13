import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

process.chdir(fileURLToPath(new URL("../app/public/", import.meta.url)));
const read = name => readFileSync(`brand/${name}.svg`, "utf8");
const svg = (w, h, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><title>Pixiful</title>
${body}
</svg>
`;
function place(source, x, y, scale) {
  const paths = source.slice(source.indexOf("</title>") + 8, source.lastIndexOf("</svg>")).trim();
  return `<g transform="translate(${x} ${y}) scale(${scale})">${paths}</g>`;
}
function png(source, file, opaque = false) {
  execFileSync("magick", ["-background", "none", "RSVG:-", "-depth", "8", "-strip",
    "-define", "png:compression-level=9", (opaque ? "PNG24:" : "PNG32:") + file], { input: source });
}
const ink = "#161618";
const mark = read("mark");
function tile(size, grid, radius = 0) {
  const offset = size / 2 - 8 * grid;
  return svg(size, size, `<rect width="${size}" height="${size}" rx="${radius}" fill="${ink}"/>` +
    place(mark, offset, offset, grid / 16));
}
writeFileSync("brand/icon.svg", tile(512, 24, 115));
png(read("icon"), "icons/icon-512.png");
png(tile(192, 9, 43), "icons/icon-192.png");
png(tile(512, 21), "icons/maskable-512.png");
png(tile(180, 9), "icons/apple-touch-icon.png");
png(svg(512, 512, place(mark.replaceAll(/fill="#[a-f0-9]{6}"/gi, 'fill="#000000"'), 88, 88, 336 / 256)),
  "icons/monochrome-512.png");

// Snap the tile and counter to whole pixels at the smallest browser size.
writeFileSync("favicon.svg", read("favicon"));
const sizes = [16, 32, 48];
for (const size of sizes) {
  png(svg(size, size, place(read("favicon-tile"), 0, 0, size / 16)), `brand/favicon-${size}.png`);
}
execFileSync("magick", [...sizes.map(size => `brand/favicon-${size}.png`), "favicon.ico"]);

// Only the decorative steps extend into the crop margin.
const corner = `<path fill="#193656" d="M0 0H280V56H224V112H168V168H112V224H56V280H0Z"/>
<path fill="#1762b9" d="M0 0H168V56H112V112H56V168H0Z"/>
<path fill="#529bff" d="M0 0H56V56H0Z"/><path fill="#ffb264" d="M168 168H224V224H168Z"/>`;
png(svg(1280, 640, `<rect width="1280" height="640" fill="${ink}"/>
${corner}<g transform="translate(1280 640) rotate(180)">${corner}</g>
${place(read("horizontal"), 308, 147, 1)}
<text font-family="Segoe UI" font-size="40" x="640" y="455" text-anchor="middle" fill="#e0e5ed">Full of pixels, not tools.</text>`), "og.png", true);

// Double-size transparent exports for layouts that cannot use SVG.
for (const [layout, height] of [["horizontal", 192], ["stacked", 536]]) {
  for (const suffix of ["", "-light"]) {
    const name = layout + suffix;
    const source = read(name).replace('width="664"', 'width="1328"')
      .replace(`height="${height}"`, `height="${height * 2}"`);
    png(source, `brand/${name}.png`);
  }
}

/** Loads only when a drop supplies a link instead of a local file. */
import { ImageLoadError, keyed } from "../errors.js";

function discordUrl(value: string): URL | null {
  try {
    const url = new URL(value.trim());
    const discord = url.host === "cdn.discordapp.com" || url.host === "media.discordapp.net";
    return discord && url.protocol === "https:" && !url.username && !url.password ? url : null;
  } catch {
    return null;
  }
}

export function droppedImageUrls(linksByType: ReadonlyMap<string, string>): URL[] {
  const urls = (values: string[]) => [...new Set(values.map(discordUrl).flatMap((url) => url ? [url.href] : []))].map((href) => new URL(href));
  // Discord and browsers can wrap the image in a link to a page. Read the image's src in
  // an inert template. Never append drag HTML to a live node or fetch its other resources.
  const get = (type: string) => linksByType.get(type) ?? "";
  const html = get("text/html");
  const links = urls(get("text/uri-list").split(/\r?\n/));
  if (html) {
    const template = document.createElement("template");
    template.innerHTML = html;
    const images = urls(Array.from(template.content.querySelectorAll("img[src]"), (img) => {
      const src = img.getAttribute("src")!;
      const preview = discordUrl(src);
      if (preview?.hostname !== "media.discordapp.net") return src;
      const anchor = discordUrl(img.closest("a[href]")?.getAttribute("href") ?? "");
      const original = [anchor, ...links].find((url) =>
        url?.hostname === "cdn.discordapp.com" && url.pathname === preview.pathname);
      return original?.href ?? src;
    }));
    if (images.length) return images;
  }
  if (links.length) return links;
  const download = get("DownloadURL").match(/^[^:]*:[^:]*:(.+)$/s);
  return urls(download ? [download[1]!] : get("text/plain").split(/\r?\n/));
}

export function hasDroppedImageLink(data: ReadonlyMap<string, string>): boolean {
  return !!(data.get("text/uri-list") || data.get("DownloadURL")
    || /<img\b/i.test(data.get("text/html") ?? "") || /^https?:\/\//i.test(data.get("text/plain")?.trim() ?? ""));
}

export function droppedImageName(url: URL): string {
  const name = url.pathname.split("/").at(-1) || "";
  try { return decodeURIComponent(name); } catch { return name; }
}

export async function fetchDroppedImage(url: URL, signal: AbortSignal, maxBytes: number): Promise<Blob> {
  const tooLarge = () => keyed(new ImageLoadError("This image is too large to open (over 256 MB)."), "error.image.tooLarge");
  const response = await fetch(url, { mode: "cors", credentials: "omit", redirect: "error", referrerPolicy: "no-referrer", signal });
  const type = response.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() ?? "";
  if (!response.ok || !response.body || (type && !type.startsWith("image/") && type !== "application/octet-stream")) {
    await response.body?.cancel();
    throw new ImageLoadError("Image download failed");
  }
  if (Number(response.headers.get("content-length")) > maxBytes) {
    await response.body.cancel();
    throw tooLarge();
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        throw tooLarge();
      }
      chunks.push(new Uint8Array(value));
    }
  } finally {
    reader.releaseLock();
  }
  return new Blob(chunks, { type });
}

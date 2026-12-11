/** Collect transfer data while the browser still gives the event access to it. */
const dropTypes = new Set(["files", "text/uri-list", "text/html", "downloadurl", "text/plain"]);

export function mayDropImage(transfer: DataTransfer | null): boolean {
  const types = transfer?.types.map((type) => type.toLowerCase()) ?? [];
  return !types.some((type) => type === "text/x-layer" || type === "text/x-frame")
    && types.some((type) => dropTypes.has(type));
}

export function transferFiles(transfer: DataTransfer | null): File[] {
  const files = Array.from(transfer?.files ?? []);
  if (files.length) return files;
  return Array.from(transfer?.items ?? []).flatMap((item) => {
    const file = item.kind === "file" ? item.getAsFile() : null;
    return file ? [file] : [];
  });
}

export function transferLinks(transfer: DataTransfer): ReadonlyMap<string, string> {
  return new Map(["text/html", "text/uri-list", "DownloadURL", "text/plain"].map((type) => [type, transfer.getData(type)]));
}

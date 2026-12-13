export declare function droppedImageUrls(linksByType: ReadonlyMap<string, string>): URL[];
export declare function hasDroppedImageLink(data: ReadonlyMap<string, string>): boolean;
export declare function droppedImageName(url: URL): string;
export declare function fetchDroppedImage(url: URL, signal: AbortSignal, maxBytes: number): Promise<Blob>;

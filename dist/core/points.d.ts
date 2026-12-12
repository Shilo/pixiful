/** Points of a Bresenham line as a flat array. */
export declare function linePoints(x0: number, y0: number, x1: number, y1: number): Array<[number, number]>;
/** Offsets covered by a brush of `size` pixels, centered on the pointer pixel. */
export declare function brushFootprint(size: number, shape: "square" | "round"): Array<[number, number]>;

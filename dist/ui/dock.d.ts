import { type Box, type FitRoom } from "./fit.js";
type Size = {
    width: number;
    height: number;
};
export type Dock = "top" | "bottom" | "left" | "right";
export type DockPreference = {
    edge: Dock;
    alignment: number;
    at?: number;
};
export declare function padded(box: Box, gap: number): Box;
/** Slide along one dock lane. Only obstacles that intersect the lane can affect its result. */
export declare function dock(room: FitRoom, { width, height }: Size, edge: Dock, alignment: number, at?: number): Box | null;
/** Try the panel's declared preferences in order, using the same collision rules on every edge. */
export declare function dockInOrder(room: FitRoom, size: Size, preferences: readonly DockPreference[]): Box | null;
/** Fit the visible part of a scrollable panel, keeping enough room for its controls. */
export declare function dockScrollable(room: FitRoom, preferred: Size, minimumHeight: number, alignment: number): {
    rect: Box;
    maxHeight: number;
} | null;
/** The height available to a vertically scrollable panel at its preferred origin. */
export declare function heightAt({ bounds, obstacles }: FitRoom, width: number, left: number, top: number): number;
export {};

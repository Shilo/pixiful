import { PixelDocument, type Layer } from "../core/index.js";
import type { MenuItem } from "./menu.js";
import { type KeyedRow } from "./keyed.js";
import type { Workspace } from "./workspace.js";
export declare function queueLayerReveal(ws: Workspace): void;
export declare function renderLayers(ws: Workspace): void;
/** One layer row: select (with thumbnail and name), visibility and lock. */
export declare function layerRow(ws: Workspace, layerId: string, structural: boolean, editable: boolean, rename: boolean): KeyedRow<Layer>;
/** A whole percent (0 to 100) as the editor's language writes it: "50%". */
export declare function percentText(ws: Workspace, percent: number | string): string;
export declare function updateOpacityReadout(ws: Workspace, range: HTMLInputElement, out: HTMLOutputElement): void;
export declare function canRenameLayers(ws: Workspace): boolean;
export declare function setLayerOpacity(ws: Workspace, doc: PixelDocument, id: string, value: string): void;
export declare function renameLayer(ws: Workspace, nameEl: HTMLElement, id: string): void;
export declare function layersPanelItems(ws: Workspace, overflowOnly?: boolean): MenuItem[];
export declare function toggleLayerVisible(ws: Workspace, layerId: string): void;
export declare function toggleLayerLocked(ws: Workspace, layerId: string): void;
export declare function openLayerMenu(ws: Workspace, anchor: HTMLElement): void;
export declare function renameActiveLayerFromMenu(ws: Workspace): void;
export declare function openOpacityDialog(ws: Workspace): void;
export declare function fitLayerPanelOnce(ws: Workspace): void;

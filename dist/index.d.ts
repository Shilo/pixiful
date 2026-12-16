/**
 * Public entry. Importing this module is side-effect free and small: it
 * holds the custom-element shell and helpers. The editor itself is fetched
 * on demand (dynamic import) when an editor is first shown.
 *
 * @example
 * import { editImage } from "pixiful";
 * const result = await editImage(blob);           // opens a full-screen editor
 * if (result) await upload(result.png);           // null when the user closed it
 */
import { PixelEditorElement } from "./element.js";
import type { ImageSource, PixelEditorOptions, SaveResult } from "./types.js";
export { PixelEditorElement };
/** Version stamped into the running Pixiful build. */
export declare const pixifulVersion: string;
/** One plain-text line with the loaded version and its source link, when available. */
export declare const pixifulVersionDetails: string;
export type { PixelEditorEventMap, SaveDetail } from "./element.js";
export type { ImageSource, PixelEditorOptions, SaveResult, ExportOptions, DocumentInfo, Theme, Chrome, Renderer, HostImageDownload, RecoveryEntry, RecoveryProvider, PersistReason } from "./types.js";
export { ImageLoadError, ProjectFormatError, MemoryBudgetError, EditRefusedError, keyed } from "./errors.js";
export type { Refusal, RefusalCode, Keyed } from "./errors.js";
export type { HostEditorController, HostEditorState, HostEditorEvent, HostEditorCommand, CommandResult, CommittedSnapshot, SaveAcknowledgement, SnapshotToken, SourceCelCopy, CelWrite, NewFrameCel, ClipPosition, CelAddress, ClientPoint, DocumentPoint, HostSessionInput, HostSessionMapping, HostLayerInput, HostFrameInput, HostCelInput, HostLayerInfo, HostFrameInfo, EditPolicy, EditProposal, Capabilities, ChangeSummary, DisplaySource, ParkedView, ViewportInteraction, Gesture, GestureContext, GestureCancelReason, PointerSample, PassiveOverlay, OverlayRenderContext, Clip, ClipOccurrence, HostTool, HostToolButton, HostChrome, HostChromeControl, HostChromeButton, HostChromeSelect, } from "./host/types.js";
export type { IconName } from "./ui/icons.js";
export type { AiRaster, AiMask, AiLimits, AiOptionInfo, AiActionInfo, AiModelInfo, AiRequest, AiOutputImage, AiCost, AiWarning, AiResult, AiProgress, AiCodec, AiRunContext, AiReadContext, AiEnhanceContext, AiEnhanceInfo, AiEnhanceResult, AiAccount, AiProvider, AiProviderDefinition, AiProviderDefinitionBase, AiKeyProviderDefinition, AiKeylessProviderDefinition, AiScope, AiCommit, AiKeyPersistence, AiStorage, AiProvenance, AiErrorCode, AiCoreRefusal, AiFailure, AiActivity, AiOptions, AiOptionsLoader, AiEditorOption, } from "./ai/types.js";
export type { ToolId, ToolAlias, EditorState, ToolOptions } from "./types.js";
export declare const DEFAULT_TAG = "pixiful-editor";
/**
 * Registers the custom element. Idempotent; call once before using the tag
 * in HTML. Pass a different tag name to avoid collisions.
 */
export declare function definePixelEditor(tagName?: string): typeof PixelEditorElement;
/**
 * Creates an editor inside `container` and resolves once it is ready.
 * The element fills the container; give the container a size.
 */
export declare function createPixelEditor(container: Element, options?: PixelEditorOptions): Promise<PixelEditorElement>;
/**
 * Opens a full-viewport editor over the page for one image and resolves with
 * the saved result, or `null` if the user closed without saving. The editor
 * is removed (and its memory released) when the promise settles.
 */
export declare function editImage(source?: ImageSource, options?: Omit<PixelEditorOptions, "onSave" | "onClose" | "image">): Promise<SaveResult | null>;

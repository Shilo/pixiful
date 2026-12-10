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
// The same two strings as src/version.ts, which stays a separate entry that loads nothing. They are
// repeated here (plain strings, so no identity to share) so that dist/index.js imports no other file:
// a cold mount then asks for the editor as soon as this file runs, one round trip sooner.
declare const __PIXIFUL_VERSION__: string;
declare const __PIXIFUL_COMMIT__: string | null;
/** Version stamped into the running Pixiful build. */
export const pixifulVersion: string = typeof __PIXIFUL_VERSION__ === "string" ? __PIXIFUL_VERSION__ : "dev";
const commit = typeof __PIXIFUL_COMMIT__ === "string" ? __PIXIFUL_COMMIT__.slice(0, 7) : null;
/** One plain-text line with the loaded version and its source link, when available. */
export const pixifulVersionDetails: string = `Pixiful ${pixifulVersion}${commit ? ` (https://github.com/Shilo/pixiful/commit/${commit})` : ""}`;
export type { PixelEditorEventMap, SaveDetail } from "./element.js";
export type { ImageSource, PixelEditorOptions, SaveResult, ExportOptions, DocumentInfo, Theme, Chrome, Renderer, HostImageDownload, RecoveryEntry, RecoveryProvider, PersistReason } from "./types.js";

export { ImageLoadError, ProjectFormatError, MemoryBudgetError, EditRefusedError, keyed } from "./errors.js";
export type { Refusal, RefusalCode, Keyed } from "./errors.js";
export type {
  HostEditorController, HostEditorState, HostEditorEvent, HostEditorCommand, CommandResult, CommittedSnapshot,
  SaveAcknowledgement, SnapshotToken, SourceCelCopy, CelWrite, NewFrameCel, ClipPosition, CelAddress, ClientPoint, DocumentPoint,
  HostSessionInput, HostSessionMapping, HostLayerInput, HostFrameInput, HostCelInput, HostLayerInfo, HostFrameInfo,
  EditPolicy, EditProposal, Capabilities, ChangeSummary, DisplaySource, ParkedView,
  ViewportInteraction, Gesture, GestureContext, GestureCancelReason, PointerSample, PassiveOverlay, OverlayRenderContext,
  Clip, ClipOccurrence, HostTool, HostToolButton, HostChrome, HostChromeControl, HostChromeButton, HostChromeSelect,
} from "./host/types.js";
export type { IconName } from "./ui/icons.js";
export type {
  AiRaster, AiMask, AiLimits, AiOptionInfo, AiActionInfo, AiModelInfo, AiRequest, AiOutputImage, AiCost, AiWarning, AiResult,
  AiProgress, AiCodec, AiRunContext, AiReadContext, AiEnhanceContext, AiEnhanceInfo, AiEnhanceResult, AiAccount, AiProvider, AiProviderDefinition, AiProviderDefinitionBase, AiKeyProviderDefinition, AiKeylessProviderDefinition, AiScope, AiCommit, AiKeyPersistence, AiStorage,
  AiProvenance, AiErrorCode, AiCoreRefusal, AiFailure, AiActivity, AiOptions, AiOptionsLoader, AiEditorOption,
} from "./ai/types.js";
export type { ToolId, ToolAlias, EditorState, ToolOptions } from "./types.js";

export const DEFAULT_TAG = "pixiful-editor";

/**
 * Registers the custom element. Idempotent; call once before using the tag
 * in HTML. Pass a different tag name to avoid collisions.
 */
export function definePixelEditor(tagName: string = DEFAULT_TAG): typeof PixelEditorElement {
  if (typeof customElements === "undefined") return PixelEditorElement;
  const existing = customElements.get(tagName);
  if (existing) {
    if (existing === PixelEditorElement || existing.prototype instanceof PixelEditorElement) return existing as typeof PixelEditorElement;
    throw new Error(`<${tagName}> is already defined by other code on this page. Register the editor under another name: definePixelEditor("my-editor").`);
  }
  // A subclass per tag lets one page register the element under several names.
  const ctor = tagName === DEFAULT_TAG ? PixelEditorElement : class extends PixelEditorElement {};
  customElements.define(tagName, ctor);
  return ctor;
}

/**
 * Creates an editor inside `container` and resolves once it is ready.
 * The element fills the container; give the container a size.
 */
export async function createPixelEditor(container: Element, options: PixelEditorOptions = {}): Promise<PixelEditorElement> {
  definePixelEditor();
  const el = document.createElement(DEFAULT_TAG) as PixelEditorElement;
  el.options = options;
  el.style.cssText += ";width:100%;height:100%";
  container.append(el);
  try {
    await el.ready;
  } catch (err) {
    el.remove();
    throw err;
  }
  return el;
}

/**
 * Opens a full-viewport editor over the page for one image and resolves with
 * the saved result, or `null` if the user closed without saving. The editor
 * is removed (and its memory released) when the promise settles.
 */
export function editImage(source?: ImageSource, options: Omit<PixelEditorOptions, "onSave" | "onClose" | "image"> = {}): Promise<SaveResult | null> {
  definePixelEditor();
  return new Promise((resolve, reject) => {
    const dialog = document.createElement("dialog");
    // Named by the document's title, else by the editor in its own language once it has loaded.
    const name = () => dialog.setAttribute("aria-label", options.title ?? (el.editorName || "Pixel editor"));
    // CSSOM (not a style attribute), so a strict style-src policy allows it.
    dialog.style.cssText = "position:fixed;inset:0;width:100vw;height:100dvh;max-width:none;max-height:none;margin:0;padding:0;border:0;background:transparent";
    let settled = false;
    const finish = (value: SaveResult | null) => {
      if (settled) return;
      settled = true;
      dialog.close();
      dialog.remove();
      resolve(value);
    };
    const el = document.createElement(DEFAULT_TAG) as PixelEditorElement;
    el.style.cssText = "width:100%;height:100%";
    el.options = {
      ...options,
      image: source,
      oneShot: true,
      onSave: (result) => {
        queueMicrotask(() => finish(result));
      },
      // The editor asks to save first when there are unsaved changes.
      onClose: () => finish(null),
    };
    dialog.addEventListener("cancel", (e) => {
      e.preventDefault();
      void el.requestClose();
    });
    name();
    el.addEventListener("localechange", name);
    dialog.append(el);
    document.body.append(dialog);
    dialog.showModal();
    el.ready.then(() => (name(), el.focus()), (e) => {
      if (settled) return;
      settled = true;
      dialog.close();
      dialog.remove();
      reject(e);
    });
  });
}

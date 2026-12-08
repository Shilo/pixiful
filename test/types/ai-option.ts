/**
 * Type test: the `ai` option's old `ready` hint is deprecated and ignored (the Generate tool shows whenever `ai` is
 * given, unless the person turns off Main menu › AI › Use AI). A host still passing it, in either form or from a
 * function typed `AiEditorOption` (PixelDoll's shape), still compiles, so a host that follows Pixiful's main branch
 * never breaks on it. Never run; `npm run typecheck` covers it.
 */
import type { AiEditorOption, AiProviderDefinition, PixelEditorOptions } from "../../src/index.js";

declare const provider: AiProviderDefinition;

// Both forms, as hosts write them.
export const objectForm: PixelEditorOptions = { ai: { providers: [provider] } };
export const loaderForm: PixelEditorOptions = { ai: { load: async () => ({ providers: [provider] }) } };

// Older hosts that still pass `ready`: accepted and ignored.
export const staleObject: PixelEditorOptions = { ai: { ready: true, providers: [provider] } };
export const staleLoader: PixelEditorOptions = { ai: { ready: false, load: async () => ({ providers: [provider] }) } };

export function hostOption(hasKey: boolean): AiEditorOption {
  return { ready: hasKey, load: async () => ({ providers: [provider] }) };
}

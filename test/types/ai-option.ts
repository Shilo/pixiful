/**
 * Type test: the `ai` option has no `ready` hint any more (the Generate tool shows whenever `ai` is
 * given, unless the person turns off Main menu › AI › Use AI). A host still passing `ready` in either
 * form, or from a function typed `AiEditorOption`, fails to compile rather than being silently ignored.
 * Never run; `npm run typecheck` covers it.
 */
import type { AiEditorOption, AiProviderDefinition, PixelEditorOptions } from "../../src/index.js";

declare const provider: AiProviderDefinition;

// Both forms, as hosts write them.
export const objectForm: PixelEditorOptions = { ai: { providers: [provider] } };
export const loaderForm: PixelEditorOptions = { ai: { load: async () => ({ providers: [provider] }) } };

export const staleObject: PixelEditorOptions = {
  // @ts-expect-error `ready` was removed: Generate shows by default.
  ai: { ready: true, providers: [provider] },
};

export const staleLoader: PixelEditorOptions = {
  // @ts-expect-error `ready` was removed: Generate shows by default.
  ai: { ready: false, load: async () => ({ providers: [provider] }) },
};

// PixelDoll's shape: a literal returned from a function typed with the option.
export function hostOption(hasKey: boolean): AiEditorOption {
  // @ts-expect-error `ready` was removed: Generate shows by default.
  return { ready: hasKey, load: async () => ({ providers: [provider] }) };
}

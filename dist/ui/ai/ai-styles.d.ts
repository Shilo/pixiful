/**
 * Adopts AI styles into this editor's shadow root (the main sheet by default; a lazy part brings
 * its own, adopted when it first loads); returns the function that removes them.
 */
export declare function adoptAiStyles(root: ShadowRoot, css?: string): () => void;

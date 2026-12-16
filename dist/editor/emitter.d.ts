/** Tiny typed event emitter. */
export declare class Emitter<Events extends Record<string, unknown>> {
    private map;
    on<K extends keyof Events>(type: K, fn: (payload: Events[K]) => void): () => void;
    off<K extends keyof Events>(type: K, fn: (payload: Events[K]) => void): void;
    emit<K extends keyof Events>(type: K, payload: Events[K]): void;
    clear(): void;
}

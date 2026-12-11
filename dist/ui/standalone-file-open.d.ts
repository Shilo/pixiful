/** Browser file launch entry point. Undefined means Open became unavailable before it could decide. */
export declare const standaloneFileOpen: WeakMap<HTMLElement, (read: () => Promise<File>, onOpened: (file: File) => void) => Promise<boolean | undefined>>;

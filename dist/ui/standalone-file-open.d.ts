/** Browser file launch entry point. Undefined means Open became unavailable before it could decide. */
export declare const standaloneFileOpen: WeakMap<HTMLElement, (read: () => Promise<File>, onOpened: (file: File) => void, latest: () => boolean) => Promise<boolean | "deferred" | undefined>>;
export interface Replacement {
    current(): boolean;
    settle(): (() => boolean) | undefined;
    prepareMount?(): Promise<void>;
    mount(): void;
}
export type StandaloneSaveFormat = "pixiful" | "aseprite";
interface SaveDestination {
    format: StandaloneSaveFormat;
    write(blob: Blob): Promise<void>;
}
/** Private standalone integration. Hosts keep their existing document and save APIs. */
export declare const standaloneRecovery: WeakMap<Element, {
    replace(transition: Replacement): Promise<boolean>;
    saveBlocked(): string | undefined;
    startSave(title: string): Promise<SaveDestination | Error>;
    saveFinished(): void;
    dialogsClosed(): void;
    supersedeLaunch(): void;
    nativeConfirmation(title: string): {
        heading: string;
        body: string;
        accept: string;
    };
}>;
export declare const standaloneWorkspace: WeakMap<HTMLElement, {
    recover(read: () => Promise<{
        project: Blob | string;
        title: string;
        dirty: boolean;
    }>, onOpened: () => void, prepareMount?: () => Promise<void>, unreadable?: () => Error): Promise<boolean>;
    committedDirty(): boolean;
    settleForUpdate(): (() => boolean) | undefined;
    dialogsOpen(): boolean;
    refreshRecovery(): void;
}>;
export {};

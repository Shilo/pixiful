/** Browser file launch entry point. Undefined means Open became unavailable before it could decide. */
export const standaloneFileOpen = new WeakMap<HTMLElement, (
  read: () => Promise<File>,
  onOpened: (file: File) => void,
) => Promise<boolean | undefined>>();

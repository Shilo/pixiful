declare const __PIXIFUL_VERSION__: string;

/** Version stamped into the running Pixiful build. */
export const pixifulVersion: string = typeof __PIXIFUL_VERSION__ === "string" ? __PIXIFUL_VERSION__ : "dev";

declare const __PIXIFUL_VERSION__: string;
declare const __PIXIFUL_COMMIT__: string | null;

/** Version stamped into the running Pixiful build. */
export const pixifulVersion: string = typeof __PIXIFUL_VERSION__ === "string" ? __PIXIFUL_VERSION__ : "dev";

const commit = typeof __PIXIFUL_COMMIT__ === "string" ? __PIXIFUL_COMMIT__.slice(0, 7) : null;

/** One plain-text line with the loaded version and its source link, when available. */
export const pixifulVersionDetails: string = `Pixiful ${pixifulVersion}${commit ? ` (https://github.com/Shilo/pixiful/commit/${commit})` : ""}`;

/**
 * Project file names and media types, with no other imports: the standalone app reads them at startup.
 */
/** The media type the installed app and save pickers register for project files. */
export declare const PROJECT_FILE_TYPE = "application/vnd.pixiful+json";
export declare const PROJECT_EXTENSION = ".pixiful";
/** Extensions of earlier project files, still opened. */
export declare const LEGACY_PROJECT_EXTENSIONS: readonly [".pxproj"];
/** A project file name, in the current or an earlier extension. */
export declare const PROJECT_FILE_NAME: RegExp;
/** The drawing title for an opened file: its name without a project, image or Aseprite extension. */
export declare const titleFromFileName: (name: string) => string;

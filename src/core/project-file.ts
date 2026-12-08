/**
 * Project file names and media types, with no other imports: the standalone app reads them at startup.
 */
/** The media type the installed app and save pickers register for project files. */
export const PROJECT_FILE_TYPE = "application/vnd.pixiful+json";
export const PROJECT_EXTENSION = ".pixiful";
/** Extensions of earlier project files, still opened. */
export const LEGACY_PROJECT_EXTENSIONS = [".pxproj"] as const;
/** A project file name, in the current or an earlier extension. */
export const PROJECT_FILE_NAME = /\.(pixiful|pxproj)$/i;
/** The drawing title for an opened file: its name without a project, image or Aseprite extension. */
export const titleFromFileName = (name: string): string => name.replace(/\.(pixiful|pxproj|json|png|gif|jpe?g|webp|aseprite|ase)$/i, "") || "Untitled";
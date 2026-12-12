/** Loaded by Workspace.controller(). Only hosts need the bridge and the controls they supply. */
import { styleHost } from "./host-styles.js";
import { HostController } from "../host/controller.js";
import * as HostTools from "./host-tools.js";
import * as FileIO from "./file-io.js";
import * as FramesPanel from "./frames-panel.js";
import * as Popovers from "./popovers.js";
import type { Workspace } from "./workspace.js";

export function createController(ws: Workspace): HostController {
  styleHost(ws);
  ws.hostUI = HostTools.hostUI;
  return new HostController({
    editor: ws.editor,
    viewport: ws.viewport,
    adoptDocument: (doc, title) => FileIO.adoptDocument(ws, doc, title),
    setTool: (t) => ws.setTool(t),
    undoAnnounced: () => ws.undoAnnounced(),
    redoAnnounced: () => ws.redoAnnounced(),
    togglePlay: () => FramesPanel.togglePlay(ws),
    stopPlay: () => FramesPanel.stopPlay(ws),
    get isPlaying() {
      return ws.playing !== 0;
    },
    historyOptions: () => ws.historyOptions,
    announce: (t) => ws.announce(t),
    setHostSaveControl: (c) => HostTools.setHostSaveControl(ws, c),
    setHostSaveState: (s, m) => HostTools.setHostSaveState(ws, s, m),
    setHostTools: (t) => HostTools.setHostTools(ws, t),
    setHostChrome: (chrome, matchesTool) => HostTools.setHostChrome(ws, chrome, matchesTool),
    dismissTransient: () => Popovers.dismissTransient(ws),
    reservedKey: HostTools.reservedKey,
  });
}

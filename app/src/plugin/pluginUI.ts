import { NO_AUDIO_UI, PlatformUI } from "../platform/PlatformUI"
import type { BridgeConnection } from "./nativeBridge"

/**
 * The plugin editor's UI slots: no instrument picker, SoundFont settings or
 * audio render, and no MIDI settings tab — the host routes the plugin's MIDI
 * and drives its clock, and there is no Web MIDI to set up. Where native
 * doesn't advertise "transportCommands" (the VST3 shell never does: a
 * plug-in can't start the DAW, EditorBridge.cpp rejects them), the transport
 * is the host's: shown, never pressed, with a panic in Stop's place (#451).
 */
export const pluginUI = (
  connection: Pick<BridgeConnection, "has">,
): PlatformUI => ({
  ...NO_AUDIO_UI,
  settingsTabs: NO_AUDIO_UI.settingsTabs.filter((tab) => tab !== "midi"),
  hostTransport: !connection.has("transportCommands"),
})

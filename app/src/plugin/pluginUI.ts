import { createElement } from "react"
import { NO_AUDIO_UI, PlatformUI } from "../platform/PlatformUI"
import { LinkedVoices } from "./LinkedVoices"
import type { BridgeConnection } from "./nativeBridge"
import type { VoiceOutputsStore } from "./VoiceOutputsStore"

/**
 * The plugin editor's UI slots: no instrument picker, SoundFont settings or
 * audio render, and no MIDI settings tab — the host routes the plugin's MIDI
 * and drives its clock, and there is no Web MIDI to set up. Where native
 * doesn't advertise "transportCommands" (the VST3 shell never does: a
 * plug-in can't start the DAW, EditorBridge.cpp rejects them), the transport
 * is the host's: shown, never pressed, with a panic in Stop's place (#451).
 * With `voiceOutputs` (#464), the transport bar shows a main's linked voices.
 */
export const pluginUI = (
  connection: Pick<BridgeConnection, "has">,
  voiceOutputs?: VoiceOutputsStore,
): PlatformUI => ({
  ...NO_AUDIO_UI,
  settingsTabs: NO_AUDIO_UI.settingsTabs.filter((tab) => tab !== "midi"),
  hostTransport: !connection.has("transportCommands"),
  HostOutputs:
    voiceOutputs !== undefined && connection.has("voiceOutputs")
      ? () => createElement(LinkedVoices, { store: voiceOutputs })
      : null,
})

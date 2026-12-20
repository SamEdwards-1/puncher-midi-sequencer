import { createElement } from "react"
import { NO_AUDIO_UI, PlatformUI } from "../platform/PlatformUI"
import { AuditionSettings } from "./AuditionSettings"
import type { BridgePlayer } from "./BridgePlayer"
import type { CCBindingsStore } from "./CCBindingsStore"
import { HostMIDISettings } from "./HostMIDISettings"
import type { BridgeConnection } from "./nativeBridge"
import { PluginInstrumentField } from "./PluginInstrumentField"
import { voicePortChoices } from "./useVoicePortChoices"
import type { VoicePortsStore } from "./VoicePortsStore"

/**
 * The plugin editor's UI slots: no SoundFont settings or audio render, and
 * a MIDI settings tab about the host track's input (#470) and, where native
 * has them, each voice's own MIDI port (#516) — the host routes the rest of
 * the plugin's MIDI and drives its clock, and there is no Web MIDI to set
 * up. Where native takes audition
 * sound (#466), each voice's instrument picker is back (the built-in sound
 * plays it for auditions) and Settings → General has the auditions'
 * setting. Where native doesn't advertise "transportCommands" (the VST3
 * shell never does: a plug-in can't start the DAW, EditorBridge.cpp rejects
 * them), the transport is the host's: shown, never pressed, with a panic in
 * Stop's place (#451); with "ownPlay" (#473) Play and Stop come back
 * while the host is stopped, running the sequence on native's own clock.
 */
export const pluginUI = (
  connection: Pick<BridgeConnection, "has">,
  player?: BridgePlayer,
  voicePorts?: VoicePortsStore,
  ccBindings?: CCBindingsStore,
): PlatformUI => ({
  ...NO_AUDIO_UI,
  ...(connection.has("auditionAudio") && player !== undefined
    ? {
        InstrumentField: PluginInstrumentField,
        AuditionSettings: () => createElement(AuditionSettings, { player }),
      }
    : {}),
  // a voice's port from its own strip (#572), where native has the ports
  useVoicePorts:
    voicePorts !== undefined && connection.has("voicePorts")
      ? voicePortChoices(voicePorts)
      : null,
  MIDISettings: () =>
    createElement(HostMIDISettings, {
      voicePorts: connection.has("voicePorts") ? voicePorts : undefined,
      // #570: the bindings the controls' "Bind to CC" made
      ccBindings: connection.has("ccBindings") ? ccBindings : undefined,
    }),
  hostTransport: !connection.has("transportCommands"),
  ownPlay: connection.has("ownPlay"),
  // BridgePlayer.previewStep sounds the patch it is handed (#484)
  progressionAudition: true,
})

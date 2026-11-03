import { createElement } from "react"
import { NO_AUDIO_UI, PlatformUI } from "../platform/PlatformUI"
import { AuditionSettings } from "./AuditionSettings"
import type { BridgePlayer } from "./BridgePlayer"
import { HostMIDISettings } from "./HostMIDISettings"
import { LinkedVoices } from "./LinkedVoices"
import type { BridgeConnection } from "./nativeBridge"
import { PluginInstrumentField } from "./PluginInstrumentField"
import type { VoiceOutputsStore } from "./VoiceOutputsStore"

/**
 * The plugin editor's UI slots: no SoundFont settings or audio render, and
 * a MIDI settings tab that is only about the host track's input (#470) —
 * the host routes the plugin's MIDI and drives its clock, and there is no
 * Web MIDI to set up. Where native takes audition
 * sound (#466), each voice's instrument picker is back (the built-in sound
 * plays it for auditions) and Settings → General has the auditions'
 * setting. Where native doesn't advertise "transportCommands" (the VST3
 * shell never does: a plug-in can't start the DAW, EditorBridge.cpp rejects
 * them), the transport is the host's: shown, never pressed, with a panic in
 * Stop's place (#451); with "ownPlay" (#473) Play and Stop come back
 * while the host is stopped, running the sequence on native's own clock.
 * With `voiceOutputs` (#464), the transport bar shows a main's linked voices.
 */
export const pluginUI = (
  connection: Pick<BridgeConnection, "has">,
  voiceOutputs?: VoiceOutputsStore,
  player?: BridgePlayer,
): PlatformUI => ({
  ...NO_AUDIO_UI,
  ...(connection.has("auditionAudio") && player !== undefined
    ? {
        InstrumentField: PluginInstrumentField,
        AuditionSettings: () => createElement(AuditionSettings, { player }),
      }
    : {}),
  MIDISettings: HostMIDISettings,
  hostTransport: !connection.has("transportCommands"),
  ownPlay: connection.has("ownPlay"),
  HostOutputs:
    voiceOutputs !== undefined && connection.has("voiceOutputs")
      ? () => createElement(LinkedVoices, { store: voiceOutputs })
      : null,
})

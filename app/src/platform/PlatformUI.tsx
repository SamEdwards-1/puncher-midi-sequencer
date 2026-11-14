/**
 * The UI a platform adds to the shared editor: slots the shared components
 * render when filled. The browser fills them from platform/browserUI.tsx;
 * the plugin editor leaves them empty, so the synth, SoundFont and audio
 * export UI never enters its module graph (a lazy import still would — its
 * chunk is emitted). Hiding controls behind a flag is not enough: the plugin
 * bundle check (app/scripts/pluginBundleCheck.ts) rejects the modules.
 *
 * Guard: never give the context a default that imports browser UI — every
 * shared component reads this, so the default would pull it into the plugin.
 */
import { VoiceIndex } from "@midiseq/core"
import { createContext, FC, useCallback, useContext } from "react"
import { instrumentName } from "../localize/instrument"
import { useFormat, useLocalization } from "../localize/useLocalization"
import { SETTINGS_TABS, SettingsTab } from "../stores/SettingsTabStore"

export interface InstrumentFieldProps {
  voiceIndex: VoiceIndex
  layout: "strip" | "panel" | "sheet"
}

/**
 * Where each voice's MIDI out port is chosen from, as a platform has them
 * (#572): the browser's Web MIDI outputs (the setting of Settings → MIDI)
 * or the plug-in's voice ports (#516). `chosen` is by voice, null for none.
 */
export interface VoicePortChoices {
  readonly chosen: readonly (string | null)[]
  /** every port that can be chosen, a saved one that is gone too (`label`) */
  readonly ports: readonly { name: string; label: string }[]
  choose(voice: VoiceIndex, port: string | null): void
  /** reads the computer's ports again, as the choices open */
  refresh?(): void
}

export interface PlatformUI {
  /**
   * A hook giving the voices' port choices, or null where a voice has no
   * port of its own to choose (the plug-in without #516). A hook, not a
   * component, so the shared field stays the same in both and imports
   * neither the browser's MIDI router nor the plug-in's store.
   */
  readonly useVoicePorts: (() => VoicePortChoices) | null
  /** the voice's GM instrument picker and synth mute */
  readonly InstrumentField: FC<InstrumentFieldProps> | null
  /** Settings → SoundFont */
  readonly SoundFontSettings: FC | null
  /** File → Render Audio */
  readonly RenderAudioDialog: FC<{ onClose: () => void }> | null
  /** the settings dialog's tabs, in order */
  readonly settingsTabs: readonly SettingsTab[]
  /**
   * Whether a voice is named by its General MIDI instrument ("Violin"), which
   * only means something where the built-in synth plays it; otherwise by its
   * MIDI channel ("ch 1").
   */
  readonly instrumentLabels: boolean
  /**
   * Whether playback follows a host's transport the editor can't start (a
   * VST3 plug-in can't press the DAW's Play; native rejects transport
   * commands, #451): the transport bar then shows the host's state, read
   * only, in place of Play and Pause, with All notes off in Stop's place.
   */
  readonly hostTransport: boolean
  /**
   * With `hostTransport`: Play and Stop run the sequence on native's own
   * clock while the host is stopped (#473, capability "ownPlay"), shown
   * beside the host's state and off while the host plays or record is armed.
   */
  readonly ownPlay: boolean
  /**
   * Whether the chord progression dialog can sound a progression before it
   * is inserted (#481): the player sounds the patch the insert would make,
   * handed to previewStep. On in the browser and the plug-in (#484: its
   * BridgePlayer sends native that patch's events); off by default, for a
   * platform whose player can't hear a patch it doesn't hold.
   */
  readonly progressionAudition: boolean
  /** Settings → General: how the plug-in's step auditions sound (#466) */
  readonly AuditionSettings: FC | null
  /**
   * Settings → MIDI in place of the Web MIDI one (#470): the plug-in's input
   * is the host track's, so it has no ports, outputs or clock to set up.
   * Null is the browser's own MIDISettings.
   */
  readonly MIDISettings: FC | null
}

/** No audio UI: what the plugin editor shows, and the context's default. */
export const NO_AUDIO_UI: PlatformUI = {
  useVoicePorts: null,
  InstrumentField: null,
  SoundFontSettings: null,
  RenderAudioDialog: null,
  settingsTabs: SETTINGS_TABS.filter((tab) => tab !== "soundfont"),
  instrumentLabels: false,
  hostTransport: false,
  ownPlay: false,
  progressionAudition: false,
  AuditionSettings: null,
  MIDISettings: null,
}

export const PlatformUIContext = createContext<PlatformUI>(NO_AUDIO_UI)
export const usePlatformUI = () => useContext(PlatformUIContext)

/**
 * A voice's name: its instrument, or without instrument names (the plug-in,
 * #468) "Voice N" by its place in the patch. That is a whole name where the
 * instrument is only the part after "Voice N" (sequencer-voice-name), so a
 * caller that adds "Voice N" itself must skip it when `instrumentLabels` is
 * false. Not the MIDI channel: that is sequencer-channel-short, which the
 * MIDI import and export keep.
 */
export const useVoiceLabel = () => {
  const { instrumentLabels } = usePlatformUI()
  const localized = useLocalization()
  const format = useFormat()
  return useCallback(
    (voice: { program: number }, index: number) =>
      instrumentLabels
        ? instrumentName(localized, voice.program)
        : format("sequencer-voice-number", { voice: index + 1 }),
    [instrumentLabels, localized, format],
  )
}

/**
 * The browser app's UI slots: the built-in synth's instrument picker, its
 * SoundFont settings and audio render. Imported only by the browser's App
 * (components/App/App.tsx); the plugin editor must never import this module.
 */
import { lazy } from "react"
import { SoundFontSettings } from "../components/Settings/SoundFontSettings"
import { InstrumentField } from "../components/VoiceLanes/InstrumentField"
import { useBrowserVoicePorts } from "../components/VoiceLanes/useBrowserVoicePorts"
import { SETTINGS_TABS } from "../stores/SettingsTabStore"
import { PlatformUI } from "./PlatformUI"

// SoundFontSettings is imported eagerly, not lazily: the tab must show its
// fonts on the click that opens it, as it did inside the (lazy) settings
// dialog. A lazy slot here renders an empty panel first (a few kB of
// first-download code is the price).

// opened from the menu, so loaded the first time it is rather than with the
// page
const RenderAudioDialog = lazy(() =>
  import("../components/FileMenu/RenderAudioDialog").then(
    ({ RenderAudioDialog }) => ({ default: RenderAudioDialog }),
  ),
)

export const BROWSER_UI: PlatformUI = {
  useVoicePorts: useBrowserVoicePorts,
  InstrumentField,
  SoundFontSettings,
  RenderAudioDialog,
  settingsTabs: SETTINGS_TABS,
  instrumentLabels: true,
  hostTransport: false,
  ownPlay: false,
  progressionAudition: true,
  AuditionSettings: null,
  MIDISettings: null,
}

/**
 * The browser app's UI slots: the built-in synth's instrument picker, its
 * SoundFont settings and audio render. Imported only by the browser's App
 * (components/App/App.tsx); the plugin editor must never import this module.
 */
import { lazy } from "react"
import { InstrumentField } from "../components/VoiceLanes/InstrumentField"
import { SETTINGS_TABS } from "../stores/SettingsTabStore"
import { PlatformUI } from "./PlatformUI"

// with the settings dialog it sits in, loaded when first shown, as the
// dialog itself is (TopBar)
const SoundFontSettings = lazy(() =>
  import("../components/Settings/SoundFontSettings").then(
    ({ SoundFontSettings }) => ({ default: SoundFontSettings }),
  ),
)

// opened from the menu, so loaded the first time it is rather than with the
// page
const RenderAudioDialog = lazy(() =>
  import("../components/FileMenu/RenderAudioDialog").then(
    ({ RenderAudioDialog }) => ({ default: RenderAudioDialog }),
  ),
)

export const BROWSER_UI: PlatformUI = {
  InstrumentField,
  SoundFontSettings,
  RenderAudioDialog,
  settingsTabs: SETTINGS_TABS,
  instrumentLabels: true,
}

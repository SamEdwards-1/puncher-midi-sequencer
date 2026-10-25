import { useAudio } from "./useAudio"
import { useMobxGetter } from "./useMobxSelector"

// How audio is rendered, a setting of this machine: see
// AudioExportSettingsStore.
export function useAudioExportSettings() {
  const { audioExportSettings } = useAudio()
  return {
    settings: useMobxGetter(audioExportSettings, "settings"),
    set: audioExportSettings.set,
  }
}

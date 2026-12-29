import type { AudioServices } from "../platform/Platform"
import { useStores } from "./useStores"

/**
 * The built-in synth's services, for the audio UI that only the browser
 * mounts (SoundFont settings, Render Audio). The plugin has none and never
 * mounts that UI, so reaching here without them is a composition bug.
 */
export const useAudio = (): AudioServices => {
  const { audio } = useStores()
  if (audio === null) {
    throw new Error("Audio UI mounted on a platform without audio services")
  }
  return audio
}

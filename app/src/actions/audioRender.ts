/**
 * Audio render to a WAV or MP3 file through the built-in synth's SoundFont.
 * Browser only: kept out of actions/file.ts so the plugin editor, which
 * shares that module, never pulls the audio renderer into its bundle (see
 * platform/Platform.ts). Reached only through the browser's
 * RenderAudioDialog slot (platform/browserUI.tsx).
 */
import { useCallback } from "react"
import type { AudioRenderProgress } from "../audio/audioExport"
import { useAudio } from "../hooks/useAudio"
import { useStores } from "../hooks/useStores"
import { AudioRenderCancelled, AudioRenderJob } from "../services/AudioRenderer"
import { track } from "../services/analytics"
import { MP3_FILE, WAV_FILE } from "../services/FileService"
import { attempt, freshSeed } from "./file"

/**
 * Where a render is: fetching its SoundFont, then finding its level and
 * playing it into its file, then keeping the file.
 */
export type AudioRenderStatus =
  | { phase: "loading" }
  | AudioRenderProgress
  | { phase: "saving" }

/**
 * The sequence rendered to an audio file through the built-in sound's
 * SoundFont, with the audio export settings, on a thread of its own. Where
 * it goes is asked first, while the click that started it still lets a
 * picker open; the file named `name` is then written a piece at a time as
 * it is made, and kept once it is all written. Chance is rolled afresh and
 * accents move velocities as they do when playing, and the CCs driving
 * settings reach the synth if they reach the outputs. `done` is the name
 * written, or null if nothing was — the picker dismissed, the render
 * cancelled, or a failure, which says why — leaving the file as it was.
 */
export function useAudioRender() {
  const { sequencerStore, fileService, midiDeviceStore, playbackSettings } =
    useStores()
  const { soundFonts, audioRenderer, audioExportSettings } = useAudio()

  return useCallback(
    (name: string, onStatus: (status: AudioRenderStatus) => void) => {
      let cancelled = false
      let job: AudioRenderJob | null = null
      const done = (async () => {
        const patch = sequencerStore.patch
        const { settings } = audioExportSettings
        const kind = settings.format === "mp3" ? MP3_FILE : WAV_FILE
        const file = await attempt("save the audio", () =>
          fileService.streamCopyLater(`${name}${kind.extension}`, kind),
        )
        if (file === null || cancelled) {
          return null
        }
        const written = await (async () => {
          onStatus({ phase: "loading" })
          // a copy of its own, since the render takes it
          const soundFont = await attempt("load the SoundFont", () =>
            soundFonts.bytes(soundFonts.selectedId),
          )
          if (soundFont === null || cancelled) {
            return null
          }
          job = audioRenderer(
            {
              patch,
              soundFont,
              settings,
              seed: freshSeed(),
              accentAmount: playbackSettings.accentAmount,
              modulationCCs: midiDeviceStore.sendModulationCCs,
            },
            onStatus,
            (bytes) => file.write(bytes),
          )
          const { result } = job
          return attempt("render the audio", async () => {
            try {
              await result
              return true
            } catch (error) {
              if (error instanceof AudioRenderCancelled) {
                return null
              }
              throw error
            }
          })
        })()
        if (written === null) {
          // what was written of it goes, leaving the file as it was
          await file.abort().catch(() => {})
          return null
        }
        onStatus({ phase: "saving" })
        const kept = await attempt("save the audio", () => file.close())
        if (kept !== null) {
          track("audio_export", { format: settings.format })
        }
        return kept
      })()
      return {
        done,
        cancel: () => {
          cancelled = true
          job?.cancel()
        },
      }
    },
    [
      sequencerStore,
      fileService,
      soundFonts,
      audioExportSettings,
      audioRenderer,
      midiDeviceStore,
      playbackSettings,
    ],
  )
}

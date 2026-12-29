/**
 * The browser app's platform: the SequencerPlayer on its workers, Web MIDI,
 * the browser autosave, and the built-in synth with its SoundFonts and audio
 * render. The only module that composes these for the store; the plugin
 * editor must never import it (its bundle check fails if it does).
 */
import { AudioRenderer, workerAudioRenderer } from "../services/AudioRenderer"
import { AutoSaveService } from "../services/AutoSaveService"
import { FileService } from "../services/FileService"
import { SequencerPlayer } from "../services/SequencerPlayer"
import { Ticker } from "../services/Ticker"
import { AudioExportSettingsStore } from "../stores/AudioExportSettingsStore"
import { RequestMIDIAccess } from "../stores/MIDIDeviceStore"
import { RecentFilesStore } from "../stores/RecentFilesStore"
import { SoundFontStore } from "../stores/SoundFontStore"
import { SynthStore } from "../stores/SynthStore"
import { AppPlatform, AudioServices } from "./Platform"

/**
 * What can be handed in rather than made. Whatever is handed in belongs to
 * whoever made it, and outlives the root store: disposing the store only
 * undoes what the store itself did with it, such as starting the autosave,
 * and never disposes it. What the store makes, it disposes.
 */
export interface BrowserPlatformOptions {
  requestMIDIAccess?: RequestMIDIAccess | null
  storage?: Storage | null
  ticker?: Ticker
  now?: () => number
  fileService?: FileService
  recentFiles?: RecentFilesStore
  synthStore?: SynthStore
  soundFonts?: SoundFontStore
  autoSave?: AutoSaveService
  audioRenderer?: AudioRenderer
}

export const createBrowserPlatform = (
  options: BrowserPlatformOptions = {},
): AppPlatform => ({
  kind: "browser",
  now: options.now,
  createPlayer: ({ patch, outputRouter, stepWork }) =>
    new SequencerPlayer(patch, outputRouter, {
      ticker: options.ticker,
      now: options.now,
      prepareStepEvents: (patch, step, accentAmount) =>
        stepWork.prepareEvents(patch, step, accentAmount),
    }),
  midi: {
    requestAccess: options.requestMIDIAccess,
    queryPermission: undefined,
    builtInOutput: true,
    connectOnStart: true,
  },
  fileService: options.fileService ?? new FileService(),
  recentFiles: options.recentFiles ?? new RecentFilesStore(),
  storage: options.storage,
  createAutoSave: ({ sequencerStore }) =>
    options.autoSave ??
    new AutoSaveService(
      () => sequencerStore.patch,
      () => sequencerStore.isSaved,
      options.storage,
    ),
  createAudio: () => createBrowserAudio(options),
})

const createBrowserAudio = (options: BrowserPlatformOptions): AudioServices => {
  const ownsSynthStore = options.synthStore === undefined
  const synthStore = options.synthStore ?? new SynthStore()
  const soundFonts =
    options.soundFonts ?? new SoundFontStore(undefined, options.storage)
  let stopResumeOnGesture: (() => void) | null = null
  return {
    synthStore,
    soundFonts,
    audioRenderer: options.audioRenderer ?? workerAudioRenderer,
    audioExportSettings: new AudioExportSettingsStore(options.storage),
    init() {
      void soundFonts.init()
      stopResumeOnGesture?.()
      stopResumeOnGesture = synthStore.resumeOnGesture(window)
    },
    dispose() {
      stopResumeOnGesture?.()
      stopResumeOnGesture = null
      if (ownsSynthStore) synthStore.dispose()
    },
  }
}

/**
 * The browser app's store: AppStore composed over the browser platform
 * (SequencerPlayer, Web MIDI, autosave, built-in synth and SoundFonts). Its
 * audio members are narrowed to non-null here, so browser code and tests
 * read them directly. The plugin editor never imports this module — it
 * composes AppStore over the native bridge instead (plugin/).
 */
import {
  BrowserPlatformOptions,
  createBrowserPlatform,
} from "../platform/browser"
import { AudioServices } from "../platform/Platform"
import { AudioRenderer } from "../services/AudioRenderer"
import { AutoSaveService } from "../services/AutoSaveService"
import { SequencerPlayer } from "../services/SequencerPlayer"
import { AppStore, AppStoreOptions } from "./AppStore"
import { SoundFontStore } from "./SoundFontStore"
import { SynthStore } from "./SynthStore"

export interface RootStoreOptions
  extends BrowserPlatformOptions,
    AppStoreOptions {}

export default class RootStore extends AppStore {
  declare readonly player: SequencerPlayer
  declare readonly audio: AudioServices
  declare readonly synthStore: SynthStore
  declare readonly soundFonts: SoundFontStore
  declare readonly audioRenderer: AudioRenderer
  declare readonly autoSave: AutoSaveService

  get audioExportSettings() {
    return this.audio.audioExportSettings
  }

  constructor(options: RootStoreOptions = {}) {
    super(createBrowserPlatform(options), options)
  }
}

/**
 * The app's core store, composed over a platform (see platform/Platform.ts):
 * the patch and its history, the editing services, and whatever the platform
 * supplies for playback, MIDI, files, persistence and audio.
 *
 * Invariant: no value import of a browser-only implementation
 * (SequencerPlayer, SynthStore, SoundFontStore, AudioRenderer,
 * AutoSaveService) — the plugin editor bundles this module, and its bundle
 * check rejects them. The browser composition is RootStore (./RootStore.ts);
 * the plugin's is plugin/createPluginStore.ts.
 */
import { withPatchName } from "@midiseq/core"
import type {
  AppPlatform,
  AudioServices,
  PlatformKind,
  Player,
  ThemeSource,
} from "../platform/Platform"
import type { AudioRenderer } from "../services/AudioRenderer"
import type { AutoSaveService } from "../services/AutoSaveService"
import type { FileService } from "../services/FileService"
import { MIDIInput } from "../services/MIDIInput"
import { MIDIRecorder } from "../services/MIDIRecorder"
import { MIDITransport } from "../services/MIDITransport"
import { MidiExporter } from "../services/MidiExporter"
import { MidiImportSession } from "../services/MidiImportSession"
import { OutputRouter } from "../services/OutputRouter"
import { StepWork } from "../services/StepWork"
import { ExportSettingsStore } from "./ExportSettingsStore"
import { HistoryStore } from "./HistoryStore"
import { ImportSettingsStore } from "./ImportSettingsStore"
import { MIDIDeviceStore } from "./MIDIDeviceStore"
import { PlaybackSettingsStore } from "./PlaybackSettingsStore"
import type { RecentFilesStore } from "./RecentFilesStore"
import { registerReactions } from "./reactions"
import { SequencerStore } from "./SequencerStore"
import { SettingsTabStore } from "./SettingsTabStore"
import type { SoundFontStore } from "./SoundFontStore"
import type { SynthStore } from "./SynthStore"

/**
 * What can be handed in rather than made, on any platform. Whatever is handed
 * in belongs to whoever made it, and outlives the store.
 */
export interface AppStoreOptions {
  createMidiImportSession?: () => MidiImportSession
  stepWork?: StepWork
  midiExporter?: MidiExporter
}

export class AppStore {
  readonly platform: PlatformKind
  /** where the theme is kept (AppPlatform.theme); null: shared local storage */
  readonly themeSource: ThemeSource | null
  readonly sequencerStore = new SequencerStore()
  readonly history = new HistoryStore(this.sequencerStore)
  readonly outputRouter = new OutputRouter()
  readonly midiInput = new MIDIInput()
  readonly midiTransport: MIDITransport
  readonly midiDeviceStore: MIDIDeviceStore
  readonly playbackSettings: PlaybackSettingsStore
  readonly exportSettings: ExportSettingsStore
  readonly importSettings: ImportSettingsStore
  readonly settingsTab: SettingsTabStore
  readonly recorder: MIDIRecorder
  readonly player: Player
  // what the step in the editor plays, shared by the panels showing it
  readonly stepWork: StepWork
  readonly midiExporter: MidiExporter
  /** the built-in synth and its SoundFonts; null where there is none (plugin) */
  readonly audio: AudioServices | null
  readonly synthStore: SynthStore | null
  readonly soundFonts: SoundFontStore | null
  readonly audioRenderer: AudioRenderer | null
  readonly fileService: FileService
  /** the platform's own file drag out of the app (AppPlatform.dragFileOut) */
  readonly dragFileOut: ((name: string, bytes: Uint8Array) => boolean) | null
  readonly recentFiles: RecentFilesStore
  /** browser crash recovery; null where the host owns the state (plugin) */
  readonly autoSave: AutoSaveService | null
  readonly createMidiImportSession: () => MidiImportSession
  private readonly midiImports = new Set<MidiImportSession>()

  private readonly connectMIDIOnStart: boolean
  private readonly ownsStepWork: boolean
  private readonly optionsOwnsMidiExporter: boolean
  private readonly unregisterReactions: () => void
  private autoSaveStarted = false
  private disposed = false

  constructor(platform: AppPlatform, options: AppStoreOptions = {}) {
    this.platform = platform.kind
    this.themeSource = platform.theme ?? null
    this.dragFileOut = platform.dragFileOut ?? null
    this.createMidiImportSession = () => {
      const session =
        options.createMidiImportSession?.() ?? new MidiImportSession()
      if (this.disposed) session.dispose()
      else this.midiImports.add(session)
      for (const previous of this.midiImports)
        if (previous.disposed) this.midiImports.delete(previous)
      return session
    }
    this.ownsStepWork = options.stepWork === undefined
    this.optionsOwnsMidiExporter = options.midiExporter === undefined
    this.midiExporter = options.midiExporter ?? new MidiExporter()
    this.stepWork = options.stepWork ?? new StepWork()
    const { storage, midi } = platform
    this.connectMIDIOnStart = midi.connectOnStart
    this.midiDeviceStore = new MIDIDeviceStore(
      midi.requestAccess,
      storage,
      midi.queryPermission,
      { builtInOutput: midi.builtInOutput },
    )
    this.playbackSettings = new PlaybackSettingsStore(storage)
    this.exportSettings = new ExportSettingsStore(storage)
    this.importSettings = new ImportSettingsStore(storage)
    this.settingsTab = new SettingsTabStore(storage)
    this.recorder = new MIDIRecorder(
      this.sequencerStore,
      this.midiInput,
      // a whole take undoes in one go
      () => this.history.push(),
      // assigned below; read only once a CC arrives
      () => this.player.stepProgress(),
    )
    this.player = platform.createPlayer({
      patch: this.sequencerStore.patch,
      outputRouter: this.outputRouter,
      stepWork: this.stepWork,
    })
    // step entry moves on in the order the sequence plays the steps
    this.recorder.flipped = () => this.player.actions.flip
    this.midiTransport = new MIDITransport(
      this.player,
      (tempo) => {
        if (tempo !== this.sequencerStore.patch.tempo) {
          this.sequencerStore.patch = { ...this.sequencerStore.patch, tempo }
        }
      },
      platform.now,
    )
    this.audio = platform.createAudio()
    this.synthStore = this.audio?.synthStore ?? null
    this.soundFonts = this.audio?.soundFonts ?? null
    this.audioRenderer = this.audio?.audioRenderer ?? null
    this.fileService = platform.fileService
    this.recentFiles = platform.recentFiles
    this.autoSave = platform.createAutoSave(this)
    this.unregisterReactions = registerReactions(this)
  }

  init() {
    if (this.connectMIDIOnStart) void this.midiDeviceStore.connectOnStart()
    void this.recentFiles.init()
    this.audio?.init()

    // A patch left behind by a crash or a closed tab comes back as unsaved
    // work, rather than being lost. Only where the browser keeps it: a
    // plugin's state is the host's.
    if (this.autoSave !== null) {
      const recovered = this.autoSave.restore()
      if (recovered !== null) {
        this.sequencerStore.initialScaleHandled = true
        this.sequencerStore.patch = withPatchName(recovered)
        this.sequencerStore.isSaved = false
      }
      this.autoSave.start()
      this.autoSaveStarted = true
    }
  }

  /**
   * Takes the app down: the reactions wiring it together stop, anything
   * sounding is silenced, the MIDI ports and the browser's MIDI access are
   * let go, what init started is stopped, and the workers and audio the
   * store made are ended. Disposing again does nothing.
   */
  dispose() {
    if (this.disposed) {
      return
    }
    this.disposed = true
    this.recorder.dispose()
    this.unregisterReactions()
    this.midiTransport.dispose()
    this.player.dispose()
    if (this.ownsStepWork) {
      this.stepWork.dispose()
    }
    for (const session of this.midiImports) session.dispose()
    if (this.optionsOwnsMidiExporter) this.midiExporter.dispose()
    this.midiImports.clear()
    this.midiInput.dispose()
    this.midiDeviceStore.dispose()
    if (this.autoSaveStarted) {
      this.autoSave?.stop()
    }
    this.audio?.dispose()
  }
}

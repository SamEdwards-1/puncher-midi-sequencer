/**
 * The plugin editor's composition: AppStore over a connected native bridge.
 *
 * Builds no SequencerPlayer, SynthStore, SoundFontStore, audio renderer,
 * Web MIDI access or permission query, and no browser autosave: playback and
 * MIDI are native, and native state is authoritative, so the editor starts
 * from the state native's `ready` carried and adopts every patch native
 * pushes later, rather than recovering one from the browser.
 * Must import no browser-only implementation (see platform/Platform.ts); the
 * plugin bundle check enforces it.
 */
import { PatchJSON, withPatchName } from "@midiseq/core"
import type { AppPlatform } from "../platform/Platform"
import { FileService } from "../services/FileService"
import { AppStore, AppStoreOptions } from "../stores/AppStore"
import { RecentFilesStore } from "../stores/RecentFilesStore"
import { BridgePlayer } from "./BridgePlayer"
import type { BridgeConnection } from "./nativeBridge"

export interface PluginStoreOptions extends AppStoreOptions {
  storage?: Storage | null
  fileService?: FileService
  recentFiles?: RecentFilesStore
}

export const createPluginPlatform = (
  connection: BridgeConnection,
  options: PluginStoreOptions = {},
): AppPlatform => ({
  kind: "plugin",
  createPlayer: () => new BridgePlayer(connection),
  midi: {
    requestAccess: null,
    queryPermission: null,
    builtInOutput: false,
    connectOnStart: false,
  },
  fileService: options.fileService ?? new FileService(),
  recentFiles: options.recentFiles ?? new RecentFilesStore(),
  storage: options.storage,
  createAutoSave: () => null,
  createAudio: () => null,
})

export class PluginStore extends AppStore {
  declare readonly player: BridgePlayer
  private readonly stopListening: () => void

  constructor(
    private readonly connection: BridgeConnection,
    options: PluginStoreOptions = {},
  ) {
    super(createPluginPlatform(connection, options), options)
    const { patch, revision } = connection.ready
    if (patch !== null) this.adopt(patch, revision)
    this.stopListening = connection.subscribe((message) => {
      if (message.type === "patch") this.adopt(message.patch, message.revision)
      // host MIDI input (#428): what Web MIDI input drives in the browser,
      // through the same MIDIInput (its filter) to the MIDIRecorder
      else if (message.type === "input")
        this.player.deliverInput(message.events, (data) =>
          this.midiInput.handleMessage(data),
        )
    })
  }

  // native's patch, as is: its voices' instruments are kept as data for the
  // browser app and never set up here
  private adopt(native: PatchJSON, revision: number) {
    const patch = withPatchName(native)
    this.player.adoptNative(patch, revision)
    this.sequencerStore.patch = patch
    this.sequencerStore.isSaved = true
    this.history.clear()
  }

  override init() {
    super.init()
    // a fresh instance: native starts from the editor's patch
    if (this.connection.ready.patch === null)
      this.player.setPatch(this.sequencerStore.patch)
  }

  override dispose() {
    this.stopListening()
    super.dispose()
    this.connection.dispose()
  }
}

/**
 * The plugin editor's composition: AppStore over the native bridge.
 *
 * Builds no SequencerPlayer, SynthStore, SoundFontStore, audio renderer,
 * Web MIDI access or permission query, and no browser autosave: playback and
 * MIDI are native, and native state chunks are authoritative, so the editor
 * adopts the patch native sends rather than recovering one from the browser.
 * Must import no browser-only implementation (see platform/Platform.ts); the
 * plugin bundle check enforces it.
 */
import { withPatchName } from "@midiseq/core"
import type { AppPlatform } from "../platform/Platform"
import { FileService } from "../services/FileService"
import { AppStore, AppStoreOptions } from "../stores/AppStore"
import { RecentFilesStore } from "../stores/RecentFilesStore"
import { BridgePlayer } from "./BridgePlayer"
import { BRIDGE_PROTOCOL, NativeBridge } from "./nativeBridge"

export interface PluginStoreOptions extends AppStoreOptions {
  storage?: Storage | null
  fileService?: FileService
  recentFiles?: RecentFilesStore
}

export const createPluginPlatform = (
  bridge: NativeBridge,
  options: PluginStoreOptions = {},
): AppPlatform => ({
  kind: "plugin",
  createPlayer: () => new BridgePlayer(bridge),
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
    private readonly bridge: NativeBridge,
    options: PluginStoreOptions = {},
  ) {
    super(createPluginPlatform(bridge, options), options)
    this.stopListening = bridge.subscribe((message) => {
      if (message.type !== "ready" && message.type !== "patch") return
      if (message.patch === null) {
        // a fresh instance: native starts from the editor's patch
        this.player.setPatch(this.sequencerStore.patch)
        return
      }
      // native's patch, as is: its voices' instruments are kept as data for
      // the browser app and never set up here
      const patch = withPatchName(message.patch)
      this.player.adoptNative(patch)
      this.sequencerStore.patch = patch
      this.sequencerStore.isSaved = true
      this.history.clear()
    })
  }

  /** asks native for its state; call once the store is wired up */
  override init() {
    super.init()
    this.bridge.send({ type: "hello", protocol: BRIDGE_PROTOCOL })
  }

  override dispose() {
    this.stopListening()
    super.dispose()
  }
}

/**
 * The platform contracts: what the app's core (AppStore, the shared UI) asks
 * of whatever hosts it — playback, MIDI, files, persistence and audio — so
 * that each host composes only what it has.
 *
 * Two compositions exist:
 * - the browser app (`stores/RootStore.ts`, `platform/browser.ts`): the
 *   SequencerPlayer, Web MIDI, browser autosave, the built-in synth and its
 *   SoundFonts;
 * - the VST3 plugin editor (`plugin/createPluginStore.ts`): playback and
 *   MIDI go through the native bridge; no synth, SoundFont, audio export,
 *   Web MIDI permission or browser autosave recovery is ever built.
 *
 * Invariant: this module, AppStore and every shared component import the
 * browser-only implementations (SequencerPlayer, SynthStore, SoundFontStore,
 * AudioRenderer, AutoSaveService) as TYPES ONLY. A value import pulls them
 * into the plugin bundle, and `app/scripts/pluginBundleCheck.ts` fails the
 * plugin build. See plugin/PLAN.md "Architecture" and issue #425.
 */
import type { PatchJSON } from "@midiseq/core"
import type { AudioRenderer } from "../services/AudioRenderer"
import type { AutoSaveService } from "../services/AutoSaveService"
import type { FileService } from "../services/FileService"
import type { OutputRouter } from "../services/OutputRouter"
import type { SequencerPlayer } from "../services/SequencerPlayer"
import type { StepWork } from "../services/StepWork"
import type { AudioExportSettingsStore } from "../stores/AudioExportSettingsStore"
import type { RecentFilesStore } from "../stores/RecentFilesStore"
import type { SequencerStore } from "../stores/SequencerStore"
import type { SoundFontStore } from "../stores/SoundFontStore"
import type { SynthStore } from "../stores/SynthStore"
import type { ThemeChoice } from "../theme/Theme"

export type PlatformKind = "browser" | "plugin"

/**
 * What the core and the UI use of a player. The browser's SequencerPlayer is
 * the reference implementation; the plugin's BridgePlayer forwards the same
 * calls to the native engine. Kept as a Pick so the two can't drift apart in
 * signature: a member added here must exist on SequencerPlayer.
 */
export type Player = Pick<
  SequencerPlayer,
  | "isPlaying"
  | "isPaused"
  | "step"
  | "preview"
  | "upcomingJump"
  | "landedJump"
  | "voiceDots"
  | "playingDots"
  | "modulated"
  | "roundNotes"
  | "actions"
  | "soloVoice"
  | "mutedVoices"
  | "hostMeter"
  | "hostTempo"
  | "hostPlaying"
  | "setPatch"
  | "setActions"
  | "setAction"
  | "setOutputs"
  | "setSelectedVoice"
  | "setSoloVoice"
  | "setVoiceMuted"
  | "queueStep"
  | "previewStep"
  | "stopPreview"
  | "setSendClock"
  | "setSendTransport"
  | "setExternalSync"
  | "startSynced"
  | "syncClock"
  | "transportBeat"
  | "setSendModulationCCs"
  | "setAccentAmount"
  | "stepProgress"
  | "playhead"
  | "sounding"
  | "play"
  | "pause"
  | "stop"
  | "panic"
  | "dispose"
>

/**
 * A theme choice kept somewhere other than the shared local storage key
 * (AppPlatform.theme), in the shape React's useSyncExternalStore reads.
 */
export interface ThemeSource {
  /** the choice, made whole (themeChoiceFrom); the same object until it changes */
  readonly get: () => ThemeChoice
  /** keeps `choice` and tells every listener */
  readonly set: (choice: ThemeChoice) => void
  /** calls `listener` after each change; returns the unsubscribe */
  readonly subscribe: (listener: () => void) => () => void
}

/** What a platform's player is built from. */
export interface PlayerDeps {
  readonly patch: PatchJSON
  readonly outputRouter: OutputRouter
  readonly stepWork: StepWork
}

/**
 * The built-in synth and what feeds and renders it. Browser only: the plugin
 * has none, so everything reading these must handle null.
 */
export interface AudioServices {
  readonly synthStore: SynthStore
  readonly soundFonts: SoundFontStore
  readonly audioRenderer: AudioRenderer
  /** how audio is rendered, a setting of this machine */
  readonly audioExportSettings: AudioExportSettingsStore
  /** loads the SoundFont list and arms the synth's resume on a first click */
  init(): void
  /** undoes init, and disposes only what the platform made itself */
  dispose(): void
}

/** The parts of the core a platform's factories may read while it is built. */
export interface PlatformHost {
  readonly sequencerStore: SequencerStore
}

export interface AppPlatform {
  readonly kind: PlatformKind
  /** the clock MIDI sync reads; undefined is performance.now */
  readonly now?: () => number
  // === Playback ===
  createPlayer(deps: PlayerDeps): Player
  // === MIDI ===
  readonly midi: {
    /**
     * null never asks for Web MIDI (no permission prompt, no query); undefined
     * uses the browser's own.
     */
    readonly requestAccess: (() => Promise<MIDIAccess>) | null | undefined
    readonly queryPermission:
      | (() => Promise<PermissionStatus>)
      | null
      | undefined
    /** whether the "Built-in synth" output exists and is the first-run default */
    readonly builtInOutput: boolean
    /** whether init asks for MIDI access as the app starts */
    readonly connectOnStart: boolean
  }
  // === Files ===
  readonly fileService: FileService
  /**
   * Starts dragging a file out of the app, while the mouse is still down;
   * false when it couldn't. Undefined: the page's own drag (the browser's
   * DownloadURL, hooks/useStepMidiDrag.ts). The plugin's WebView2 can't
   * carry a file out of the page, so its native side does the drag.
   */
  readonly dragFileOut?: (name: string, bytes: Uint8Array) => boolean
  readonly recentFiles: RecentFilesStore
  // === Persistence ===
  /** where settings are kept; undefined is the browser's localStorage */
  readonly storage: Storage | null | undefined
  /**
   * The browser's crash-recovery autosave, or null where the host owns the
   * state (the plugin: native state chunks are authoritative).
   */
  createAutoSave(host: PlatformHost): AutoSaveService | null
  /**
   * Where the theme choice is kept (#569). Undefined: the `midiseq.theme`
   * local storage key every page of the origin shares (hooks/useSettings).
   * The plug-in keeps one per instance, in native's saved state, as every
   * Puncher in a host shares one WebView2 data folder.
   */
  readonly theme?: ThemeSource
  // === Audio ===
  createAudio(): AudioServices | null
}

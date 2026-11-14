/**
 * The plugin editor's composition: AppStore over a connected native bridge.
 *
 * Builds no SequencerPlayer, SynthStore, SoundFontStore, audio renderer,
 * Web MIDI access or permission query, and no browser autosave: playback and
 * MIDI are native, and native state is authoritative, so the editor starts
 * from the state native's `ready` carried and adopts every patch native
 * pushes later, rather than recovering one from the browser.
 * The one sound it makes is a step audition's (#466): an AuditionSynth, its
 * SoundFont loaded as the editor opens, renders it for native to play
 * (BridgePlayer). Must import no browser-only implementation (see
 * platform/Platform.ts); the plugin bundle check enforces it.
 */
import { PatchJSON, withPatchName } from "@midiseq/core"
import { reaction, runInAction } from "mobx"
import { type AuditionRenderer, AuditionSynth } from "../audio/AuditionSynth"
import type { AppPlatform } from "../platform/Platform"
import { FileService } from "../services/FileService"
import { AppStore, AppStoreOptions } from "../stores/AppStore"
import { RecentFilesStore } from "../stores/RecentFilesStore"
import { BridgePlayer } from "./BridgePlayer"
import { CCBindingsStore } from "./CCBindingsStore"
import { toBase64 } from "./enginePatchMessage"
import { InstanceTheme } from "./InstanceTheme"
import {
  type BridgeConnection,
  DRAG_MAX_MIDI_BYTES,
  dragFileName,
} from "./nativeBridge"
import { VoiceOutputsStore } from "./VoiceOutputsStore"
import { VoicePortsStore } from "./VoicePortsStore"

export interface PluginStoreOptions extends AppStoreOptions {
  storage?: Storage | null
  fileService?: FileService
  recentFiles?: RecentFilesStore
  /** the audition synth (#466); by default the bundled one, where native
   * takes audition sound and the page can start a worker */
  auditionSynth?: () => AuditionRenderer | null
  /** where the pointer is watched for host gesture spans (#570); the
   * window by default */
  pointerTarget?: EventTarget | null
}

/**
 * Tells native when the pointer goes down and up anywhere in the editor
 * (#570, "gestureSpans"), so every edit of a host parameter in between, a
 * drag's values, is one host gesture (plugin/HostGestures.h). Capture
 * phase: a control that stops the event still counts. Returns what stops it.
 */
const trackPointer = (
  connection: BridgeConnection,
  target: EventTarget | null,
): (() => void) => {
  if (target === null || !connection.has("gestureSpans")) return () => {}
  let down = false
  const set = (next: boolean) => () => {
    if (next === down) return
    down = next
    connection.send({ type: "pointer", down })
  }
  const press = set(true)
  const release = set(false)
  const events: [string, (event: Event) => void][] = [
    ["pointerdown", press],
    ["pointerup", release],
    ["pointercancel", release],
    // A release outside the webview may never arrive, so the window losing
    // focus lets go. Only the window's own blur: a field's blur doesn't
    // bubble but is captured here, and pressing a control blurs the one
    // focused before it, which would end the drag's gesture at its press.
    [
      "blur",
      (event) => {
        if (event.target === target) release()
      },
    ],
  ]
  for (const [type, run] of events)
    target.addEventListener(type, run, { capture: true })
  return () => {
    for (const [type, run] of events)
      target.removeEventListener(type, run, { capture: true })
  }
}

const defaultAuditionSynth = (connection: BridgeConnection) =>
  connection.has("auditionAudio") && typeof Worker === "function"
    ? new AuditionSynth()
    : null

export const createPluginPlatform = (
  connection: BridgeConnection,
  options: PluginStoreOptions = {},
): AppPlatform => ({
  kind: "plugin",
  createPlayer: () =>
    new BridgePlayer(
      connection,
      undefined,
      (options.auditionSynth ?? (() => defaultAuditionSynth(connection)))(),
    ),
  midi: {
    requestAccess: null,
    queryPermission: null,
    builtInOutput: false,
    connectOnStart: false,
  },
  fileService: options.fileService ?? new FileService(),
  // native writes the file and runs the system drag (plugin/FileDrag.cpp);
  // the mouse is still down when the message arrives, as the page's drag
  // was cancelled at its start
  dragFileOut: connection.has("dragFiles")
    ? (name, bytes) => {
        if (bytes.length > DRAG_MAX_MIDI_BYTES) return false
        connection.send({
          type: "dragMidi",
          name: dragFileName(name),
          midi: toBase64(bytes),
        })
        return true
      }
    : undefined,
  recentFiles: options.recentFiles ?? new RecentFilesStore(),
  storage: options.storage,
  // each instance's own (#569); from a native before it, the shared key
  theme: connection.has("instanceTheme")
    ? new InstanceTheme(connection, options.storage)
    : undefined,
  createAutoSave: () => null,
  createAudio: () => null,
})

export class PluginStore extends AppStore {
  declare readonly player: BridgePlayer
  /** this instance's role and links (#464) */
  readonly voiceOutputs: VoiceOutputsStore
  /** each voice's MIDI port (#516) */
  readonly voicePorts: VoicePortsStore
  /** host parameters bound to CCs (#570) */
  readonly ccBindings: CCBindingsStore
  private readonly stopListening: () => void
  private readonly stopPointer: () => void
  private readonly stopRecordingSync: () => void
  private readonly stopAccentSync: () => void

  constructor(
    private readonly connection: BridgeConnection,
    options: PluginStoreOptions = {},
  ) {
    super(createPluginPlatform(connection, options), options)
    this.voiceOutputs = new VoiceOutputsStore(connection)
    this.voicePorts = new VoicePortsStore(connection)
    this.ccBindings = new CCBindingsStore(connection)
    this.stopPointer = trackPointer(
      connection,
      options.pointerTarget !== undefined
        ? options.pointerTarget
        : typeof window === "undefined"
          ? null
          : window,
    )
    const { patch, revision, recording } = connection.ready
    if (patch !== null) this.adopt(patch, revision)
    // The accent native holds (#430: a host parameter, so possibly saved or
    // automated in the DAW) is what the editor shows, before the playback
    // reactions start: the settings' own stored accent must not overwrite
    // it, which would also record a host automation gesture.
    const showNativeAccent = () =>
      runInAction(() =>
        this.playbackSettings.setAccentAmount(this.player.accentAmount),
      )
    if (connection.ready.controls.accentAmount !== undefined) showNativeAccent()
    this.stopAccentSync = reaction(
      () => this.player.accentAmount,
      showNativeAccent,
    )
    // A take the last editor left armed (#428): re-armed before the input
    // native held for it arrives (connect resolves on `ready`, and this
    // store subscribes in the same task, before native's next message).
    if (recording?.armed === true) {
      this.recorder.setTarget(recording.target)
      this.recorder.setRecording(true)
    }
    // native keeps the arm state, so a closed editor's take can wait for
    // the next one; created after the re-arm, which native already knows
    this.stopRecordingSync = connection.has("input")
      ? reaction(
          () => [this.recorder.isRecording, this.recorder.target] as const,
          ([armed, target]) =>
            connection.send({ type: "recording", armed, target }),
        )
      : () => {}
    this.stopListening = connection.subscribe((message) => {
      if (message.type === "patch")
        this.adopt(message.patch, message.revision, message.automation === true)
      // host MIDI input (#428): what Web MIDI input drives in the browser,
      // through the same MIDIInput (its filter) to the MIDIRecorder
      else if (message.type === "input")
        this.player.deliverInput(message.events, (data) =>
          this.midiInput.handleMessage(data),
        )
    })
  }

  // native's patch, as is: its voices' instruments are kept as data for the
  // browser app and never set up here. `automation` (#570): the host
  // automated Pace, Notes per step or Sync voices, which is no new document,
  // so the undo history and the saved mark stay
  private adopt(native: PatchJSON, revision: number, automation = false) {
    const patch = withPatchName(native)
    this.player.adoptNative(patch, revision)
    this.sequencerStore.patch = patch
    if (automation) return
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
    // first: the recorder's teardown must not tell native the take ended
    this.stopRecordingSync()
    this.stopAccentSync()
    this.stopListening()
    this.stopPointer()
    this.voiceOutputs.dispose()
    this.voicePorts.dispose()
    if (this.themeSource instanceof InstanceTheme) this.themeSource.dispose()
    this.ccBindings.dispose()
    super.dispose()
    this.connection.dispose()
  }
}

/**
 * The plugin editor's player: the Player contract (platform/Platform.ts)
 * forwarded over the native bridge. It schedules nothing and sounds nothing
 * itself — the native engine plays, synced to the host — and it shows the
 * transport as native reports it, never optimistically: native state is
 * authoritative (plugin/PLAN.md, "Architecture").
 *
 * What the browser's SequencerPlayer works out for display (the dots each
 * voice is on, the round's notes, the modulated settings) is null here until
 * the bridge carries it (#426); the editor already treats null as "stopped".
 * Clock and transport sync are the host's, so those calls do nothing.
 */
import {
  createActions,
  EngineActions,
  PatchJSON,
  StepIndex,
  VoiceIndex,
} from "@midiseq/core"
import { action, makeObservable, observable } from "mobx"
import type { Player } from "../platform/Platform"
import type { NativeBridge, NativeMessage } from "./nativeBridge"

export class BridgePlayer implements Player {
  isPlaying = false
  isPaused = false
  step: StepIndex | null = null
  preview: Player["preview"] = null
  voiceDots: number[] | null = null
  playingDots: (number | null)[] | null = null
  modulated: Player["modulated"] = null
  roundNotes: Player["roundNotes"] = null
  actions: EngineActions = createActions()
  soloVoice: VoiceIndex | null = null
  mutedVoices: readonly VoiceIndex[] = []
  /** the last error native reported, for the editor to show */
  bridgeError: string | null = null

  // the editor's patch revision, which native acknowledges
  private revision = 0
  private acked = 0
  // the patch native just sent, not echoed back when the store adopts it;
  // cleared by the next setPatch, whichever patch that is
  private fromNative: PatchJSON | null = null
  private beat = 0
  private readonly unsubscribe: () => void

  constructor(private readonly bridge: NativeBridge) {
    makeObservable<BridgePlayer, "receive">(this, {
      isPlaying: observable,
      isPaused: observable,
      step: observable,
      actions: observable.ref,
      soloVoice: observable,
      mutedVoices: observable.ref,
      bridgeError: observable,
      setSoloVoice: action,
      setVoiceMuted: action,
      receive: action,
    })
    this.unsubscribe = bridge.subscribe(this.receive)
  }

  /** the newest editor revision native has acknowledged */
  get acknowledged() {
    return this.acked
  }

  /**
   * Marks a patch as native's own, so setting it on the store doesn't send
   * it straight back.
   */
  adoptNative(patch: PatchJSON) {
    this.fromNative = patch
  }

  private receive = (message: NativeMessage) => {
    switch (message.type) {
      case "transport":
        this.isPlaying = message.playing
        this.isPaused = message.paused
        this.step = message.step
        this.beat = message.beat
        break
      case "ack":
        this.acked = Math.max(this.acked, message.revision)
        break
      case "error":
        this.bridgeError = message.message
        break
      case "ready":
      case "patch":
        // adopted by the store (createPluginStore), which owns the patch
        break
    }
  }

  // === Settings: patch, actions, outputs, step ===
  setPatch = (patch: PatchJSON) => {
    // Skips only the one echo of adopting it. Undo can later restore that
    // same object after an edit native already has, and that must be sent.
    if (patch === this.fromNative) {
      this.fromNative = null
      return
    }
    this.fromNative = null
    this.revision += 1
    this.bridge.send({ type: "patch", revision: this.revision, patch })
  }

  setActions = (actions: Partial<EngineActions>) => {
    this.actions = { ...this.actions, ...actions }
    this.bridge.send({ type: "actions", actions })
  }

  setAction = (name: keyof EngineActions, held: boolean) =>
    this.setActions({ [name]: held })

  // the host's MIDI out takes everything: there are no ports to assign
  setOutputs: Player["setOutputs"] = () => {}

  setSelectedVoice = (voice: VoiceIndex) =>
    this.bridge.send({ type: "selectedVoice", voice })

  setSoloVoice = (voice: VoiceIndex | null) => {
    if (voice === this.soloVoice) return
    this.soloVoice = voice
    this.sendListening()
  }

  setVoiceMuted = (voice: VoiceIndex, muted: boolean) => {
    if (this.mutedVoices.includes(voice) === muted) return
    this.mutedVoices = muted
      ? [...this.mutedVoices, voice]
      : this.mutedVoices.filter((each) => each !== voice)
    this.sendListening()
  }

  private sendListening() {
    this.bridge.send({
      type: "listening",
      solo: this.soloVoice,
      muted: this.mutedVoices,
    })
  }

  queueStep = (step: number) => {
    if (this.isPlaying) this.bridge.send({ type: "queueStep", step })
  }

  previewStep = (step: number) =>
    this.bridge.send({ type: "previewStep", step })

  stopPreview = () => this.bridge.send({ type: "stopPreview" })

  setAccentAmount = (amount: number) =>
    this.bridge.send({ type: "accentAmount", amount })

  setSendModulationCCs = (send: boolean) =>
    this.bridge.send({ type: "sendModulationCCs", send })

  // === Host-synced: clock and transport sync belong to the host ===
  setSendClock: Player["setSendClock"] = () => {}
  setSendTransport: Player["setSendTransport"] = () => {}
  setExternalSync: Player["setExternalSync"] = () => {}
  startSynced: Player["startSynced"] = () => {}
  syncClock: Player["syncClock"] = () => {}
  transportBeat = () => this.beat

  // recording CCs against the step needs the native timeline (#426)
  stepProgress: Player["stepProgress"] = () => null
  playhead: Player["playhead"] = () => null
  sounding = () => this.isPlaying && !this.isPaused

  // === Transport: asked of native, shown once native reports it ===
  play = (from: StepIndex | null = null) =>
    this.bridge.send({ type: "transport", command: "play", from })

  pause = () =>
    this.bridge.send({ type: "transport", command: "pause", from: null })

  stop = () =>
    this.bridge.send({ type: "transport", command: "stop", from: null })

  panic = () => this.bridge.send({ type: "panic" })

  dispose = () => {
    this.unsubscribe()
  }
}

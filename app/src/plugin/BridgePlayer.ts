/**
 * The plugin editor's player: the Player contract (platform/Platform.ts)
 * forwarded over the native bridge connection. It schedules nothing and
 * sounds nothing itself — the native engine plays, synced to the host — and
 * it shows the transport and controls as native reports them, never
 * optimistically: native state is authoritative (plugin/PLAN.md,
 * "Architecture"; protocol in ./nativeBridge.ts).
 *
 * Revisions: native numbers its patch revisions and accepts an edit only
 * when it names the revision it builds on. Each accepted edit moves native
 * on by exactly one, so the editor predicts the base of its next edit
 * (`base`) without waiting for acks; when native resyncs with its own patch
 * (`adoptNative`), the prediction restarts from native's revision.
 *
 * What the browser's SequencerPlayer works out for display (the dots each
 * voice is on, the round's notes, the modulated settings, CC recording
 * against the step) is null here until native carries it (#427/#428); the
 * editor already treats null as "stopped". Clock and transport sync are the
 * host's, so those calls do nothing.
 */
import { EngineActions, PatchJSON, StepIndex, VoiceIndex } from "@midiseq/core"
import { action, makeObservable, observable } from "mobx"
import type { Player } from "../platform/Platform"
import { enginePatchMessage } from "./enginePatchMessage"
import type { BridgeConnection, NativeMessage } from "./nativeBridge"

export class BridgePlayer implements Player {
  isPlaying = false
  isPaused = false
  step: StepIndex | null = null
  preview: Player["preview"] = null
  voiceDots: number[] | null = null
  playingDots: (number | null)[] | null = null
  modulated: Player["modulated"] = null
  roundNotes: Player["roundNotes"] = null
  actions: EngineActions
  soloVoice: VoiceIndex | null
  mutedVoices: readonly VoiceIndex[]
  /** the last error native reported, for the editor to show */
  bridgeError: string | null = null
  /** native's latest diagnostics snapshot, for the console */
  diagnostics: Record<string, number> = {}

  // the native revision the next edit builds on
  private base: number
  private acked: number
  private epoch: number
  // the patch native just sent, not echoed back when the store adopts it;
  // cleared by the next setPatch, whichever patch that is
  private fromNative: PatchJSON | null = null
  private beat = 0
  // patch requests native hasn't answered yet: request ID -> its base
  private readonly patchBases = new Map<number, number>()
  private readonly unsubscribe: () => void

  constructor(private readonly connection: BridgeConnection) {
    const { ready } = connection
    this.base = ready.revision
    this.acked = ready.revision
    this.epoch = ready.epoch
    this.actions = { ...ready.controls.actions }
    this.soloVoice = ready.controls.solo
    this.mutedVoices = [...ready.controls.muted]
    makeObservable<BridgePlayer, "receive">(this, {
      isPlaying: observable,
      isPaused: observable,
      step: observable,
      actions: observable.ref,
      soloVoice: observable,
      mutedVoices: observable.ref,
      bridgeError: observable,
      diagnostics: observable.ref,
      setSoloVoice: action,
      setVoiceMuted: action,
      receive: action,
    })
    this.unsubscribe = connection.subscribe(this.receive)
  }

  /** the newest native revision an ack has confirmed in effect */
  get acknowledged() {
    return this.acked
  }

  /**
   * Marks a patch as native's own at `revision`, so setting it on the store
   * doesn't send it straight back, and later edits build on it.
   */
  adoptNative(patch: PatchJSON, revision: number) {
    this.fromNative = patch
    this.base = revision
    this.acked = Math.max(this.acked, revision)
  }

  private receive = (message: NativeMessage) => {
    switch (message.type) {
      case "transport":
        this.isPlaying = message.playing
        this.isPaused = message.paused
        this.step = message.step
        this.beat = message.beat
        this.epoch = message.epoch
        break
      case "ack":
        this.patchBases.delete(message.requestId)
        this.acked = Math.max(this.acked, message.revision)
        this.epoch = message.epoch
        break
      case "error": {
        const base =
          message.requestId === null
            ? undefined
            : this.patchBases.get(message.requestId)
        if (message.requestId !== null)
          this.patchBases.delete(message.requestId)
        // A patch refused on native's current revision (not stale) didn't
        // move native on, so the edits predicted past it are stale: build
        // the next on native's revision again. Native also resyncs when it
        // has a patch, but a fresh instance has none to send.
        if (
          base !== undefined &&
          message.code !== "stale" &&
          base === message.revision
        )
          this.base = message.revision
        // a stale edit is followed by native's resync; not worth showing
        if (message.code !== "stale") this.bridgeError = message.message
        break
      }
      case "diagnostics":
        this.diagnostics = message.values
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
    const baseRevision = this.base
    this.base += 1
    // recorded first: a synchronous bridge answers inside send
    this.patchBases.set(this.connection.lastRequestId + 1, baseRevision)
    this.connection.send({
      type: "patch",
      baseRevision,
      patch,
      engine: enginePatchMessage(patch),
    })
  }

  setActions = (actions: Partial<EngineActions>) => {
    this.actions = { ...this.actions, ...actions }
    this.connection.send({ type: "actions", actions })
  }

  setAction = (name: keyof EngineActions, held: boolean) =>
    this.setActions({ [name]: held })

  // the host's MIDI out takes everything: there are no ports to assign
  setOutputs: Player["setOutputs"] = () => {}

  setSelectedVoice = (voice: VoiceIndex) =>
    this.connection.send({ type: "selectedVoice", voice })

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
    this.connection.send({
      type: "listening",
      solo: this.soloVoice,
      muted: this.mutedVoices,
    })
  }

  queueStep = (step: number) => {
    if (this.isPlaying)
      this.connection.send({ type: "queueStep", step, epoch: this.epoch })
  }

  previewStep = (step: number) =>
    this.connection.send({ type: "previewStep", step })

  stopPreview = () => this.connection.send({ type: "stopPreview" })

  setAccentAmount = (amount: number) =>
    this.connection.send({ type: "accentAmount", amount })

  setSendModulationCCs = (send: boolean) =>
    this.connection.send({ type: "sendModulationCCs", send })

  // === Host-synced: clock and transport sync belong to the host ===
  setSendClock: Player["setSendClock"] = () => {}
  setSendTransport: Player["setSendTransport"] = () => {}
  setExternalSync: Player["setExternalSync"] = () => {}
  startSynced: Player["startSynced"] = () => {}
  syncClock: Player["syncClock"] = () => {}
  transportBeat = () => this.beat

  // recording CCs against the step needs the native timeline (#428)
  stepProgress: Player["stepProgress"] = () => null
  playhead: Player["playhead"] = () => null
  sounding = () => this.isPlaying && !this.isPaused

  // === Transport: asked of native, shown once native reports it ===
  play = (from: StepIndex | null = null) =>
    this.connection.send({ type: "transport", command: "play", from })

  pause = () =>
    this.connection.send({ type: "transport", command: "pause", from: null })

  stop = () =>
    this.connection.send({ type: "transport", command: "stop", from: null })

  panic = () => this.connection.send({ type: "panic" })

  dispose = () => {
    this.unsubscribe()
  }
}

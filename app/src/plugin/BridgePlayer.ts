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
 * Host MIDI (#428): the dots each voice is on come with native's transport
 * snapshots. Host MIDI input arrives stamped with the step and beats into it
 * at its sample (`deliverInput`): while one is handed to the editor's
 * MIDIInput, `stepProgress` answers with that stamp, so the MIDIRecorder
 * records a knob against the host's timeline as the browser's records it
 * against its own player. Audition sends the step's events, worked out here
 * with the core's stepEvents as SequencerPlayer.previewStep does, and native
 * plays them through the host's MIDI out.
 *
 * Host parameters (#430): the controls are also the DAW's automatable
 * parameters. Native pushes the host's automation as `controls`; this
 * player adopts it (`adoptControls`) and sends nothing back, and its own
 * setters skip a value that is already native's, so adopting can never
 * turn into an edit, a host gesture or a loop.
 *
 * The host's position (#458): the clock and the step arc read `position`,
 * which draws the host's beat between snapshots (./hostPosition.ts) and is
 * bars.beats.sixteenths in the host's own format via ClockCounter.
 *
 * Still null here: the round's notes and the modulated settings (the
 * browser's previewer works them out; native has no such picture). The
 * editor already treats null as "stopped". Clock and transport sync are the
 * host's, so those calls do nothing.
 */
import {
  EngineActions,
  EngineEvent,
  type HostMeterInfo,
  hostMeter,
  MAX_ACCENT_AMOUNT,
  type Meter,
  MIN_ACCENT_AMOUNT,
  PaceId,
  PatchJSON,
  paceLength,
  patchMeter,
  StepIndex,
  stepEvents,
  stepPace,
  VoiceIndex,
} from "@midiseq/core"
import { action, makeObservable, observable } from "mobx"
import type { Player } from "../platform/Platform"
import { enginePatchMessage } from "./enginePatchMessage"
import { HostPosition } from "./hostPosition"
import {
  AUDITION_MAX_EVENTS,
  type AuditionWireEvent,
  type BridgeConnection,
  type InputWireEvent,
  type NativeControls,
  type NativeMessage,
} from "./nativeBridge"

// Native accepts an accent of 0 (CTRL, the wire), the editor's settings
// only 1-64. Held here as the editor shows it, so the settings' clamp
// can't differ from it and come back as an edit (a host gesture, #430).
const editorAccent = (amount: number) =>
  Math.min(MAX_ACCENT_AMOUNT, Math.max(MIN_ACCENT_AMOUNT, Math.round(amount)))

/** A step's events as previewStep's wire events: notes and CCs only. */
export const auditionEvents = (events: EngineEvent[]): AuditionWireEvent[] => {
  const out: AuditionWireEvent[] = []
  for (const event of events) {
    if (event.type === "noteOn" || event.type === "noteOff")
      out.push({
        beat: event.beat,
        type: event.type,
        voice: event.voice,
        channel: event.channel,
        number: event.note,
        value: event.type === "noteOn" ? Math.max(1, event.velocity) : 0,
      })
    else if (event.type === "cc")
      out.push({
        beat: event.beat,
        type: "cc",
        channel: event.channel,
        number: event.cc,
        value: event.value,
        source: event.source,
      })
    // programs: never sent (no synth); step and dot events: display only
  }
  return out
}

const sameList = <T>(a: readonly T[] | null, b: readonly T[] | null) =>
  a === b ||
  (a !== null &&
    b !== null &&
    a.length === b.length &&
    a.every((each, index) => each === b[index]))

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
  /** the host's time signature, which plays in the patch's place (#457);
   * null while the host sends none, or from a native without it */
  hostMeter: HostMeterInfo | null = null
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
  // the host's position, drawn between snapshots (hostPosition.ts)
  private readonly position = new HostPosition()
  // the beat the step in `step` began on (native, #458); null: not known
  private stepBeat: number | null = null
  // the patch the editor last set or adopted, for auditions
  private patch: PatchJSON | null = null
  /** the accent native holds (observable: PluginStore mirrors it into
   * the playback settings the editor shows) */
  accentAmount = 20
  // Guard (#430): AppStore's reactions push the editor's stored accent into
  // the player once, immediately, while the store is still being built,
  // before any user input. With native's accent in `ready` that push is a
  // start-up sync, not an edit: sending it would overwrite the saved or
  // automated host parameter and record a host gesture. Skipped once;
  // PluginStore then shows native's accent instead.
  private skipStartupAccent = false
  // the host's tempo from the last snapshot (an audition's playhead)
  private tempo = 120
  private sawAuditioning = false
  // the stamp of the host MIDI input message being delivered
  private delivering: InputWireEvent | null = null
  // patch requests native hasn't answered yet: request ID -> its base
  private readonly patchBases = new Map<number, number>()
  private readonly unsubscribe: () => void

  constructor(
    private readonly connection: BridgeConnection,
    // the clock the position is drawn by; a test's own makes time stand still
    private readonly now: () => number = () =>
      globalThis.performance?.now() ?? Date.now(),
  ) {
    const { ready } = connection
    this.base = ready.revision
    this.acked = ready.revision
    this.epoch = ready.epoch
    this.actions = { ...ready.controls.actions }
    this.soloVoice = ready.controls.solo
    this.mutedVoices = [...ready.controls.muted]
    if (ready.controls.accentAmount !== undefined) {
      this.accentAmount = editorAccent(ready.controls.accentAmount)
      this.skipStartupAccent = true
    }
    makeObservable<BridgePlayer, "receive">(this, {
      isPlaying: observable,
      isPaused: observable,
      step: observable,
      preview: observable.ref,
      voiceDots: observable.ref,
      playingDots: observable.ref,
      actions: observable.ref,
      soloVoice: observable,
      mutedVoices: observable.ref,
      hostMeter: observable.ref,
      accentAmount: observable,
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
    this.patch = patch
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
        this.epoch = message.epoch
        this.stepBeat = message.stepBeat ?? null
        if (!sameMeter(this.hostMeter, message.meter ?? null))
          this.hostMeter = message.meter ?? null
        this.position.update(
          {
            beat: message.beat,
            age: message.age ?? 0,
            playing: message.playing && !message.paused,
            tempo: message.tempo ?? 0,
            epoch: message.epoch,
            cycle: message.cycle ?? null,
          },
          this.now(),
        )
        this.showDots(message.voiceDots ?? null, message.playingDots ?? null)
        if (message.tempo !== undefined && message.tempo > 0)
          this.tempo = message.tempo
        // an audition native ended (ran out, cut by the transport, panic)
        if (message.auditioning === true) this.sawAuditioning = true
        else if (
          message.playing ||
          (message.auditioning === false && this.sawAuditioning)
        ) {
          this.sawAuditioning = false
          this.preview = null
        }
        break
      case "input":
        // handed out by PluginStore (deliverInput), which owns the MIDIInput
        break
      case "controls":
        this.adoptControls(message.controls)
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

  /** native's controls after host automation (#430): shown, not sent */
  private adoptControls(controls: NativeControls) {
    const { actions } = this
    if (
      (Object.keys(controls.actions) as (keyof EngineActions)[]).some(
        (key) => controls.actions[key] !== actions[key],
      )
    )
      this.actions = { ...controls.actions }
    this.soloVoice = controls.solo
    if (!sameList(controls.muted, this.mutedVoices))
      this.mutedVoices = [...controls.muted]
    if (controls.accentAmount !== undefined)
      this.accentAmount = editorAccent(controls.accentAmount)
  }

  // === Settings: patch, actions, outputs, step ===
  setPatch = (patch: PatchJSON) => {
    this.patch = patch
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

  /**
   * Sounds one step through the host's MIDI out (native plays it while the
   * host is stopped, if the host calls process then: plugin/PLAN.md L6).
   * The events are the core's stepEvents, the browser player's fallback
   * when it has no worker; programs, steps and dots aren't sent.
   */
  previewStep = (step: number) => {
    const patch = this.patch
    if (patch === null || patch.steps[step] === undefined || this.isPlaying)
      return
    const lengthBeats = this.paceLength(
      patch,
      stepPace(patch, step as StepIndex),
    )
    const events = auditionEvents(
      stepEvents(patch, step as StepIndex, { accentAmount: this.accentAmount }),
    ).slice(0, AUDITION_MAX_EVENTS)
    this.connection.send({
      type: "previewStep",
      step,
      lengthBeats: Math.min(64, lengthBeats),
      events,
    })
    const msPerBeat = 60000 / this.tempo
    const time = globalThis.performance?.now() ?? Date.now()
    this.preview = {
      step: step as StepIndex,
      time,
      msPerBeat,
      lengthBeats,
      end: time + lengthBeats * msPerBeat,
    }
  }

  stopPreview = () => {
    this.preview = null
    this.connection.send({ type: "stopPreview" })
  }

  setAccentAmount = (amount: number) => {
    // already native's (adopted, or the editor's settings catching up with
    // native's at start): not an edit, so no message and no host gesture
    if (this.skipStartupAccent) {
      this.skipStartupAccent = false
      return
    }
    if (amount === this.accentAmount) return
    this.accentAmount = amount
    this.connection.send({ type: "accentAmount", amount })
  }

  setSendModulationCCs = (send: boolean) =>
    this.connection.send({ type: "sendModulationCCs", send })

  // === Host-synced: clock and transport sync belong to the host ===
  setSendClock: Player["setSendClock"] = () => {}
  setSendTransport: Player["setSendTransport"] = () => {}
  setExternalSync: Player["setExternalSync"] = () => {}
  startSynced: Player["startSynced"] = () => {}
  syncClock: Player["syncClock"] = () => {}
  transportBeat = () => this.position.beat(this.now())

  /**
   * Hands host MIDI input to `deliver` (the editor's MIDIInput) one message
   * at a time; while each is delivered, stepProgress is its stamp.
   */
  deliverInput(
    events: readonly InputWireEvent[],
    deliver: (data: number[]) => void,
  ) {
    for (const event of events) {
      this.delivering = event
      try {
        deliver([...event.data])
      } finally {
        this.delivering = null
      }
    }
  }

  /**
   * Where the host MIDI input being delivered fell: its step, how far
   * through it (clamped to the step, as SequencerPlayer.stepProgress clamps
   * a step Hold keeps round after round) and the step's length. Null outside
   * a delivery or while the engine wasn't sequencing: the recorder then
   * records into its target, as the browser's does while stopped.
   */
  // the bar lines the engine plays by: the host's, else the patch's (#457)
  private meter(patch: PatchJSON): Meter {
    return this.hostMeter === null
      ? patchMeter(patch)
      : hostMeter(this.hostMeter)
  }

  // how long a pace lasts from `beat` in those bars
  private paceLength(patch: PatchJSON, pace: PaceId, beat = 0): number {
    return paceLength(this.meter(patch), pace, beat)
  }

  stepProgress: Player["stepProgress"] = () => {
    const event = this.delivering
    const patch = this.patch
    if (event === null || event.step === null || patch === null) return null
    if (patch.steps[event.step] === undefined) return null
    const lengthBeats = this.paceLength(
      patch,
      stepPace(patch, event.step),
      this.stepBeat ?? 0,
    )
    return {
      step: event.step,
      time: Math.min(1, Math.max(0, event.beatInStep / lengthBeats)),
      lengthBeats,
    }
  }

  /**
   * How far through `step` the host's position is, as SequencerPlayer.playhead
   * answers: from where native says the step began, over its length. Held, the
   * step starts over each round; else it stops at the end, where the next
   * snapshot's step takes over (a position drawn a snapshot past the end
   * would otherwise restart the arc). Null when the host isn't playing, or
   * for any step but the engine's.
   */
  playhead: Player["playhead"] = (step) => {
    const patch = this.patch
    if (
      !this.sounding() ||
      this.step !== step ||
      this.stepBeat === null ||
      patch === null ||
      patch.steps[step] === undefined
    )
      return null
    const along =
      (this.position.beat(this.now()) - this.stepBeat) /
      this.paceLength(patch, stepPace(patch, step), this.stepBeat)
    return this.actions.hold
      ? Math.max(0, along) % 1
      : Math.min(1, Math.max(0, along))
  }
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

  // a new array only when a dot moved, so observers of unchanged dots
  // aren't woken by every snapshot
  private showDots(
    voiceDots: number[] | null,
    playingDots: (number | null)[] | null,
  ) {
    if (!sameList(voiceDots, this.voiceDots)) this.voiceDots = voiceDots
    if (!sameList(playingDots, this.playingDots)) this.playingDots = playingDots
  }
}

const sameMeter = (a: HostMeterInfo | null, b: HostMeterInfo | null) =>
  a === b ||
  (a !== null &&
    b !== null &&
    a.numerator === b.numerator &&
    a.denominator === b.denominator &&
    a.anchor === b.anchor &&
    a.bar === b.bar)

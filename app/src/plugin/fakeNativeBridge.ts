/**
 * A fake native bridge for the browser loop and tests: what the VST3
 * shell's control side (plugin/EditorBridge.cpp) does, minus the sound. It
 * keeps the same session, request-order, revision and resync rules, and
 * additionally runs a transport (capability "transportCommands", which
 * native gains in #427) that steps through the patch's steps at its tempo,
 * one step a beat. It records every wire message it was sent, for tests.
 * Host MIDI (#428): it checks auditions as native does (sounding nothing)
 * and `input` stands in for the host's MIDI input, stamped as native
 * stamps it; after `close` it is held while the recorder is armed, for the
 * next editor, as native holds it. A patch the browser's file checks refuse
 * is refused ("invalid", then a resync), as native's full validation (#429)
 * refuses it. Host parameters (#430): `automate` stands in for the DAW's
 * automation (a `controls` push only when something changed), and
 * `hostGestures` records the gestures native would send the DAW for the
 * editor's changes (only values that changed). Voice outputs (#464): it
 * keeps a role and link as native does (`voiceOutput`, then `outputs`),
 * with `outputs` options standing in for the other instances in the set
 * and `setOutputs` for a change made elsewhere (an output linking to it).
 * Audition sound (#466): it hands the editor a shared buffer of its own, as
 * native posts one, takes `auditionAudio` chunks out of it with native's
 * checks (`auditionSound` keeps what it took, silent); a snapshot after
 * `ready` carries the sample rate, as
 * native's first one does. Voice ports (#516): `voicePorts` options stand in
 * for the computer's MIDI ports and the saved choices, and `setAvailablePorts`
 * for a port added or removed; as native, it pushes `voicePorts` after a choice
 * and after a refresh that found something different. Instance theme
 * (#569): the `theme` option is the instance's saved choice, kept as native
 * keeps it (`theme`), and `restoreTheme` a restore that changed it. More
 * host parameters and CC bindings (#570): `automateSettings` stands in for
 * the DAW automating
 * Pace, Notes per step or Sync voices (an automation `patch` push),
 * `hostCC` for a CC on the host's track (a learn, or the bound parameters
 * moving), and a drag's changes are one gesture while `pointer` is down.
 *
 * Part of the product, not a test toy (plugin/PLAN.md, "Three loops"): keep
 * it in step with nativeBridge.ts and EditorBridge.cpp. Dev builds install
 * it from plugin/startEditor.tsx; production plugin builds never contain it
 * (import.meta.env.DEV gate, checked by pluginBundleCheck).
 */
import {
  createActions,
  type EngineActions,
  FILE_FORMAT,
  FILE_VERSION,
  PatchJSON,
  parseFile,
  StepIndex,
} from "@midiseq/core"
import {
  AUDITION_MAX_EVENTS,
  AUDITION_MAX_SECONDS,
  AUDITION_SLOT_FRAMES,
  AUDITION_SLOTS,
  AuditionWireEvent,
  BRIDGE_PROTOCOL,
  BridgeCapability,
  type CCBindingsInfo,
  EditorWire,
  ErrorCode,
  HOST_PACES,
  HOST_PARAMS,
  type HostParam,
  InputWireEvent,
  isDragName,
  MAX_INSTANCE_NUMBER,
  NativeBridge,
  NativeControls,
  NativeMessage,
  OutputsInfo,
  THEME_MAX_BYTES,
  VoicePortsInfo,
} from "./nativeBridge"

export interface FakeNativeBridgeOptions {
  /** the plugin's saved state, as a restored Live set would have it */
  patch?: PatchJSON | null
  /** what `ready` advertises; native's #426 set plus transport commands */
  capabilities?: BridgeCapability[]
  /** the protocol `ready` claims, to test a mismatch */
  protocol?: number
  /** never answers `hello`, as a dead native side wouldn't */
  silent?: boolean
  /**
   * Delivers native's replies; a macrotask by default, as a webview message
   * would arrive. Tests pass a synchronous one.
   */
  deliver?: (run: () => void) => void
  /** the transport's timer; tests pass fakes */
  setInterval?: (run: () => void, ms: number) => unknown
  clearInterval?: (handle: unknown) => void
  /** this instance's role and links, and the set's other mains (#464) */
  outputs?: Partial<OutputsInfo>
  /** the computer's MIDI ports and the saved choices (#516) */
  voicePorts?: Partial<VoicePortsInfo>
  /** the instance's saved theme choice (#569); none by default */
  theme?: Record<string, unknown> | null
}

/** A fresh instance as native has it: main 1, nothing linked. */
/** A computer with two ports (#516). */
export const FAKE_VOICE_PORTS: VoicePortsInfo = {
  available: ["Port A", "Port B"],
  voices: [null, null, null, null],
}

export const FAKE_OUTPUTS: OutputsInfo = {
  instance: 1,
  role: "main",
  main: null,
  voice: 0,
  link: null,
  linkedVoices: [],
  mains: [1],
}

export const FAKE_CAPABILITIES: BridgeCapability[] = [
  "patch",
  "actions",
  "listening",
  "panic",
  "transportSnapshots",
  "transportCommands",
  "audition",
  "input",
  "hostParameters",
  "dragFiles",
  "voiceOutputs",
  "auditionAudio",
  "ownPlay",
  "voicePorts",
  "instanceTheme",
  "gestureSpans",
  "ccBindings",
]

// Each host parameter's plain range (plugin/HostParams.h), for a CC's value
// as native maps it: plain = min + round(value / 127 * (max - min)).
const PARAM_RANGES: Record<HostParam, [number, number]> = {
  hold: [0, 1],
  sync: [0, 1],
  flip: [0, 1],
  transpose: [0, 1],
  mute1: [0, 1],
  mute2: [0, 1],
  mute3: [0, 1],
  mute4: [0, 1],
  solo: [0, 4],
  accent: [1, 64],
  pace: [0, HOST_PACES.length - 1],
  notesPerStep: [1, 4],
  syncVoices: [0, 1],
}

/** The rate the fake's host runs at (#466). */
export const FAKE_SAMPLE_RATE = 48000

/** EngineRunner::kInputRing: the input native holds while no editor is open. */
export const FAKE_INPUT_RING = 2048

const isInteger = (value: unknown, from: number, to: number) =>
  Number.isInteger(value) &&
  (value as number) >= from &&
  (value as number) <= to

/** EditorBridge.cpp's ParseAuditionEvents, as a check. */
const auditionEventOk = (event: AuditionWireEvent) =>
  Number.isFinite(event.beat) &&
  event.beat >= 0 &&
  event.beat <= 64 &&
  (event.type === "cc"
    ? event.voice === undefined || isInteger(event.voice, 0, 3)
    : (event.type === "noteOn" || event.type === "noteOff") &&
      isInteger(event.voice, 0, 3)) &&
  isInteger(event.channel, 1, 16) &&
  isInteger(event.number, 0, 127) &&
  isInteger(event.value, event.type === "noteOn" ? 1 : 0, 127) &&
  (event.type === "cc" || event.source === undefined) &&
  (event.source === undefined ||
    event.source === "step" ||
    event.source === "modulation" ||
    event.source === "mod")

export class FakeNativeBridge implements NativeBridge {
  readonly protocol = BRIDGE_PROTOCOL
  /** every message the editor sent, in order */
  readonly sent: EditorWire[] = []
  patch: PatchJSON | null
  revision = 0
  epoch = 0
  controls: NativeControls = {
    actions: createActions(),
    solo: null,
    muted: [],
    accentAmount: 20,
  }
  /** the role and links native pushes (#464) */
  outputs: OutputsInfo
  /** the ports and choices native pushes (#516) */
  voicePorts: VoicePortsInfo
  /** the instance's theme choice as native saves it (#569); null: none */
  theme: Record<string, unknown> | null
  /** what a refresh finds: `setAvailablePorts` */
  private computerPorts: string[]
  /** the host gestures native would have sent the DAW (#430), in order: one
   * per change, or one per parameter while the pointer is down (#570) */
  readonly hostGestures: string[] = []
  /** the CC bindings and the learn native holds (#570) */
  ccBindings: CCBindingsInfo = { bindings: [], learning: null }
  // #570: the editor's pointer, and the gestures it holds open
  private pointerDown = false
  private readonly heldGestures = new Set<string>()
  private session = ""
  private sessions = 0
  private lastRequest = 0
  private resyncedAt = -1
  private readonly capabilities: BridgeCapability[]
  private readonly claimedProtocol: number
  private readonly silent: boolean
  private readonly listeners = new Set<(message: unknown) => void>()
  private readonly deliver: (run: () => void) => void
  private readonly startTimer: (run: () => void, ms: number) => unknown
  private readonly stopTimer: (handle: unknown) => void
  private timer: unknown = null
  private playing = false
  private paused = false
  private step: StepIndex | null = null
  private beat = 0

  constructor(options: FakeNativeBridgeOptions = {}) {
    this.patch = options.patch ?? null
    this.capabilities = options.capabilities ?? FAKE_CAPABILITIES
    this.claimedProtocol = options.protocol ?? BRIDGE_PROTOCOL
    this.silent = options.silent ?? false
    this.outputs = { ...FAKE_OUTPUTS, ...options.outputs }
    this.voicePorts = { ...FAKE_VOICE_PORTS, ...options.voicePorts }
    this.computerPorts = this.voicePorts.available
    this.theme = options.theme ?? null
    this.audioBuffer = this.capabilities.includes("auditionAudio")
      ? new ArrayBuffer(AUDITION_SLOTS * AUDITION_SLOT_FRAMES * 2 * 4)
      : null
    this.deliver = options.deliver ?? ((run) => setTimeout(run, 0))
    this.startTimer =
      options.setInterval ?? ((run, ms) => globalThis.setInterval(run, ms))
    this.stopTimer =
      options.clearInterval ??
      ((handle) =>
        globalThis.clearInterval(handle as ReturnType<typeof setInterval>))
  }

  auditionBuffer() {
    return this.session === "" ? null : this.audioBuffer
  }

  subscribe(listener: (message: unknown) => void) {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  /** what native pushes on its own, e.g. a restored state */
  push(message: NativeMessage) {
    this.deliver(() => {
      for (const listener of [...this.listeners]) listener(message)
    })
  }

  /**
   * Host MIDI input reaching the plug-in: `data` as native stamps it, on the
   * fake transport's step while it plays (`beatInStep` given), else on none.
   */
  input(data: [number, number, number][], beatInStep = 0) {
    // as native (#472): armed, the sequence sits out the host's play, so
    // input is on no step and the recorder uses its target
    const sequencing = this.playing && !this.recording.armed
    const events: InputWireEvent[] = data.map((bytes) => ({
      data: bytes,
      step: sequencing ? this.step : null,
      beatInStep: sequencing ? beatInStep : 0,
      beat: this.beat,
      epoch: this.epoch,
    }))
    if (this.session !== "") this.push({ type: "input", events })
    // as native: with no editor, held while armed (its input ring, full at
    // FAKE_INPUT_RING, counted), else dropped
    else if (this.recording.armed)
      for (const event of events)
        if (this.held.length < FAKE_INPUT_RING) this.held.push(event)
        else this.inputOverflow += 1
  }

  /** the editor closed (native's CloseWindow): its session ends */
  close() {
    this.session = ""
    this.pointerDown = false
    this.heldGestures.clear()
    this.ccBindings = { ...this.ccBindings, learning: null }
  }

  /** the recorder's arm state, as the editor last sent it */
  recording = { armed: false, target: 0 }
  /** input dropped because the held input filled up */
  inputOverflow = 0
  private held: InputWireEvent[] = []

  /** the auditions native was asked to play, in order */
  readonly auditions: {
    step: number
    lengthBeats: number
    events: number
    audio?: number
  }[] = []
  /** the audition sound native took (#466): each chunk, as copied */
  readonly auditionSound: {
    audition: number
    at: number
    total: number
    samples: Float32Array
  }[] = []
  /** the shared buffer native posts the page (#466); null: none */
  readonly audioBuffer: ArrayBuffer | null
  // the audition whose chunks are taken, 0 none (AuditionSound::Begin)
  private expectAudio = 0
  /** the steps dragged out of the editor: file name and decoded size */
  readonly drags: { name: string; bytes: number }[] = []

  /**
   * The DAW automating host parameters (#430): native adopts what differs
   * and, as EditorBridge::AdoptHostControls does, pushes `controls` only
   * when something changed and an editor is connected.
   */
  automate(controls: Partial<NativeControls>) {
    const next: NativeControls = {
      ...this.controls,
      ...controls,
      actions: { ...this.controls.actions, ...controls.actions },
    }
    if (JSON.stringify(next) === JSON.stringify(this.controls)) return
    this.controls = next
    if (this.session !== "") this.push({ type: "controls", controls: next })
  }

  /**
   * The role or links changed outside this editor (#464: an output linked
   * to this main, its main stopped): native pushes `outputs` at its next
   * idle tick, when an editor is connected.
   */
  setOutputs(outputs: Partial<OutputsInfo>) {
    this.outputs = { ...this.outputs, ...outputs }
    if (this.session !== "" && this.capabilities.includes("voiceOutputs"))
      this.push({ type: "outputs", outputs: this.outputs })
  }

  /** a voice output's link as native works it out (VoiceLinks StateOf) */
  /** A restore that changed the instance's theme (#569), as native pushes it. */
  restoreTheme(theme: Record<string, unknown> | null) {
    this.theme = theme
    if (this.session !== "" && this.capabilities.includes("instanceTheme"))
      this.push({ type: "theme", theme })
  }

  /** A port added or removed on the computer: seen at the next refresh (#516). */
  setAvailablePorts(ports: string[]) {
    this.computerPorts = ports
  }

  private linkState(main: number | null): OutputsInfo["link"] {
    if (main === null || !this.outputs.mains.includes(main))
      return "mainMissing"
    return this.playing ? "linked" : "mainStopped"
  }

  /**
   * The DAW automating a patch setting (#570: Pace, Notes per step, Sync
   * voices): as EditorBridge::AdoptHostSettings, native edits its patch at a
   * new revision and pushes it marked `automation`, only when it changed.
   */
  automateSettings(
    settings: Partial<
      Pick<PatchJSON, "pace" | "maxNotesPerStep" | "syncVoices">
    >,
  ) {
    if (this.patch === null) return
    const next = { ...this.patch, ...settings }
    if (JSON.stringify(next) === JSON.stringify(this.patch)) return
    this.patch = next
    this.revision += 1
    if (this.session !== "")
      this.push({
        type: "patch",
        revision: this.revision,
        patch: next,
        automation: true,
      })
  }

  /**
   * A CC from the host's track (#570), `channel` 1 to 16: to the recorder
   * as `input`, and, as CcBindings does, the next one binds while a learn
   * is armed, else every parameter bound to it moves (`controls` or an
   * automation `patch`) and the host is told (a gesture).
   */
  hostCC(channel: number, cc: number, value: number) {
    this.input([[0xb0 | (channel - 1), cc, value]])
    const { learning } = this.ccBindings
    if (learning !== null) {
      this.ccBindings = {
        bindings: [
          ...this.ccBindings.bindings.filter(
            (each) =>
              each.param !== learning &&
              (each.channel !== channel || each.cc !== cc),
          ),
          { param: learning, channel, cc },
        ].sort((a, b) => a.param - b.param),
        learning: null,
      }
      if (this.session !== "")
        this.push({ type: "ccBindings", ccBindings: this.ccBindings })
      return
    }
    for (const binding of this.ccBindings.bindings) {
      if (binding.channel !== channel || binding.cc !== cc) continue
      const param = HOST_PARAMS[binding.param]
      const [min, max] = PARAM_RANGES[param]
      const plain = min + Math.round((value / 127) * (max - min))
      this.hostGestures.push(param)
      if (param === "pace") this.automateSettings({ pace: HOST_PACES[plain] })
      else if (param === "notesPerStep")
        this.automateSettings({ maxNotesPerStep: plain })
      else if (param === "syncVoices")
        this.automateSettings({ syncVoices: plain === 1 })
      else if (param === "solo")
        this.automate({ solo: plain === 0 ? null : ((plain - 1) as 0) })
      else if (param === "accent") this.automate({ accentAmount: plain })
      else if (param.startsWith("mute")) {
        const voice = Number(param.slice(4)) - 1
        const muted = this.controls.muted.filter((each) => each !== voice)
        this.automate({
          muted: plain === 1 ? [...muted, voice as 0].sort() : muted,
        })
      } else
        this.automate({
          actions: { ...this.controls.actions, [param]: plain === 1 },
        })
    }
  }

  // a gesture for an editor change of `param`: one per change, or, while
  // the pointer is down, one per parameter until it goes up (#570)
  private gesture(param: string) {
    if (this.pointerDown && this.heldGestures.has(param)) return
    if (this.pointerDown) this.heldGestures.add(param)
    this.hostGestures.push(param)
  }

  /** native's patch changed natively (a restored state, a preset) */
  restore(patch: PatchJSON) {
    this.patch = patch
    this.revision += 1
    this.push({ type: "patch", revision: this.revision, patch })
  }

  send(message: EditorWire) {
    this.sent.push(message)
    if (message.type === "hello") {
      if (this.silent) return
      const accepted = message.protocol === this.claimedProtocol
      this.sessions += 1
      this.session = accepted ? `fake-${this.sessions}` : ""
      this.lastRequest = 0
      this.resyncedAt = -1
      // a new page: the old one's pointer is up and its learn over (#570).
      // Before `ready`, as EditorBridge::Hello: it says no learn is armed
      this.pointerDown = false
      this.heldGestures.clear()
      this.ccBindings = { ...this.ccBindings, learning: null }
      this.push({
        type: "ready",
        protocol: this.claimedProtocol,
        session: this.session,
        capabilities: this.capabilities,
        revision: this.revision,
        epoch: this.epoch,
        patch: this.patch,
        controls: this.controls,
        recording: { ...this.recording },
        ...(this.capabilities.includes("voiceOutputs")
          ? { outputs: this.outputs }
          : {}),
        ...(this.capabilities.includes("voicePorts")
          ? { voicePorts: this.voicePorts }
          : {}),
        ...(this.capabilities.includes("instanceTheme")
          ? { theme: this.theme }
          : {}),
        ...(this.capabilities.includes("ccBindings")
          ? { ccBindings: this.ccBindings }
          : {}),
      })
      // native's first snapshot, with the rate an audition renders at
      if (accepted && this.capabilities.includes("auditionAudio")) this.report()
      // what native held while no editor was open: at its next idle tick,
      // a task after `ready` (the editor's store subscribes before then)
      if (accepted && this.held.length > 0) {
        const events = this.held
        this.held = []
        setTimeout(() => this.push({ type: "input", events }), 0)
      }
      return
    }
    if (this.session === "" || message.session !== this.session) {
      this.error(message.requestId, "session", "Not this editor's session")
      return
    }
    if (message.requestId <= this.lastRequest) {
      this.error(message.requestId, "order", "Request ID not above the last")
      return
    }
    this.lastRequest = message.requestId
    const ack = () =>
      this.push({
        type: "ack",
        requestId: message.requestId,
        revision: this.revision,
        epoch: this.epoch,
      })
    switch (message.type) {
      case "patch":
        if (message.baseRevision !== this.revision) {
          this.error(message.requestId, "stale", "Built on an old revision")
          if (this.resyncedAt !== this.revision) this.resync()
          return
        }
        {
          // native's full validation (#429): the document through the
          // browser's own file checks, as EditorBridge::HandlePatch runs it
          // (PrepareDocument); refused on its base, so a resync follows
          // (RefusedOnBase), or every later edit would be stale
          const checked = parseFile(
            JSON.stringify({
              format: FILE_FORMAT,
              version: FILE_VERSION,
              patch: message.patch,
            }),
          )
          if (!checked.ok) {
            this.error(
              message.requestId,
              "invalid",
              `The patch is not a valid patch: ${checked.error}`,
            )
            this.resyncedAt = -1
            this.resync()
            return
          }
        }
        // #570: a patch setting that is a host parameter, changed, is a gesture
        if (this.patch !== null) {
          if (this.patch.pace !== message.patch.pace) this.gesture("pace")
          if (this.patch.maxNotesPerStep !== message.patch.maxNotesPerStep)
            this.gesture("notesPerStep")
          if (this.patch.syncVoices !== message.patch.syncVoices)
            this.gesture("syncVoices")
        }
        this.patch = message.patch
        this.revision += 1
        ack()
        return
      case "resync":
        // as native: its patch when it has one, else an ack
        if (this.patch === null) ack()
        else this.resync()
        return
      case "actions":
        for (const [name, held] of Object.entries(message.actions))
          if (this.controls.actions[name as keyof EngineActions] !== held)
            this.gesture(name)
        this.controls = {
          ...this.controls,
          actions: { ...this.controls.actions, ...message.actions },
        }
        ack()
        return
      case "listening":
        for (const voice of [0, 1, 2, 3] as const)
          if (
            this.controls.muted.includes(voice) !==
            message.muted.includes(voice)
          )
            this.gesture(`mute${voice + 1}`)
        if (this.controls.solo !== message.solo) this.gesture("solo")
        this.controls = {
          ...this.controls,
          solo: message.solo,
          muted: [...message.muted],
        }
        ack()
        return
      case "accentAmount":
        if (this.controls.accentAmount !== message.amount)
          this.gesture("accent")
        this.controls = { ...this.controls, accentAmount: message.amount }
        ack()
        return
      case "transport":
        if (this.capabilities.includes("transportCommands")) {
          this.transport(message.command, message.from)
          ack()
          return
        }
        if (!this.capabilities.includes("ownPlay")) break
        // as native's own play (#473): the fake's host never plays, so
        // play and stop always run; no pause, and none while armed
        if (message.command === "pause") break
        if (message.command === "play" && this.recording.armed) {
          this.error(message.requestId, "unsupported", "Record is armed")
          return
        }
        this.transport(message.command, message.from)
        ack()
        return
      case "queueStep":
        if (!this.capabilities.includes("transportCommands")) break
        if (message.epoch !== this.epoch) {
          this.error(message.requestId, "stale", "Queued in an old epoch")
          return
        }
        if (this.playing) this.step = message.step as StepIndex
        ack()
        return
      case "previewStep":
        if (!this.capabilities.includes("audition")) break
        if (
          !isInteger(message.step, 0, 63) ||
          !Number.isFinite(message.lengthBeats) ||
          message.lengthBeats <= 0 ||
          message.lengthBeats > 64 ||
          !Array.isArray(message.events)
        ) {
          this.error(message.requestId, "malformed", "Bad audition")
          return
        }
        if (message.events.length > AUDITION_MAX_EVENTS) {
          this.error(message.requestId, "limit", "Too many audition events")
          return
        }
        if (!message.events.every(auditionEventOk)) {
          this.error(message.requestId, "malformed", "Bad audition event")
          return
        }
        if (
          message.audio !== undefined &&
          !isInteger(message.audio, 1, Number.MAX_SAFE_INTEGER)
        ) {
          this.error(message.requestId, "malformed", "Bad audition audio")
          return
        }
        this.auditions.push({
          step: message.step,
          lengthBeats: message.lengthBeats,
          events: message.events.length,
          ...(message.audio === undefined ? {} : { audio: message.audio }),
        })
        this.expectAudio = message.audio ?? 0
        ack()
        return
      case "stopPreview":
        if (!this.capabilities.includes("audition")) break
        this.expectAudio = 0
        ack()
        return
      case "auditionAudio": {
        if (!this.capabilities.includes("auditionAudio")) break
        // EditorBridge::HandleAuditionAudio and AuditionSound::Chunk
        const { audition, slot, at, frames, total, sampleRate } = message
        if (
          !isInteger(audition, 1, Number.MAX_SAFE_INTEGER) ||
          !isInteger(slot, 0, AUDITION_SLOTS - 1) ||
          !isInteger(frames, 1, AUDITION_SLOT_FRAMES) ||
          !isInteger(total, 1, Math.ceil(AUDITION_MAX_SECONDS * sampleRate)) ||
          !isInteger(at, 0, total - frames)
        ) {
          this.error(message.requestId, "malformed", "Bad audition chunk")
          return
        }
        if (audition !== this.expectAudio || sampleRate !== FAKE_SAMPLE_RATE) {
          this.error(message.requestId, "stale", "Not the audition playing now")
          return
        }
        const memory = new Float32Array(this.audioBuffer ?? new ArrayBuffer(0))
        const from = slot * AUDITION_SLOT_FRAMES * 2
        this.auditionSound.push({
          audition,
          at,
          total,
          samples: memory.slice(from, from + frames * 2),
        })
        ack()
        return
      }
      case "recording":
        if (!this.capabilities.includes("input")) break
        if (
          typeof message.armed !== "boolean" ||
          !isInteger(message.target, 0, 63)
        ) {
          this.error(message.requestId, "malformed", "Bad recording state")
          return
        }
        this.recording = { armed: message.armed, target: message.target }
        ack()
        if (this.playing) this.report() // armed hides the playhead (#472)
        return
      case "dragMidi":
        if (!this.capabilities.includes("dragFiles")) break
        if (typeof message.name !== "string" || !isDragName(message.name)) {
          this.error(message.requestId, "malformed", "Bad drag file name")
          return
        }
        // native writes a temp file and starts the system drag; the fake
        // keeps what it would have written
        this.drags.push({
          name: message.name,
          bytes: atob(message.midi).length,
        })
        ack()
        return
      case "voiceOutput": {
        if (!this.capabilities.includes("voiceOutputs")) break
        // EditorBridge.cpp's checks
        if (
          (message.role !== "main" && message.role !== "voiceOutput") ||
          !(
            message.main === null ||
            isInteger(message.main, 1, MAX_INSTANCE_NUMBER)
          ) ||
          !isInteger(message.voice, 0, 3)
        ) {
          this.error(message.requestId, "malformed", "Bad voiceOutput")
          return
        }
        const { instance } = this.outputs
        const output = message.role === "voiceOutput"
        // as PuncherDev::SetRole: an output is no main, and never its own
        const main = output && message.main === instance ? null : message.main
        const mains = this.outputs.mains.filter((each) => each !== instance)
        if (!output) mains.push(instance)
        mains.sort((a, b) => a - b)
        ack()
        this.outputs = {
          ...this.outputs,
          role: message.role,
          main: output ? main : null,
          voice: output ? message.voice : 0,
          mains,
          link: null,
          linkedVoices: output ? [] : this.outputs.linkedVoices,
        }
        this.outputs.link = output ? this.linkState(main) : null
        this.push({ type: "outputs", outputs: this.outputs })
        return
      }
      case "voicePort":
        if (!this.capabilities.includes("voicePorts")) break
        // EditorBridge.cpp's checks
        if (
          !isInteger(message.voice, 0, 3) ||
          !(
            message.port === null ||
            (typeof message.port === "string" &&
              message.port !== "" &&
              new TextEncoder().encode(message.port).length <= 128)
          )
        ) {
          this.error(message.requestId, "malformed", "Bad voicePort")
          return
        }
        ack()
        this.voicePorts = {
          ...this.voicePorts,
          voices: this.voicePorts.voices.map((each, voice) =>
            voice === message.voice ? message.port : each,
          ),
        }
        this.push({ type: "voicePorts", ports: this.voicePorts })
        return
      case "theme":
        if (!this.capabilities.includes("instanceTheme")) break
        // EditorBridge.cpp's checks: an object, at most THEME_MAX_BYTES
        if (
          typeof message.theme !== "object" ||
          message.theme === null ||
          Array.isArray(message.theme) ||
          new TextEncoder().encode(JSON.stringify(message.theme)).length >
            THEME_MAX_BYTES
        ) {
          this.error(message.requestId, "malformed", "Bad theme")
          return
        }
        this.theme = { ...message.theme }
        ack()
        return
      case "refreshVoicePorts":
        if (!this.capabilities.includes("voicePorts")) break
        ack()
        if (
          this.computerPorts.join("\n") !== this.voicePorts.available.join("\n")
        ) {
          this.voicePorts = {
            ...this.voicePorts,
            available: this.computerPorts,
          }
          this.push({ type: "voicePorts", ports: this.voicePorts })
        }
        return
      case "pointer":
        if (!this.capabilities.includes("gestureSpans")) break
        this.pointerDown = message.down
        if (!message.down) this.heldGestures.clear()
        ack()
        return
      case "bindCC":
      case "unbindCC": {
        if (!this.capabilities.includes("ccBindings")) break
        if (!isInteger(message.param, 0, HOST_PARAMS.length - 1)) {
          this.error(message.requestId, "malformed", "Bad parameter")
          return
        }
        const { param } = message
        const learning = this.ccBindings.learning
        if (message.type === "unbindCC")
          this.ccBindings = {
            bindings: this.ccBindings.bindings.filter(
              (each) => each.param !== param,
            ),
            learning: learning === param ? null : learning,
          }
        else
          this.ccBindings = {
            ...this.ccBindings,
            learning: message.learn
              ? param
              : learning === param
                ? null
                : learning,
          }
        ack()
        this.push({ type: "ccBindings", ccBindings: this.ccBindings })
        return
      }
      case "panic":
        if (this.playing) this.transport("stop", null)
        this.expectAudio = 0
        ack()
        return
      default:
        // selected voice and settings: native keeps them; nothing to sound
        ack()
        return
    }
    this.error(message.requestId, "unsupported", `No ${message.type} yet`)
  }

  private resync() {
    this.resyncedAt = this.revision
    if (this.patch !== null)
      this.push({ type: "patch", revision: this.revision, patch: this.patch })
  }

  private error(requestId: number, code: ErrorCode, message: string) {
    this.push({
      type: "error",
      requestId,
      code,
      message,
      revision: this.revision,
    })
  }

  private transport(
    command: "play" | "pause" | "stop",
    from: StepIndex | null,
  ) {
    this.halt()
    if (command === "play") {
      if (!this.paused || from !== null) {
        this.step = from ?? (0 as StepIndex)
        this.beat = 0
        this.epoch += 1
      }
      this.playing = true
      this.paused = false
      const tempo = this.patch?.tempo ?? 120
      this.timer = this.startTimer(() => this.advance(), 60_000 / tempo)
    } else if (command === "pause") {
      this.paused = this.playing
    } else {
      this.playing = false
      this.paused = false
      this.step = null
      this.beat = 0
      this.epoch += 1
    }
    this.report()
  }

  private advance() {
    const steps = Math.max(1, this.patch?.steps.length ?? 1)
    this.step = (((this.step ?? -1) + 1) % steps) as StepIndex
    this.beat += 1
    this.report()
  }

  private halt() {
    if (this.timer !== null) this.stopTimer(this.timer)
    this.timer = null
  }

  private report() {
    this.push({
      type: "transport",
      epoch: this.epoch,
      // as native: armed, the sequence isn't playing whatever the host does
      playing: this.playing && !this.recording.armed,
      paused: this.paused,
      // the fake's host never plays: its play is the fake's own (#473)
      host: false,
      step: this.step,
      beat: this.beat,
      voiceDots: null,
      playingDots: null,
      tempo: this.patch?.tempo ?? 120,
      auditioning: false,
      ...(this.capabilities.includes("auditionAudio")
        ? { sampleRate: FAKE_SAMPLE_RATE }
        : {}),
      // a step a beat here, started on the beat the snapshot reports
      age: 0,
      stepBeat: this.step === null ? null : this.beat,
      cycle: null,
      // no host signature: the patch's own play (#457)
      meter: null,
    })
  }

  /** stops the transport's timer */
  dispose() {
    this.halt()
    this.listeners.clear()
  }
}

/**
 * The editor's side of the native bridge, protocol 1: the messages the VST3
 * plugin's webview editor exchanges with the native control side, how the
 * editor finds a transport for them, and the connection (handshake,
 * session, request IDs) every message goes through.
 *
 * The native end is plugin/EditorBridge.{h,cpp} (#426), carried by the
 * WebView2 transport in ./webviewBridge.ts; the fake (./fakeNativeBridge.ts)
 * is what the browser loop and tests run against. All three must change
 * together (plugin/PLAN.md, "Three loops").
 *
 * Contract (plugin/PLAN.md, "Architecture"):
 * - Native state is authoritative. `ready` carries native's patch, revision,
 *   transport epoch and controls; the editor adopts them. Edits name the
 *   revision they build on (`baseRevision`); native refuses a stale one and
 *   resyncs the editor with its own patch, once per revision.
 * - An `ack` is sent only once the request is in effect natively (the patch
 *   is held by the native engine), and carries the revision and epoch it
 *   took effect at.
 * - Native never echoes an accepted edit, and the editor never sends back a
 *   patch it adopted from native: no feedback loop.
 * - Every editor message after `hello` carries the session from `ready` and
 *   a request ID that rises strictly within the session. A message from an
 *   older page (a closed editor, a reload) has the wrong session and is
 *   refused.
 * - The editor is never in the timing path: native plays, synced to the
 *   host. Transport and diagnostics are throttled snapshots.
 * - Capabilities say which optional messages native acts on; it answers the
 *   rest with an `unsupported` error. Native follows the host transport
 *   (#427) and so has no transport commands; the fake has them, so the
 *   browser loop can show a playing editor.
 * - Host MIDI (#428): native forwards the plug-in's host MIDI input as
 *   `input` messages, each stamped on the process thread with the step and
 *   beats into it at its sample; the editor hands them to its MIDIInput, so
 *   its MIDIRecorder records against the host's timeline. The editor sends
 *   the recorder's arm state (`recording`); while armed with no editor
 *   open, native holds the input, and `ready.recording` re-arms the next
 *   editor before that input arrives, so a take survives closing. Audition
 *   (`previewStep`) carries the step's events, worked out here with the
 *   core's stepEvents as the browser's player does; native plays them out
 *   of the host's MIDI out while the host is stopped.
 * - Host parameters (#430, plugin/HostParams.h): the actions, the four
 *   mutes, solo and the accent amount are also the DAW's automatable
 *   parameters. An editor change of one goes out as before (`actions`,
 *   `listening`, `accentAmount`) and native turns it into the host gesture
 *   that records automation. The host's automation of them comes back as a
 *   `controls` message, which the editor adopts without sending anything
 *   back (no loop); native sends one only when the value differs from what
 *   it holds, so the host echoing an editor gesture reaches nobody.
 * - Voice outputs (#464, plugin/VoiceLinks.h): an instance is a main (its
 *   pattern, every voice out) or a voice output, which plays one voice of a
 *   main it links to by instance number, so a DAW track can take that voice
 *   alone. The editor asks with `voiceOutput`; native acks, then pushes
 *   `outputs` (also in `ready`) whenever the role, the link's state or a
 *   main's linked voices change. A voice output's editor is the small
 *   VoiceOutputPanel, a main has no editor of its own for it
 *   (the transport bar menu that made one was removed, #513).
 * - Audition sound (#466, plugin/AuditionSound.h): with "auditionAudio",
 *   the editor renders a step's audition with the browser's built-in sound
 *   (audio/auditionRender.ts) and native plays it on the stereo output. The
 *   samples never cross as JSON: native posts a WebView2 shared buffer of
 *   AUDITION_SLOTS slots to the page (`auditionBuffer` on the transport),
 *   the editor writes a chunk into a free slot and sends `auditionAudio`
 *   naming it, and reuses the slot once that message is answered
 *   (./auditionStream.ts). `previewStep.audio` says which audition's chunks
 *   follow; its `events` always go out as MIDI as well (#499).
 * - Voice ports (#516, plugin/VoicePorts.h): with "voicePorts", each voice can
 *   also go to a MIDI output port already on the computer, by name; Puncher
 *   opens them and creates none. The editor asks with `voicePort` and
 *   `refreshVoicePorts` (when its settings open); native acks, then pushes
 *   `voicePorts` (also in `ready`) when the choices or the ports change. Not
 *   the #464 "voice output", an instance's role: the two are unrelated.
 * - Instance theme (#569, plugin/StateChunk.h 'THEM'): with "instanceTheme",
 *   each instance keeps its own theme choice in its saved state, as every
 *   Puncher in a host shares one WebView2 local storage. `ready.theme` is
 *   the saved choice (null: none saved yet); the editor sends `theme` on
 *   every change, and native pushes `theme` when a restore changed it while
 *   the editor is open. Native keeps the object as is (at most
 *   THEME_MAX_BYTES of JSON), so the editor makes it whole (themeChoiceFrom).
 * - More host parameters and CC bindings (#570): the sequencer's Pace,
 *   Notes per step and Sync voices are host parameters too, but patch
 *   settings: the editor edits them in its patch as before, native makes
 *   the gesture, and the host's automation comes back as a `patch` marked
 *   `automation` (the editor keeps its undo history). With "gestureSpans"
 *   the editor sends `pointer` as its pointer goes down and up, so a drag is
 *   one host gesture. With "ccBindings" a host parameter can follow a CC
 *   from the host's track: `bindCC` arms (or stops) a learn of the next CC,
 *   `unbindCC` removes one, and native pushes `ccBindings` (also in `ready`).
 * - Instruments: a patch's `voice.program` is the voice's instrument for
 *   auditions (#466) and round-trips with the browser app. The plugin emits
 *   no program or bank changes as MIDI for it (issue #425).
 */
import {
  type EngineActions,
  type HostMeterInfo,
  MAX_NUMERATOR,
  PACES,
  type PaceId,
  type PatchJSON,
  SIGNATURE_DENOMINATORS,
  type StepIndex,
  type VoiceIndex,
} from "@midiseq/core"
import type { ThemeChoice } from "../theme/Theme"

/** Bumped on any incompatible message change; native and editor must agree. */
export const BRIDGE_PROTOCOL = 1

/**
 * Where the transport is installed on the editor's window before the
 * lookup: by ./webviewBridge.ts inside the plugin's WebView2, or by the dev
 * entry with the fake.
 */
export const BRIDGE_GLOBAL = "__PUNCHER_NATIVE_BRIDGE__"

/**
 * The largest editor message native takes, in UTF-8 bytes of its JSON
 * (plugin/EditorBridge.h kMaxMessageBytes). A patch is one message, never
 * chunked: the largest valid patch is far below this, so a bigger message
 * is refused with `limit` rather than split.
 */
export const BRIDGE_MAX_MESSAGE_BYTES = 16 * 1024 * 1024

/** What native may advertise in `ready.capabilities`. */
export type BridgeCapability =
  | "patch"
  | "actions"
  | "listening"
  | "panic"
  | "transportSnapshots"
  | "diagnostics"
  /**
   * play/pause/stop and queued steps from the editor: the fake's own
   * transport. Native follows the host (#427) and never advertises it: it
   * refuses play/pause/stop as unsupported, and accepts queued steps anyway.
   */
  | "transportCommands"
  /** previewStep / stopPreview through the plugin's MIDI out (#428) */
  | "audition"
  /** host MIDI input forwarded as `input` messages, and `recording` kept (#428) */
  | "input"
  /** the controls are host parameters; their automation arrives as `controls` (#430) */
  | "hostParameters"
  /** `dragMidi`: a step dragged out of the editor as a .mid file the host takes */
  | "dragFiles"
  /** `voiceOutput` and `outputs` (#464): mains and their voice outputs */
  | "voiceOutputs"
  /** `auditionAudio` and `previewStep.audio` (#466) */
  | "auditionAudio"
  /**
   * play and stop (no pause) run the sequence on native's own clock while
   * the host is stopped (#473); the host starting takes over, and a play
   * while it plays or while record is armed doesn't start. `transport.host`
   * says whose play it is.
   */
  | "ownPlay"
  /** `voicePort`, `refreshVoicePorts` and `voicePorts` (#516) */
  | "voicePorts"
  /** `theme`, and `ready.theme`: the instance's own theme (#569) */
  | "instanceTheme"
  /** `pointer`: a drag is one host gesture (#570) */
  | "gestureSpans"
  /** `bindCC`, `unbindCC` and `ccBindings` (#570) */
  | "ccBindings"

/**
 * The host parameters (plugin/HostParams.h, frozen: IDs never change), by
 * ID. The first ten are controls (#430); from Pace on, patch settings (#570).
 */
export const HOST_PARAMS = [
  "hold",
  "sync",
  "flip",
  "transpose",
  "mute1",
  "mute2",
  "mute3",
  "mute4",
  "solo",
  "accent",
  "pace",
  "notesPerStep",
  "syncVoices",
] as const
export type HostParam = (typeof HOST_PARAMS)[number]
/** A host parameter's ID (its index in HOST_PARAMS). */
export const hostParamId = (param: HostParam): number =>
  HOST_PARAMS.indexOf(param)
/** The Pace parameter's states, plain value order (HostParams.h kPaceStates):
 * shortest first, as a modulation's range runs (modulation.ts PACES_RISING). */
export const HOST_PACES: readonly PaceId[] = [...PACES].reverse()

/** One CC binding (#570): host parameter `param` follows `cc` on `channel`. */
export interface CCBinding {
  param: number
  /** 1 to 16 */
  channel: number
  /** 0 to 127 */
  cc: number
}

/** The CC bindings as native holds them, and the parameter learning one. */
export interface CCBindingsInfo {
  bindings: CCBinding[]
  learning: number | null
}

export type ErrorCode =
  /** not JSON, a wrong type or a value out of range */
  | "malformed"
  /** over a size or depth cap */
  | "limit"
  /** no session, or another session's */
  | "session"
  /** a request ID not above the last one */
  | "order"
  /** built on a revision or epoch native has moved past */
  | "stale"
  /** the patch failed the native engine's validation */
  | "invalid"
  /** a capability native doesn't have */
  | "unsupported"
  | "protocol"

/** What the editor sends; the connection adds `session` and `requestId`. */
export type EditorMessage =
  /** the whole patch, built on native's `baseRevision`; `engine` is the
   * same patch as the engine's MSQB `runtimePatch` message, base64 */
  | { type: "patch"; baseRevision: number; patch: PatchJSON; engine: string }
  /** asks native to send its patch again */
  | { type: "resync" }
  | {
      type: "transport"
      command: "play" | "pause" | "stop"
      from: StepIndex | null
    }
  | { type: "queueStep"; step: number; epoch: number }
  | {
      type: "previewStep"
      step: number
      /** the step's length in beats; native cuts the audition there (max 64) */
      lengthBeats: number
      /** at most AUDITION_MAX_EVENTS; sent as MIDI */
      events: AuditionWireEvent[]
      /** the audition whose sound follows in `auditionAudio` chunks (#466) */
      audio?: number
    }
  /**
   * One chunk of audition `audition`'s sound (#466): `frames` interleaved
   * stereo float32 frames at the start of shared-buffer slot `slot`, frames
   * `at` on of a clip `total` frames long, rendered at `sampleRate`.
   */
  | {
      type: "auditionAudio"
      audition: number
      slot: number
      at: number
      frames: number
      total: number
      sampleRate: number
    }
  | { type: "stopPreview" }
  /** the MIDIRecorder's arm state and target, kept natively (RecordState) */
  | { type: "recording"; armed: boolean; target: number }
  | { type: "actions"; actions: Partial<EngineActions> }
  | { type: "selectedVoice"; voice: VoiceIndex }
  /** listening controls, never written into the patch */
  | { type: "listening"; solo: VoiceIndex | null; muted: readonly VoiceIndex[] }
  | { type: "accentAmount"; amount: number }
  | { type: "sendModulationCCs"; send: boolean }
  | { type: "panic" }
  /**
   * A step dragged out of the editor: WebView2 can't carry a file out of the
   * page, so native writes `midi` (the .mid bytes, base64, at most
   * DRAG_MAX_MIDI_BYTES decoded) to a temp file named `name` and starts the
   * system drag of it (plugin/FileDrag.cpp) while the mouse is still down.
   */
  | { type: "dragMidi"; name: string; midi: string }
  /**
   * This instance's role (#464): a main, or a voice output playing `voice`
   * of the main numbered `main` (null: none chosen yet). For a main, native
   * keeps neither: its `outputs` then say main null, voice 0.
   */
  | {
      type: "voiceOutput"
      role: OutputRole
      main: number | null
      voice: VoiceIndex
    }
  /** voice `voice` also goes to MIDI port `port`, by name; null for none (#516) */
  | { type: "voicePort"; voice: VoiceIndex; port: string | null }
  /** asks native to read the computer's MIDI output ports again (#516) */
  | { type: "refreshVoicePorts" }
  /** this instance's theme choice, saved with it (#569) */
  | { type: "theme"; theme: ThemeChoice }
  /** the editor's pointer went down or up (#570): an edit while it is down
   * joins one host gesture, ended as it goes up */
  | { type: "pointer"; down: boolean }
  /** arms (learn true) or stops a learn: host parameter `param` binds the
   * next CC from the host's track (#570) */
  | { type: "bindCC"; param: number; learn: boolean }
  /** host parameter `param` follows no CC any more (#570) */
  | { type: "unbindCC"; param: number }

export type OutputRole = "main" | "voiceOutput"
/** A voice output's link: playing, its main gone (or never there), or its
 * main not playing (stopped, bypassed, or with no pattern yet). */
export type LinkState = "linked" | "mainMissing" | "mainStopped"
/** The highest instance number a voice output links to (StateChunk.h). */
export const MAX_INSTANCE_NUMBER = 64

/** This instance's role and links, as native pushes them (#464). */
export interface OutputsInfo {
  /** this instance's number, as host reports name it ("Puncher 2") */
  instance: number
  role: OutputRole
  /** a voice output's main; null for none */
  main: number | null
  voice: VoiceIndex
  /** a voice output's link; null for a main */
  link: LinkState | null
  /** a main's voices that a voice output plays, ascending */
  linkedVoices: VoiceIndex[]
  /** every main's number, ascending: what a voice output can link to */
  mains: number[]
}

/** The computer's MIDI ports and each voice's choice, as native pushes them
 * (#516). A choice that isn't in `available` is a saved port that's missing. */
export interface VoicePortsInfo {
  available: string[]
  /** voice 1 to 4's port, by name; null for none */
  voices: (string | null)[]
}

/** The largest .mid a `dragMidi` carries (EditorBridge.h kMaxDragBytes). */
export const DRAG_MAX_MIDI_BYTES = 1024 * 1024
/** A `dragMidi` name's most UTF-8 bytes (EditorBridge.h kMaxDragNameBytes). */
export const DRAG_MAX_NAME_BYTES = 120
/** A `theme` choice's most UTF-8 bytes of JSON (EditorBridge.h kMaxThemeBytes). */
export const THEME_MAX_BYTES = 1024

const DRAG_EXTENSION = ".mid"
// what Windows refuses in a file name: <>:"/\|?* and the controls
const unsafeInDragName = (c: string) => {
  const code = c.charCodeAt(0)
  return code < 0x20 || code === 0x7f || '<>:"/\\|?*'.includes(c)
}
// device names Windows opens instead of a file, whatever the extension
const RESERVED_DRAG_STEM = /^(con|prn|aux|nul|com\d|lpt\d) *$/i
const utf8Length = (text: string) => new TextEncoder().encode(text).length

/** Whether native takes `name` for a `dragMidi` (EditorBridge::IsDragName). */
export const isDragName = (name: string): boolean => {
  const bytes = utf8Length(name)
  if (bytes <= DRAG_EXTENSION.length || bytes > DRAG_MAX_NAME_BYTES)
    return false
  if (!name.endsWith(DRAG_EXTENSION) || name[0] === " " || name[0] === ".")
    return false
  if (Array.from(name).some(unsafeInDragName)) return false
  return !RESERVED_DRAG_STEM.test(name.split(".")[0])
}

/**
 * A step file's name (actions/file.ts stepMidiNameFor) as native takes it:
 * a patch name may be long, start with a dot or hold a control character,
 * and native refuses those, so the drag would silently do nothing. Keeps
 * the " step N.mid" tail and shortens the patch name in front of it.
 */
export const dragFileName = (name: string): string => {
  const stem = Array.from(
    name.endsWith(DRAG_EXTENSION)
      ? name.slice(0, -DRAG_EXTENSION.length)
      : name,
    (c) => (unsafeInDragName(c) ? "-" : c),
  ).join("")
  const tail = / step \d+$/.exec(stem)?.[0] ?? ""
  const head = Array.from(stem.slice(0, stem.length - tail.length))
  while (
    head.length > 0 &&
    utf8Length(head.join("") + tail + DRAG_EXTENSION) > DRAG_MAX_NAME_BYTES
  )
    head.pop()
  const fitted = `${(head.join("") + tail).replace(/^[ .]+/, "")}${DRAG_EXTENSION}`
  return isDragName(fitted) ? fitted : `step${DRAG_EXTENSION}`
}

/** The most events one previewStep carries (EngineRunner::kMaxAuditionEvents). */
export const AUDITION_MAX_EVENTS = 512

/** The audition shared buffer's slots (AuditionSound.h kAuditionSlots). */
export const AUDITION_SLOTS = 4
/** Frames per slot, interleaved stereo float32 (kAuditionSlotFrames). */
export const AUDITION_SLOT_FRAMES = 16384
/** The longest audition sound (kMaxAuditionSeconds). */
export const AUDITION_MAX_SECONDS = 20

/**
 * One event of an audition, `beat` from the step's start (0 to 64). `number`
 * is the note or CC number; `value` the note-on velocity (1 to 127), or the
 * CC value. A cc may omit `voice` and names its `source` (the browser's
 * player drops "modulation" CCs unless they're sent; native does too).
 */
export interface AuditionWireEvent {
  beat: number
  type: "noteOn" | "noteOff" | "cc"
  voice?: VoiceIndex
  channel: number
  number: number
  value: number
  source?: "step" | "modulation" | "mod"
}

/**
 * One host MIDI input message as native stamped it at its sample: `step` is
 * the step the engine was playing (null while not sequencing) and
 * `beatInStep` the host beats since that step began.
 */
export interface InputWireEvent {
  data: [number, number, number]
  step: StepIndex | null
  beatInStep: number
  beat: number
  epoch: number
}

/** An editor message as it crosses the transport. */
export type EditorWire =
  | { type: "hello"; protocol: number }
  | (EditorMessage & { session: string; requestId: number })

export interface NativeControls {
  actions: EngineActions
  solo: VoiceIndex | null
  muted: VoiceIndex[]
  /** 0 to 64; absent from a native before #430 */
  accentAmount?: number
}

export interface ReadyMessage {
  type: "ready"
  protocol: number
  /** empty when native refused the editor's protocol */
  session: string
  capabilities: BridgeCapability[]
  revision: number
  epoch: number
  /** null for a fresh instance: native starts from the editor's patch */
  patch: PatchJSON | null
  controls: NativeControls
  /**
   * The recorder's arm state as the last editor sent it (#428; absent from
   * a native without "input"). Armed, the editor re-arms at `target` before
   * the input native held while no editor was open reaches it.
   */
  recording?: { armed: boolean; target: number }
  /** this instance's role and links (#464; absent without "voiceOutputs") */
  outputs?: OutputsInfo
  /** the MIDI ports and each voice's (#516; absent without "voicePorts") */
  voicePorts?: VoicePortsInfo
  /** the instance's saved theme choice, as the editor sent it; null when
   * none is saved (#569; absent without "instanceTheme") */
  theme?: Record<string, unknown> | null
  /** the CC bindings (#570; absent without "ccBindings") */
  ccBindings?: CCBindingsInfo
}

export type NativeMessage =
  | ReadyMessage
  | { type: "ack"; requestId: number; revision: number; epoch: number }
  /** native's patch: changed natively (restored, preset) or a resync;
   * `automation` (#570) when the host's automation of a patch setting
   * changed it, which keeps the editor's undo history */
  | { type: "patch"; revision: number; patch: PatchJSON; automation?: boolean }
  | {
      type: "transport"
      epoch: number
      playing: boolean
      paused: boolean
      /** the host's own transport plays (#473): `playing` may be own play;
       * absent from a native without it, where `playing` is the host's */
      host?: boolean
      step: StepIndex | null
      /** the beat the transport is on, in the host's timeline: the host's
       * PPQ (quarter notes) as of the block native read it in */
      beat: number
      /** ms since native read `beat` (#458): the editor draws the position
       * from it, so a snapshot's own delay isn't the clock's; absent: 0 */
      age?: number
      /** the beat the engine's step began on, for the step arc (#458);
       * null while not sequencing or from a native without it */
      stepBeat?: number | null
      /** the loop the host reports as active, quarter notes (#458): the
       * position wraps at its end. Null when none, and from hosts that
       * report no cycle (none seen from Live 11) */
      cycle?: { start: number; end: number } | null
      /** the host's time signature as the engine follows it (#457): a bar
       * starts on `anchor` and is bar `bar` (from 1). Null while the host
       * sends none, when the patch's own signatures play */
      meter?: HostMeterInfo | null
      /** each voice's dot at the step (SequencerPlayer.voiceDots); null
       * while not sequencing or from a native without it */
      voiceDots?: number[] | null
      /** the dot each voice last reached (SequencerPlayer.playingDots) */
      playingDots?: (number | null)[] | null
      /** the host's tempo, BPM; 0 unknown */
      tempo?: number
      /** native is playing an audition, or its sound */
      auditioning?: boolean
      /** the host's sample rate, what an audition is rendered at (#466) */
      sampleRate?: number
    }
  | { type: "input"; events: InputWireEvent[] }
  /** the controls as native holds them after the host automated one
   * (#430): adopted, never answered */
  | { type: "controls"; controls: NativeControls }
  /** the role or links changed (#464) */
  | { type: "outputs"; outputs: OutputsInfo }
  /** the computer's MIDI ports or a voice's choice changed (#516) */
  | { type: "voicePorts"; ports: VoicePortsInfo }
  /** a restore changed the instance's theme (#569); null: none saved */
  | { type: "theme"; theme: Record<string, unknown> | null }
  /** the CC bindings or the learn changed (#570) */
  | { type: "ccBindings"; ccBindings: CCBindingsInfo }
  | {
      type: "error"
      requestId: number | null
      code: ErrorCode
      message: string
      revision: number
    }
  | { type: "diagnostics"; values: Record<string, number> }

/** A transport for wire messages: the WebView2 bridge, or the fake. */
export interface NativeBridge {
  readonly protocol: number
  send(message: EditorWire): void
  /** returns what unsubscribes; messages arrive as native sent them,
   * unchecked */
  subscribe(listener: (message: unknown) => void): () => void
  /** the audition shared buffer native posted (#466), or null while there
   * is none: AUDITION_SLOTS slots of AUDITION_SLOT_FRAMES stereo frames */
  auditionBuffer?(): ArrayBuffer | null
}

const isBridge = (value: unknown): value is NativeBridge =>
  typeof value === "object" &&
  value !== null &&
  typeof (value as NativeBridge).send === "function" &&
  typeof (value as NativeBridge).subscribe === "function" &&
  typeof (value as NativeBridge).protocol === "number"

export type BridgeLookup =
  | { ok: true; bridge: NativeBridge }
  | {
      ok: false
      /** missing: no transport; protocol: another protocol; silent: no
       * answer to `hello` */
      reason: "missing" | "protocol" | "silent"
      found?: number
    }

/**
 * The transport installed on `target`, or why there is none. A missing or
 * mismatched bridge is an error the editor shows: it never falls back to
 * browser playback.
 */
export const findNativeBridge = (target: object): BridgeLookup => {
  const value = (target as Record<string, unknown>)[BRIDGE_GLOBAL]
  if (!isBridge(value)) return { ok: false, reason: "missing" }
  if (value.protocol !== BRIDGE_PROTOCOL)
    return { ok: false, reason: "protocol", found: value.protocol }
  return { ok: true, bridge: value }
}

// === Checking what native sends ===

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)
const isCount = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0
const isNonNegative = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0
const isCycle = (value: unknown) =>
  isObject(value) &&
  typeof value.start === "number" &&
  typeof value.end === "number" &&
  Number.isFinite(value.start) &&
  Number.isFinite(value.end) &&
  value.end > value.start
const isMeter = (value: unknown) =>
  isObject(value) &&
  typeof value.numerator === "number" &&
  Number.isInteger(value.numerator) &&
  value.numerator >= 1 &&
  value.numerator <= MAX_NUMERATOR &&
  (SIGNATURE_DENOMINATORS as readonly unknown[]).includes(value.denominator) &&
  typeof value.anchor === "number" &&
  Number.isFinite(value.anchor) &&
  typeof value.bar === "number" &&
  Number.isFinite(value.bar)
const isVoice = (value: unknown): value is VoiceIndex =>
  value === 0 || value === 1 || value === 2 || value === 3
const isActions = (value: unknown): value is EngineActions =>
  isObject(value) &&
  ["hold", "sync", "flip", "transpose"].every(
    (key) => typeof value[key] === "boolean",
  )

const isDots = (value: unknown, nullable: boolean) =>
  Array.isArray(value) &&
  value.length === 4 &&
  value.every((each) => isCount(each) || (nullable && each === null))
const isControls = (value: unknown): value is NativeControls =>
  isObject(value) &&
  isActions(value.actions) &&
  (value.solo === null || isVoice(value.solo)) &&
  Array.isArray(value.muted) &&
  value.muted.every(isVoice) &&
  (value.accentAmount === undefined ||
    (typeof value.accentAmount === "number" &&
      Number.isFinite(value.accentAmount) &&
      value.accentAmount >= 0 &&
      value.accentAmount <= 64))

const isByte = (value: unknown) => isCount(value) && value <= 255
const isInputEvent = (value: unknown) =>
  isObject(value) &&
  Array.isArray(value.data) &&
  value.data.length === 3 &&
  value.data.every(isByte) &&
  (value.step === null || isCount(value.step)) &&
  typeof value.beatInStep === "number" &&
  Number.isFinite(value.beatInStep) &&
  typeof value.beat === "number" &&
  Number.isFinite(value.beat) &&
  isCount(value.epoch)

const isInstance = (value: unknown): value is number =>
  isCount(value) && value >= 1 && value <= MAX_INSTANCE_NUMBER + 1
const isOutputs = (value: unknown): value is OutputsInfo =>
  isObject(value) &&
  isInstance(value.instance) &&
  (value.role === "main" || value.role === "voiceOutput") &&
  (value.main === null || isInstance(value.main)) &&
  isVoice(value.voice) &&
  (value.link === null ||
    value.link === "linked" ||
    value.link === "mainMissing" ||
    value.link === "mainStopped") &&
  Array.isArray(value.linkedVoices) &&
  value.linkedVoices.every(isVoice) &&
  Array.isArray(value.mains) &&
  value.mains.every(isInstance)

const isVoicePorts = (value: unknown): value is VoicePortsInfo =>
  isObject(value) &&
  Array.isArray(value.available) &&
  value.available.every((each) => typeof each === "string") &&
  Array.isArray(value.voices) &&
  value.voices.length === 4 &&
  value.voices.every((each) => each === null || typeof each === "string")

const isParam = (value: unknown): value is number =>
  isCount(value) && value < HOST_PARAMS.length
const isCCBindings = (value: unknown): value is CCBindingsInfo =>
  isObject(value) &&
  Array.isArray(value.bindings) &&
  value.bindings.every(
    (each) =>
      isObject(each) &&
      isParam(each.param) &&
      isCount(each.channel) &&
      each.channel >= 1 &&
      each.channel <= 16 &&
      isCount(each.cc) &&
      each.cc <= 127,
  ) &&
  (value.learning === null || isParam(value.learning))

/**
 * `message` as a NativeMessage, or null when it isn't one. Native is
 * trusted code, but a malformed message must not reach the stores: one
 * that fails here is dropped (and counted on the connection).
 */
export const parseNativeMessage = (message: unknown): NativeMessage | null => {
  if (!isObject(message) || typeof message.type !== "string") return null
  const m = message
  switch (m.type) {
    case "ready":
      return isCount(m.protocol) &&
        typeof m.session === "string" &&
        Array.isArray(m.capabilities) &&
        m.capabilities.every((each) => typeof each === "string") &&
        isCount(m.revision) &&
        isCount(m.epoch) &&
        (m.patch === null || isObject(m.patch)) &&
        isControls(m.controls) &&
        (m.recording === undefined ||
          (isObject(m.recording) &&
            typeof m.recording.armed === "boolean" &&
            isCount(m.recording.target) &&
            m.recording.target <= 63)) &&
        (m.outputs === undefined || isOutputs(m.outputs)) &&
        (m.voicePorts === undefined || isVoicePorts(m.voicePorts)) &&
        (m.theme === undefined || m.theme === null || isObject(m.theme)) &&
        (m.ccBindings === undefined || isCCBindings(m.ccBindings))
        ? (m as unknown as ReadyMessage)
        : null
    case "ack":
      return isCount(m.requestId) && isCount(m.revision) && isCount(m.epoch)
        ? (m as unknown as NativeMessage)
        : null
    case "patch":
      return isCount(m.revision) &&
        isObject(m.patch) &&
        (m.automation === undefined || typeof m.automation === "boolean")
        ? (m as unknown as NativeMessage)
        : null
    case "transport":
      return isCount(m.epoch) &&
        typeof m.playing === "boolean" &&
        typeof m.paused === "boolean" &&
        (m.host === undefined || typeof m.host === "boolean") &&
        (m.step === null || isCount(m.step)) &&
        typeof m.beat === "number" &&
        Number.isFinite(m.beat) &&
        (m.voiceDots === undefined ||
          m.voiceDots === null ||
          isDots(m.voiceDots, false)) &&
        (m.playingDots === undefined ||
          m.playingDots === null ||
          isDots(m.playingDots, true)) &&
        (m.tempo === undefined ||
          (typeof m.tempo === "number" &&
            Number.isFinite(m.tempo) &&
            m.tempo >= 0)) &&
        (m.auditioning === undefined || typeof m.auditioning === "boolean") &&
        (m.sampleRate === undefined ||
          (typeof m.sampleRate === "number" &&
            Number.isFinite(m.sampleRate) &&
            m.sampleRate > 0)) &&
        (m.age === undefined || isNonNegative(m.age)) &&
        (m.stepBeat === undefined ||
          m.stepBeat === null ||
          (typeof m.stepBeat === "number" && Number.isFinite(m.stepBeat))) &&
        (m.cycle === undefined || m.cycle === null || isCycle(m.cycle)) &&
        (m.meter === undefined || m.meter === null || isMeter(m.meter))
        ? (m as unknown as NativeMessage)
        : null
    case "input":
      return Array.isArray(m.events) && m.events.every(isInputEvent)
        ? (m as unknown as NativeMessage)
        : null
    case "controls":
      return isControls(m.controls) ? (m as unknown as NativeMessage) : null
    case "outputs":
      return isOutputs(m.outputs) ? (m as unknown as NativeMessage) : null
    case "voicePorts":
      return isVoicePorts(m.ports) ? (m as unknown as NativeMessage) : null
    case "theme":
      return m.theme === null || isObject(m.theme)
        ? (m as unknown as NativeMessage)
        : null
    case "ccBindings":
      return isCCBindings(m.ccBindings) ? (m as unknown as NativeMessage) : null
    case "error":
      return (m.requestId === null || isCount(m.requestId)) &&
        typeof m.code === "string" &&
        typeof m.message === "string" &&
        isCount(m.revision)
        ? (m as unknown as NativeMessage)
        : null
    case "diagnostics":
      return isObject(m.values) &&
        Object.values(m.values).every(
          (each) => typeof each === "number" && Number.isFinite(each),
        )
        ? (m as unknown as NativeMessage)
        : null
    default:
      return null
  }
}

// === The connection ===

export type HandshakeResult =
  | { ok: true; connection: BridgeConnection }
  | { ok: false; reason: "protocol"; found: number }
  | { ok: false; reason: "silent" }

/**
 * One editor page's session with native. Created by `connect`, which sends
 * `hello` and resolves once native's `ready` arrives and speaks this
 * protocol. Stamps every message with the session and a rising request ID,
 * and passes on only well-formed native messages.
 */
export class BridgeConnection {
  readonly session: string
  readonly ready: ReadyMessage
  /** native messages dropped as malformed */
  dropped = 0
  private requestId = 0
  private readonly listeners = new Set<(message: NativeMessage) => void>()
  private readonly unsubscribe: () => void

  constructor(
    private readonly bridge: NativeBridge,
    ready: ReadyMessage,
  ) {
    this.ready = ready
    this.session = ready.session
    this.unsubscribe = bridge.subscribe((raw) => {
      const message = parseNativeMessage(raw)
      if (message === null) {
        this.dropped += 1
        return
      }
      // a later `ready` answers another page's hello in this webview (a
      // reload): this page's session is over
      if (message.type === "ready") return
      for (const listener of [...this.listeners]) listener(message)
    })
  }

  has(capability: BridgeCapability) {
    return this.ready.capabilities.includes(capability)
  }

  /** the request ID the last message sent went with */
  get lastRequestId() {
    return this.requestId
  }

  /** The audition shared buffer's samples (#466), or null while native has
   * posted none, or one of another shape. */
  auditionSlots(): Float32Array | null {
    const buffer = this.bridge.auditionBuffer?.() ?? null
    const floats = AUDITION_SLOTS * AUDITION_SLOT_FRAMES * 2
    return buffer !== null && buffer.byteLength >= floats * 4
      ? new Float32Array(buffer, 0, floats)
      : null
  }

  send(message: EditorMessage) {
    this.requestId += 1
    this.bridge.send({
      ...message,
      session: this.session,
      requestId: this.requestId,
    })
  }

  /** returns what unsubscribes */
  subscribe(listener: (message: NativeMessage) => void) {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  dispose() {
    this.unsubscribe()
    this.listeners.clear()
  }
}

/**
 * Says `hello` and waits up to `timeoutMs` for native's `ready`. A `ready`
 * in another protocol, or none at all, fails: the editor then shows
 * BridgeMissing and never plays on its own.
 */
export const connect = (
  bridge: NativeBridge,
  timeoutMs = 5000,
  timers: {
    setTimeout: (run: () => void, ms: number) => unknown
    clearTimeout: (handle: unknown) => void
  } = {
    setTimeout: (run, ms) => globalThis.setTimeout(run, ms),
    clearTimeout: (handle) =>
      globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>),
  },
): Promise<HandshakeResult> =>
  new Promise((resolve) => {
    let settled = false
    const finish = (result: HandshakeResult) => {
      if (settled) return
      settled = true
      timers.clearTimeout(timer)
      unsubscribe()
      resolve(result)
    }
    const unsubscribe = bridge.subscribe((raw) => {
      const message = parseNativeMessage(raw)
      if (message?.type !== "ready") return
      if (message.protocol !== BRIDGE_PROTOCOL || message.session === "") {
        finish({ ok: false, reason: "protocol", found: message.protocol })
        return
      }
      finish({ ok: true, connection: new BridgeConnection(bridge, message) })
    })
    const timer = timers.setTimeout(
      () => finish({ ok: false, reason: "silent" }),
      timeoutMs,
    )
    bridge.send({ type: "hello", protocol: BRIDGE_PROTOCOL })
  })

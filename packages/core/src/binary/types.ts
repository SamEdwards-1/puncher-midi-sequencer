// Types and frozen constants of the v1 binary protocol: BINARY_VERSION,
// the header size, BINARY_LIMITS, the scalar-field and action-bit orders,
// BINARY_ERRORS (the error code is its index) and the command/result
// unions. Every constant here has a Rust twin in engine-wasm/src/binary/
// wire.rs with the same value; changing one is a protocol version bump.
// No codec logic lives here, so the app can import it without the codec.
import type {
  EngineActions,
  EngineOptions,
  EngineSnapshot,
} from "../engine/Engine"
import type { EngineEvent } from "../engine/events"
import type { NoteCollision, StepDot, StepNote } from "../engine/stepPreview"
import type {
  EnvelopeJSON,
  EnvelopePointJSON,
  ModOutJSON,
  PatchJSON,
  StepIndex,
  StepJSON,
  VoiceIndex,
  VoiceJSON,
} from "../entities/types"
import type { MidiExportOptions } from "../file/midiExport"

export const BINARY_VERSION = 1
export const BINARY_HEADER_BYTES = 64
export const BINARY_LIMITS = Object.freeze({
  bytes: 32 * 1024 * 1024,
  records: 131072,
  items: 1048576,
  stringBytes: 1024 * 1024,
  depth: 64,
  inFlight: 2,
  queuedBytes: 64 * 1024 * 1024,
})

export interface BinaryIdentity {
  sequence: number
  revision: number
  run: number
  job: number | null
  engine: number | null
}
export interface BinaryWindow {
  now: number
  anchorTime: number
  anchorBeat: number
  tempo: number
  lookaheadMs: number
  budget: number
}

export const BINARY_SCALAR_FIELDS = [
  "gate",
  "velocity",
  "transposeAmt",
  "enabled",
  "channel",
  "program",
  "patternLength",
  "size",
  "syncVoices",
  "maxNotesPerStep",
] as const
export type BinaryScalarField = (typeof BINARY_SCALAR_FIELDS)[number]
// Which scalar fields a scalarPatch/savedScalarPatch may target (#379). The
// TypeScript validator, the app's delta encoder and the resident facade's
// incremental path all read these; they must match the Rust validator
// (BINARY_ABI.md "scalar"). A field added here needs the Rust side too.
export const ROOT_SCALAR_FIELDS = [
  "transposeAmt",
  "size",
  "syncVoices",
  "maxNotesPerStep",
] as const satisfies readonly BinaryScalarField[]
export const VOICE_SCALAR_FIELDS = [
  "gate",
  "velocity",
  "transposeAmt",
  "enabled",
  "channel",
  "program",
  "patternLength",
] as const satisfies readonly BinaryScalarField[]
/** Scalar fields carried as 0/1 on the wire and booleans in PatchJSON. */
export const BOOLEAN_SCALAR_FIELDS = [
  "enabled",
  "syncVoices",
] as const satisfies readonly BinaryScalarField[]
/** Bit order of the controls record's action mask (BINARY_ABI.md "controls"). */
export const ACTION_KEYS = [
  "hold",
  "sync",
  "flip",
  "transpose",
] as const satisfies readonly (keyof EngineActions)[]
export const MOD_OUT_SOURCES = [
  "seqX",
  "seqY",
  "phase",
  "actionOr",
  "voice1Random",
  "voice2Random",
  "voice3Random",
  "voice4Random",
] as const satisfies readonly ModOutJSON["source"][]
export type BinaryRootFields = Partial<
  Pick<
    PatchJSON,
    | "name"
    | "tempo"
    | "size"
    | "loop"
    | "maxNotesPerStep"
    | "syncVoices"
    | "pace"
    | "direction"
    | "transposeAmt"
    | "transposeFit"
    | "scale"
  >
>
export type BinaryPatchChange =
  | { kind: "root"; fields: BinaryRootFields }
  | {
      kind: "voice"
      index: VoiceIndex
      fields: Partial<Omit<VoiceJSON, "scale">>
    }
  | { kind: "modOut"; index: number; fields: Partial<ModOutJSON> }
  | {
      kind: "step"
      index: StepIndex
      fields: Partial<Pick<StepJSON, "notes" | "state" | "jump">>
    }
  | { kind: "envelopes"; step: StepIndex; value: EnvelopeJSON[] }
  | {
      kind: "points"
      step: StepIndex
      envelopeId: number
      points: EnvelopePointJSON[]
    }

export type BinaryCommand =
  | {
      kind: "savedScalarPatch"
      baseRevision: number
      voice: VoiceIndex | null
      field: BinaryScalarField
      value: number
    }
  | {
      kind: "patchDelta"
      baseRevision: number
      changes: Exclude<BinaryPatchChange, { kind: "points" }>[]
    }
  | { kind: "runtimeCreate"; patch: PatchJSON; options: EngineOptions }
  | { kind: "runtimePatch"; patch: PatchJSON }
  | {
      kind: "scalarPatch"
      baseRevision: number
      voice: VoiceIndex | null
      field: BinaryScalarField
      value: number
    }
  | { kind: "create"; patch: PatchJSON; options: EngineOptions }
  | { kind: "patch"; patch: PatchJSON }
  | {
      kind: "controls"
      actions?: Partial<EngineActions>
      selectedVoice?: VoiceIndex
      accentAmount?: number
    }
  | { kind: "queue"; step: StepIndex | null }
  | { kind: "start"; beat: number; from: StepIndex | null }
  | { kind: "pause" | "resume" | "snapshot" | "dispose" }
  | { kind: "stop"; beat: number }
  | { kind: "render"; beat: number; budget: number }
  | ({ kind: "window" } & BinaryWindow)
  | { kind: "restore"; snapshot: EngineSnapshot }
  | {
      kind: "preview"
      mode: "round" | "step" | "events"
      patch?: PatchJSON
      from?: EngineSnapshot
      step?: StepIndex
      accentAmount?: number
      budget: number
    }
  | {
      kind: "export"
      patch?: PatchJSON
      options: MidiExportOptions
      step?: StepIndex
      from?: EngineSnapshot
      budget: number
    }
  | { kind: "continue"; budget: number }
  | { kind: "cancel" }
  | {
      kind: "envelopePoints"
      baseRevision: number
      step: StepIndex
      envelopeId: number
      points: EnvelopePointJSON[]
    }

export type BinaryResult =
  | { kind: "created"; engine: number }
  | { kind: "event"; event: EngineEvent }
  | {
      kind: "status"
      position: StepIndex
      isStarted: boolean
      nextStepBeat: number
    }
  | {
      kind: "rendered"
      done: boolean
      beat: number
      spent: number
      toBeat: number | null
      ms: number | null
    }
  | { kind: "snapshot"; snapshot: EngineSnapshot }
  | {
      kind: "round"
      beat: number
      step: StepIndex | null
      from: EngineSnapshot
    }
  | { kind: "previewNote"; note: StepNote }
  | { kind: "previewDot"; dot: StepDot }
  | { kind: "collision"; collision: NoteCollision }
  | { kind: "previewStatus"; done: boolean; voiceDots: number[]; ms: number }
  | { kind: "bytes"; bytes: Uint8Array }
  | { kind: "ready"; backend: "typescript" | "wasm"; ms: number }

export const BINARY_ERRORS = [
  "malformed",
  "version",
  "limit",
  "sequence",
  "revision",
  "stale",
  "engine",
  "cancelled",
  "internal",
] as const
export type BinaryErrorCode = (typeof BINARY_ERRORS)[number]
export interface BinaryErrorRecord {
  kind: "error"
  code: BinaryErrorCode
  message: string
  record: number | null
}
export type BinaryMessage = BinaryIdentity &
  (
    | { kind: "commands"; records: BinaryCommand[] }
    | { kind: "results"; records: BinaryResult[] }
    | { kind: "error"; records: [BinaryErrorRecord] }
  )

export class BinaryProtocolError extends Error {
  constructor(
    readonly code: BinaryErrorCode,
    message: string,
  ) {
    super(message)
    this.name = "BinaryProtocolError"
  }
}

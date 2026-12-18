// Value checks of the v1 wire, shared by records.ts (fixed fields) and the
// cold codec: identities, u8/u32/finite numbers, steps, voices, patches,
// snapshots and scalar targets. Each check is the TS half of a domain the
// Rust validator (engine-wasm/src/binary/validation.rs, `scalar_record`)
// enforces too; the two must agree byte for byte or a packet one side
// emits is refused by the other. Saved ("strict") domains come from the
// entity schemas; runtime ones admit what a resident engine may hold.
import { MAX_PACE_BEATS, PACE_BEATS } from "../entities/paces"
import {
  EnvelopeSchema,
  JumpSchema,
  ModulationTargetSchema,
  PatchSchema,
  PatternStepSchema,
  ScaleSchema,
  VOICE_FIELDS,
} from "../entities/schema"
import {
  MAX_NUMERATOR,
  MAX_SIGNATURE_BAR,
  MAX_SIGNATURES,
  SIGNATURE_DENOMINATORS,
} from "../entities/signatures"
import {
  MAX_PATTERN_LENGTH,
  MAX_STEPS,
  PATTERN_CONDITIONS,
} from "../entities/types"
import {
  ACTION_KEYS,
  BINARY_SCALAR_FIELDS,
  type BinaryScalarField,
  BOOLEAN_SCALAR_FIELDS,
  MOD_OUT_SOURCES,
  ROOT_SCALAR_FIELDS,
  VOICE_SCALAR_FIELDS,
} from "./types"
import { malformed } from "./values"

export const record = (value: unknown): Record<string, unknown> => {
  if (
    value === null ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    value instanceof Uint8Array
  )
    return malformed("Expected a binary object")
  return value as Record<string, unknown>
}
export const number = (value: unknown): number =>
  typeof value === "number" ? value : malformed("Expected a binary number")
export const finite = (value: unknown): number =>
  Number.isFinite(number(value))
    ? (value as number)
    : malformed("Expected a finite binary number")
export const integer = (
  value: unknown,
  min = -Number.MAX_VALUE,
  max = Number.MAX_VALUE,
): number => {
  const result = finite(value)
  if (!Number.isInteger(result) || result < min || result > max)
    malformed("Binary integer out of range")
  return result
}
export const identity = (value: unknown): number =>
  integer(value, 0, Number.MAX_SAFE_INTEGER)
export const u32 = (value: unknown): number => integer(value, 0, 0xffffffff)
export const voice = (value: unknown): number => integer(value, 0, 3)
export const step = (value: unknown): number => integer(value, 0, 63)
export const channel = (value: unknown): number => integer(value, 1, 16)
export const midi = (value: unknown): number => integer(value, 0, 127)
export const boolean = (value: unknown): boolean =>
  typeof value === "boolean" ? value : malformed("Expected a binary boolean")
export const choice = <T extends string | number>(
  value: unknown,
  choices: readonly T[],
): T =>
  choices.includes(value as T) ? (value as T) : malformed("Unknown binary enum")
export const list = (value: unknown): unknown[] =>
  Array.isArray(value) ? value : malformed("Expected a binary array")
const optional = (
  object: Record<string, unknown>,
  key: string,
  check: (value: unknown) => unknown,
) => {
  if (object[key] !== undefined) check(object[key])
}
const nullable = (value: unknown, check: (value: unknown) => unknown) => {
  if (value !== null) check(value)
}
const directions = [
  "fwd",
  "bwd",
  "fwdbwd",
  "bwdfwd",
  "random",
  "random+",
] as const
const sameKnownFields = (expected: unknown, actual: unknown): boolean => {
  if (Array.isArray(expected))
    return (
      Array.isArray(actual) &&
      expected.length === actual.length &&
      expected.every((value, index) => sameKnownFields(value, actual[index]))
    )
  if (expected !== null && typeof expected === "object") {
    if (actual === null || typeof actual !== "object" || Array.isArray(actual))
      return false
    const fields = actual as Record<string, unknown>
    return Object.entries(expected).every(([key, value]) =>
      sameKnownFields(value, fields[key]),
    )
  }
  return Object.is(expected, actual)
}
const checkPattern = (value: unknown): void => {
  const pattern = list(value)
  if (pattern.length !== MAX_PATTERN_LENGTH)
    malformed("Expected 16 derived rhythm dots")
  for (const dot of pattern)
    if (!sameKnownFields(PatternStepSchema(dot), dot))
      malformed("Noncanonical derived rhythm dot")
}
const checkRhythms = (value: unknown, checkDots = checkPattern): void => {
  const rhythms = list(value)
  if (rhythms.length !== 4) malformed("Expected four derived rhythm voices")
  for (const voice of rhythms) {
    const steps = list(voice)
    if (steps.length !== MAX_STEPS)
      malformed("Expected 64 derived rhythm steps")
    for (const entry of steps) {
      if (entry === null) continue
      const rhythm = record(entry)
      integer(rhythm.patternLength, 1, MAX_PATTERN_LENGTH)
      checkDots(rhythm.pattern)
    }
  }
}
const checkPresets = (value: unknown, checkDots = checkPattern): void => {
  const presets = list(value)
  if (presets.length !== 4) malformed("Expected four derived preset voices")
  for (const entry of presets) {
    if (entry === null) continue
    const preset = record(entry)
    midi(preset.cc)
    const dots = list(preset.dots)
    if (dots.length === 0) malformed("Expected a derived preset range")
    for (const pattern of dots) if (pattern !== null) checkDots(pattern)
    const loops = list(preset.loops)
    if (loops.length !== MAX_STEPS)
      malformed("Expected 64 derived preset loop lengths")
    for (const loop of loops)
      if (finite(loop) <= 0) malformed("Expected a positive preset loop")
  }
}
export const checkPatch = (value: unknown): void => {
  try {
    const checked = PatchSchema(value)
    if (!sameKnownFields(checked, value))
      malformed("Noncanonical live binary patch")
    const fields = record(value)
    optional(fields, "rhythms", checkRhythms)
    optional(fields, "presets", checkPresets)
  } catch {
    malformed("Invalid binary patch")
  }
}
export const checkActions = (value: unknown, partial = false): void => {
  const actions = record(value)
  for (const key of Object.keys(actions)) choice(key, ACTION_KEYS)
  for (const key of ACTION_KEYS) {
    if (!partial || actions[key] !== undefined) boolean(actions[key])
  }
}
export const checkSnapshot = (value: unknown): void => {
  const snapshot = record(value)
  u32(snapshot.rng)
  choice(snapshot.navigationDirection, directions)
  checkActions(snapshot.actions)
  voice(snapshot.selectedVoice)
  const runtime = record(snapshot.runtime)
  boolean(runtime.started)
  step(runtime.position)
  boolean(runtime.pendingFirstStep)
  number(runtime.nextSeqBeat)
  number(runtime.seqBeat)
  boolean(record(runtime.directionState).forward)
  const jumpCounts = list(runtime.jumpCounts)
  if (jumpCounts.length !== 64) malformed("Expected 64 snapshot jump counters")
  jumpCounts.forEach((value) => integer(value, 0))
  nullable(runtime.queued, step)
  const voices = list(runtime.voices)
  if (voices.length !== 4) malformed("Expected four snapshot voices")
  for (const value of voices) {
    const own = record(value)
    number(own.nextBeat)
    integer(own.patternIndex, 0)
    const counts = list(own.conditionCounts)
    if (counts.length !== 16)
      malformed("Expected 16 snapshot condition counters")
    counts.forEach((value) => integer(value, 0))
    nullable(own.lastPlayed, boolean)
    if (own.cursor !== null) {
      const cursor = record(own.cursor)
      integer(cursor.index)
      boolean(cursor.forward)
      boolean(cursor.longStep)
      nullable(cursor.lastIndex, integer)
      nullable(cursor.lastNote, number)
      list(cursor.order).forEach((value) => integer(value, 0))
    }
    if (own.activeNote !== null) {
      const active = record(own.activeNote)
      number(active.note)
      channel(active.channel)
      number(active.offBeat)
    }
    if (own.program !== null) {
      const program = record(own.program)
      channel(program.channel)
      midi(program.program)
    }
  }
  if (runtime.envelope !== null) {
    const envelope = record(runtime.envelope)
    step(envelope.step)
    number(envelope.startBeat)
    number(envelope.lengthBeats)
    number(envelope.nextBeat)
    for (const [key, value] of Object.entries(record(envelope.sent))) {
      // This is the same String(id) identity used by JS lookup and the JSON adapter.
      integer(Number(key))
      if (String(Number(key)) !== key)
        malformed("Noncanonical snapshot envelope ID")
      number(value)
    }
  }
}
export const checkOptions = (value: unknown): void => {
  const options = record(value)
  optional(options, "accentAmount", finite)
  optional(options, "seed", number)
  optional(options, "from", checkSnapshot)
}
export const checkExportOptions = (value: unknown): void => {
  const options = record(value)
  list(options.voices).forEach(voice)
  for (const value of list(options.ccs)) {
    const cc = record(value)
    midi(cc.cc)
    channel(cc.channel)
  }
  optional(options, "modulationCCs", boolean)
  choice(options.layout, ["perVoice", "combined"])
  integer(options.passes, 1)
  optional(options, "seed", number)
  optional(options, "accentAmount", finite)
}
export const checkCold = (kind: string, value: unknown): void => {
  const fields = record(value)
  switch (kind) {
    case "patchDelta":
      checkDelta(fields)
      break
    case "runtimeCreate":
      checkRuntimePatch(fields.patch)
      checkOptions(fields.options)
      break
    case "runtimePatch":
      checkRuntimePatch(fields.patch)
      break
    case "create":
      checkPatch(fields.patch)
      checkOptions(fields.options)
      break
    case "patch":
      checkPatch(fields.patch)
      break
    case "restore":
    case "snapshot":
      checkSnapshot(fields.snapshot)
      break
    case "round":
      number(fields.beat)
      nullable(fields.step, step)
      checkSnapshot(fields.from)
      break
    case "preview":
      choice(fields.mode, ["round", "step", "events"])
      optional(fields, "patch", checkPatch)
      optional(fields, "from", checkSnapshot)
      optional(fields, "step", step)
      optional(fields, "accentAmount", finite)
      u32(fields.budget)
      if (fields.mode === "round" && fields.from === undefined)
        malformed("Round preview needs a snapshot")
      if (fields.mode !== "round" && fields.step === undefined)
        malformed("Step preview needs a step")
      break
    case "export":
      optional(fields, "patch", checkPatch)
      checkExportOptions(fields.options)
      u32(fields.budget)
      optional(fields, "step", step)
      optional(fields, "from", checkSnapshot)
      break
    default:
      malformed("Unknown cold binary record")
  }
}
export const pointTime = (value: unknown): number => {
  const result = finite(value)
  if (result < 0 || result > MAX_PACE_BEATS)
    malformed("Invalid envelope point time")
  return result
}

// The ABI receiver accepts resident runtime values (including fractional CC
// points) which are broader than saved-file schema inputs. Worker ingress stays
// on checkPatch; no migration, rounding or coercion occurs here.
// A patch's time signatures (signatures.ts, #457): 1 to MAX_SIGNATURES, in
// strictly ascending bars, so the engines' meters can walk them in order.
// Mirrors Rust validation::signatures.
const checkSignatures = (value: unknown): void => {
  const signatures = list(value)
  if (signatures.length < 1 || signatures.length > MAX_SIGNATURES)
    malformed("Signatures length")
  let last = 0
  for (const each of signatures) {
    const signature = record(each)
    const bar = integer(signature.bar, 1, MAX_SIGNATURE_BAR)
    if (bar <= last) malformed("Signatures out of order")
    last = bar
    integer(signature.numerator, 1, MAX_NUMERATOR)
    choice(signature.denominator, SIGNATURE_DENOMINATORS)
  }
}

export const checkRuntimePatch = (value: unknown): void => {
  const patch = record(value)
  optional(patch, "signatures", checkSignatures)
  integer(patch.size, 1, 64)
  integer(patch.maxNotesPerStep, 1, 16)
  choice(patch.pace, Object.keys(PACE_BEATS))
  choice(patch.direction, directions)
  boolean(patch.syncVoices)
  finite(patch.transposeAmt)
  VOICE_FIELDS.transposeFit(patch.transposeFit)
  const loop = record(patch.loop)
  choice(loop.mode, ["recorded", "all", "custom"])
  step(loop.end)
  if (patch.scale !== null) {
    const scale = record(patch.scale)
    integer(scale.tonic, 0, 11)
    if (typeof scale.name !== "string") malformed("Runtime scale name")
    VOICE_FIELDS.transposeFit(scale.fit)
    const steps = list(scale.steps)
    if (steps.length < 1 || steps.length > 12) malformed("Runtime scale")
    steps.forEach((value) => integer(value, 0, 11))
  }
  const checkDot = (value: unknown) => {
    const dot = record(value)
    boolean(dot.on)
    choice(dot.articulation, ["none", "hold", "tie"])
    choice(dot.accent, ["none", "+", "-"])
    finite(dot.velocityOffset)
    integer(dot.ratchet, 1, 4)
    finite(dot.probability)
    choice(dot.condition, PATTERN_CONDITIONS)
  }
  const steps = list(patch.steps)
  if (steps.length !== 64) malformed("Runtime step count")
  for (const value of steps) {
    const own = record(value)
    const notes = list(own.notes)
    if (notes.length > 16) malformed("Runtime notes")
    notes.forEach(finite)
    choice(own.state, ["normal", "rest", "skip"])
    const jump = record(own.jump),
      rule = record(jump.rule)
    choice(rule.kind, ["always", "times", "every"])
    if (rule.kind !== "always") integer(rule.n, 1, 8)
    finite(jump.probability)
    nullable(jump.dest, step)
    nullable(jump.normal, step)
    for (const value of list(own.envelopes)) {
      const envelope = record(value)
      integer(envelope.id)
      midi(envelope.cc)
      channel(envelope.channel)
      optional(envelope, "shape", (value) => choice(value, ["steps", "ramps"]))
      let previous = -Infinity
      for (const value of list(envelope.points)) {
        const point = record(value),
          time = finite(point.time)
        finite(point.value)
        if (time < previous || time < 0) malformed("Runtime point ordering")
        previous = time
      }
    }
  }
  const voices = list(patch.voices)
  if (voices.length !== 4) malformed("Runtime voice count")
  for (const value of voices) {
    const own = record(value)
    boolean(own.enabled)
    VOICE_FIELDS.pace(own.pace)
    VOICE_FIELDS.rule(own.rule)
    VOICE_FIELDS.transposeFit(own.transposeFit)
    optional(own, "scale", (value) => checked(ScaleSchema, value))
    finite(own.gate)
    finite(own.transposeAmt)
    finite(own.velocity)
    integer(own.patternLength, 1, 16)
    channel(own.channel)
    midi(own.program)
    const pattern = list(own.pattern)
    if (pattern.length !== 16) malformed("Runtime pattern")
    pattern.forEach(checkDot)
  }
  const outs = list(patch.modOuts)
  if (outs.length !== 8) malformed("Runtime mod outputs")
  for (const value of outs) {
    const out = record(value)
    choice(out.source, MOD_OUT_SOURCES)
    boolean(out.enabled)
    midi(out.cc)
    finite(out.min)
    finite(out.max)
  }
  for (const value of list(patch.modulations)) {
    const modulation = record(value)
    ModulationTargetSchema(modulation.target)
    midi(modulation.cc)
    for (const key of ["from", "to"]) {
      const v = modulation[key]
      if (v !== null && typeof v !== "boolean" && typeof v !== "string")
        finite(v)
    }
  }
  const runtimePattern = (value: unknown) => {
    const dots = list(value)
    if (dots.length !== 16) malformed("Runtime derived dots")
    dots.forEach(checkDot)
  }
  optional(patch, "rhythms", (value) => checkRhythms(value, runtimePattern))
  optional(patch, "presets", (value) => checkPresets(value, runtimePattern))
}
export const checkScalar = (fields: Record<string, unknown>): void => {
  identity(fields.baseRevision)
  if (fields.voice !== null) voice(fields.voice)
  const field = choice(fields.field, BINARY_SCALAR_FIELDS),
    value = finite(fields.value)
  const allowed: readonly BinaryScalarField[] =
    fields.voice === null ? ROOT_SCALAR_FIELDS : VOICE_SCALAR_FIELDS
  if (!allowed.includes(field)) malformed("Scalar field/target")
  if ((BOOLEAN_SCALAR_FIELDS as readonly string[]).includes(field))
    integer(value, 0, 1)
  if (field === "channel") channel(value)
  if (field === "program") midi(value)
  if (field === "size") integer(value, 1, 64)
  if (field === "patternLength" || field === "maxNotesPerStep")
    integer(value, 1, 16)
}

// Only changed saved fields are inspected; never validate/clone the resident patch.
export const checkSavedScalar = (fields: Record<string, unknown>): void => {
  checkScalar(fields)
  const field = fields.field as string,
    value = fields.value
  if (fields.voice !== null) {
    const check = VOICE_FIELDS[field as keyof typeof VOICE_FIELDS]
    const actual = field === "enabled" ? value === 1 : value
    if (!sameKnownFields(check(actual), actual))
      malformed("Noncanonical saved scalar")
  } else {
    if (field === "transposeAmt") integer(value, -24, 24)
    if (field === "maxNotesPerStep") integer(value, 1, 4)
  }
}
const checked = (check: (v: unknown) => unknown, value: unknown) => {
  if (!sameKnownFields(check(value), value))
    malformed("Noncanonical saved delta field")
}
export const checkDelta = (value: unknown): void => {
  const delta = record(value)
  identity(delta.baseRevision)
  const changes = list(delta.changes)
  if (changes.length < 1 || changes.length > 64) malformed("Patch change limit")
  for (const value of changes) {
    const change = record(value)
    const kind = choice(change.kind, [
      "root",
      "voice",
      "step",
      "envelopes",
      "modOut",
    ])
    const keys =
      kind === "root"
        ? ["kind", "fields"]
        : kind === "envelopes"
          ? ["kind", "step", "value"]
          : ["kind", "index", "fields"]
    if (Object.keys(change).some((key) => !keys.includes(key)))
      malformed("Unknown patch change field")
    if (kind === "envelopes") {
      step(change.step)
      for (const env of list(change.value)) checked(EnvelopeSchema, env)
      continue
    }
    if (kind === "voice") voice(change.index)
    if (kind === "modOut") integer(change.index, 0, 7)
    if (kind === "step") step(change.index)
    const fields = record(change.fields)
    if (!Object.keys(fields).length) malformed("Empty patch fields")
    for (const [key, value] of Object.entries(fields)) {
      if (kind === "modOut") {
        if (key === "source") choice(value, MOD_OUT_SOURCES)
        else if (key === "enabled") boolean(value)
        else if (["cc", "min", "max"].includes(key)) midi(value)
        else if (key === "smoothing") {
          const n = finite(value)
          if (n < 0 || n > 1) malformed("Smoothing")
        } else malformed("Unknown mod-output field")
      } else if (kind === "voice") {
        if (!Object.hasOwn(VOICE_FIELDS, key)) malformed("Unknown voice field")
        checked(VOICE_FIELDS[key as keyof typeof VOICE_FIELDS], value)
      } else if (kind === "step") {
        if (key === "notes") {
          const notes = list(value)
          if (notes.length > 16) malformed("Notes limit")
          notes.forEach(midi)
        } else if (key === "state") choice(value, ["normal", "rest", "skip"])
        else if (key === "jump") checked(JumpSchema, value)
        else malformed("Unknown step field")
      } else
        switch (key) {
          case "name":
            if (typeof value !== "string") malformed("Patch name")
            break
          case "tempo": {
            const n = finite(value)
            if (n < 20 || n > 400) malformed("Tempo")
            break
          }
          case "size":
            integer(value, 1, 64)
            break
          case "maxNotesPerStep":
            integer(value, 1, 4)
            break
          case "transposeAmt":
            integer(value, -24, 24)
            break
          case "syncVoices":
            boolean(value)
            break
          case "pace":
            checked(VOICE_FIELDS.pace, value)
            break
          case "direction":
            choice(value, directions)
            break
          case "transposeFit":
            checked(VOICE_FIELDS.transposeFit, value)
            break
          case "scale":
            nullable(value, (v) => checked(ScaleSchema, v))
            break
          case "loop": {
            const loop = record(value)
            choice(loop.mode, ["recorded", "all", "custom"])
            step(loop.end)
            if (Object.keys(loop).some((k) => !["mode", "end"].includes(k)))
              malformed("Loop field")
            break
          }
          default:
            malformed("Unknown root field")
        }
    }
  }
}

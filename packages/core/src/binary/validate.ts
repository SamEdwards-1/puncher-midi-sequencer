import { MAX_PACE_BEATS } from "../entities/paces"
import { PatchSchema, PatternStepSchema } from "../entities/schema"
import { MAX_PATTERN_LENGTH, MAX_STEPS } from "../entities/types"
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
const checkRhythms = (value: unknown): void => {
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
      checkPattern(rhythm.pattern)
    }
  }
}
const checkPresets = (value: unknown): void => {
  const presets = list(value)
  if (presets.length !== 4) malformed("Expected four derived preset voices")
  for (const entry of presets) {
    if (entry === null) continue
    const preset = record(entry)
    midi(preset.cc)
    const dots = list(preset.dots)
    if (dots.length === 0) malformed("Expected a derived preset range")
    for (const pattern of dots) if (pattern !== null) checkPattern(pattern)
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
  for (const key of Object.keys(actions))
    choice(key, ["hold", "sync", "flip", "transpose"])
  for (const key of ["hold", "sync", "flip", "transpose"]) {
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
      checkPatch(fields.patch)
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

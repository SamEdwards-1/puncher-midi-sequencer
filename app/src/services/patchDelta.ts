import {
  applyBinaryPatchChanges,
  applyBinaryPatchCommand,
  BINARY_SCALAR_FIELDS,
  type BinaryCommand,
  type BinaryPatchChange,
  type BinaryScalarField,
  type PatchJSON,
  ROOT_SCALAR_FIELDS,
  VOICE_SCALAR_FIELDS,
  type VoiceIndex,
} from "@midiseq/core"
export interface PatchDelta {
  changes: BinaryPatchChange[]
}
export const MAX_PATCH_CHANGES = 64
const roots = [
  "name",
  "tempo",
  "size",
  "loop",
  "maxNotesPerStep",
  "syncVoices",
  "pace",
  "direction",
  "transposeAmt",
  "transposeFit",
  "scale",
] as const
const voiceFields = [
  "enabled",
  "pace",
  "gate",
  "rule",
  "transposeAmt",
  "transposeFit",
  "patternLength",
  "pattern",
  "velocity",
  "channel",
  "program",
] as const
const scalarFields = new Set<string>(BINARY_SCALAR_FIELDS)
const changedUnknown = (a: object, b: object, known: readonly string[]) =>
  [...new Set([...Object.keys(a), ...Object.keys(b)])].some(
    (key) =>
      !known.includes(key) &&
      !Object.is(
        (a as Record<string, unknown>)[key],
        (b as Record<string, unknown>)[key],
      ),
  )
/** A modulation drives a derived rhythm, so pattern inputs must resync cold. */
const derived = (patch: PatchJSON) =>
  patch.modulations.some(
    (m) =>
      m.target.kind === "voice" &&
      ["preset", "euclidHits", "euclidLength", "euclidRotate"].includes(
        m.target.setting,
      ),
  )

// === SHARED PATCH-COMMAND ADMISSION (#379) ===
export type PatchCommand = Extract<
  BinaryCommand,
  { kind: "savedScalarPatch" | "patchDelta" | "envelopePoints" }
>
export const isPatchCommand = (record: BinaryCommand): record is PatchCommand =>
  record.kind === "savedScalarPatch" ||
  record.kind === "patchDelta" ||
  record.kind === "envelopePoints"
/** The compact command cannot apply to the resident patch; resync cold. */
export class PatchBaseMismatch extends Error {
  constructor(
    readonly reason: "revision" | "envelope" | "derived",
    message: string,
  ) {
    super(message)
    this.name = "PatchBaseMismatch"
  }
}
/**
 * The one admission path for compact patch commands on both app sides (the
 * batch receiver and the playback runner): the base must be the resident
 * revision, envelope points must name exactly one envelope, and no derived
 * rhythm input may change while a modulation drives it. Returns the applied
 * patch, sharing every untouched branch.
 */
export const applyValidatedPatchCommand = (
  patch: PatchJSON,
  residentRevision: number,
  record: PatchCommand,
): PatchJSON => {
  if (record.baseRevision !== residentRevision)
    throw new PatchBaseMismatch("revision", "Patch base revision mismatch")
  if (
    record.kind === "envelopePoints" &&
    patch.steps[record.step].envelopes.filter(
      (e) => String(e.id) === String(record.envelopeId),
    ).length !== 1
  )
    throw new PatchBaseMismatch("envelope", "Patch envelope identity mismatch")
  if (
    (record.kind === "envelopePoints" ||
      (record.kind === "savedScalarPatch" &&
        record.voice !== null &&
        record.field === "patternLength") ||
      (record.kind === "patchDelta" &&
        record.changes.some(
          (change) => change.kind !== "root" && change.kind !== "modOut",
        ))) &&
    derived(patch)
  )
    throw new PatchBaseMismatch("derived", "Patch edits a derived rhythm input")
  return applyBinaryPatchCommand(patch, record)
}
/** Call only after queue admission. Immutable branches keep this proportional to changed entities. */
export const diffPatch = (
  before: PatchJSON,
  next: PatchJSON,
): PatchDelta | null => {
  if (before === next) return { changes: [] }
  if (
    before.version !== next.version ||
    before.modulations !== next.modulations ||
    before.modOuts.length !== 8 ||
    next.modOuts.length !== 8 ||
    before.customPresets !== next.customPresets ||
    before.steps.length !== 64 ||
    next.steps.length !== 64 ||
    before.voices.length !== 4 ||
    next.voices.length !== 4
  )
    return null
  const known = new Set<string>([
    ...roots,
    "version",
    "modulations",
    "modOuts",
    "customPresets",
    "steps",
    "voices",
  ])
  if (
    [...new Set([...Object.keys(before), ...Object.keys(next)])].some(
      (k) =>
        !known.has(k) &&
        !Object.is(
          (before as unknown as Record<string, unknown>)[k],
          (next as unknown as Record<string, unknown>)[k],
        ),
    )
  )
    return null
  if (
    derived(next) &&
    (before.voices !== next.voices || before.steps !== next.steps)
  )
    return null
  const changes: BinaryPatchChange[] = []
  const fields: Record<string, unknown> = {}
  for (const key of roots)
    if (!Object.is(before[key], next[key])) fields[key] = next[key]
  if (Object.keys(fields).length) changes.push({ kind: "root", fields })
  for (let index = 0; index < 4; index++) {
    const a = before.voices[index],
      b = next.voices[index]
    if (a === b) continue
    if (changedUnknown(a, b, voiceFields)) return null
    const fields: Record<string, unknown> = {}
    for (const key of voiceFields)
      if (!Object.is(a[key], b[key])) fields[key] = b[key]
    if (Object.keys(fields).length)
      changes.push({ kind: "voice", index: index as VoiceIndex, fields })
  }
  for (let index = 0; index < 8; index++) {
    const a = before.modOuts[index],
      b = next.modOuts[index]
    if (a === b) continue
    const keys = ["source", "enabled", "cc", "min", "max", "smoothing"] as const
    if (changedUnknown(a, b, keys)) return null
    const fields: Record<string, unknown> = {}
    for (const key of keys) if (!Object.is(a[key], b[key])) fields[key] = b[key]
    if (Object.keys(fields).length)
      changes.push({ kind: "modOut", index, fields })
  }
  for (let index = 0; index < 64; index++) {
    const a = before.steps[index],
      b = next.steps[index]
    if (a === b) continue
    if (changedUnknown(a, b, ["notes", "state", "jump", "envelopes"]))
      return null
    const fields: Record<string, unknown> = {}
    for (const key of ["notes", "state", "jump"] as const)
      if (!Object.is(a[key], b[key])) fields[key] = b[key]
    if (Object.keys(fields).length)
      changes.push({ kind: "step", index, fields })
    if (a.envelopes === b.envelopes) continue
    if (
      a.envelopes.length === b.envelopes.length &&
      a.envelopes.some((e, i) =>
        changedUnknown(e, b.envelopes[i], [
          "id",
          "cc",
          "channel",
          "shape",
          "points",
        ]),
      )
    )
      return null
    const sameMeta =
      a.envelopes.length === b.envelopes.length &&
      a.envelopes.every((e, i) =>
        ["id", "cc", "channel", "shape"].every((k) =>
          Object.is(
            (e as unknown as Record<string, unknown>)[k],
            (b.envelopes[i] as unknown as Record<string, unknown>)[k],
          ),
        ),
      )
    const ids = new Set(b.envelopes.map((e) => String(e.id)))
    if (!sameMeta || ids.size !== b.envelopes.length)
      changes.push({ kind: "envelopes", step: index, value: b.envelopes })
    else
      for (let i = 0; i < b.envelopes.length; i++)
        if (a.envelopes[i].points !== b.envelopes[i].points)
          changes.push({
            kind: "points",
            step: index,
            envelopeId: b.envelopes[i].id,
            points: b.envelopes[i].points,
          })
  }
  return changes.length > MAX_PATCH_CHANGES ? null : { changes }
}
/** Validated changes retain every unrelated immutable array/object reference. */
export const applyPatchDelta = (
  before: PatchJSON,
  delta: PatchDelta,
): PatchJSON => applyBinaryPatchChanges(before, delta.changes)

/** Saved ingress fields never use WASM-only runtime records. */
export const deltaCommands = (
  delta: PatchDelta,
  baseRevision: number,
  newRevision: number,
): BinaryCommand[] => {
  const commands: BinaryCommand[] = []
  const append = (command: BinaryCommand) => {
    commands.push(command)
    baseRevision = newRevision
  }
  let targeted: Exclude<BinaryPatchChange, { kind: "points" }>[] = []
  const flush = () => {
    if (targeted.length) {
      append({ kind: "patchDelta", baseRevision, changes: targeted })
      targeted = []
    }
  }
  for (const change of delta.changes) {
    if (change.kind === "points") {
      flush()
      append({
        kind: "envelopePoints",
        baseRevision,
        step: change.step,
        envelopeId: change.envelopeId,
        points: change.points,
      })
      continue
    }
    if (change.kind === "root" || change.kind === "voice") {
      const other: Record<string, unknown> = {}
      for (const [field, value] of Object.entries(change.fields)) {
        const allowed: readonly string[] =
          change.kind === "voice" ? VOICE_SCALAR_FIELDS : ROOT_SCALAR_FIELDS
        if (scalarFields.has(field) && allowed.includes(field)) {
          flush()
          append({
            kind: "savedScalarPatch",
            baseRevision,
            voice: change.kind === "voice" ? change.index : null,
            field: field as BinaryScalarField,
            value:
              typeof value === "boolean" ? Number(value) : (value as number),
          })
        } else other[field] = value
      }
      if (Object.keys(other).length) targeted.push({ ...change, fields: other })
    } else targeted.push(change)
  }
  flush()
  return commands.length ? commands : [{ kind: "controls" }]
}

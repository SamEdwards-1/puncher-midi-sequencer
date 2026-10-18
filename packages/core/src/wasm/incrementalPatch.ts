/**
 * Diff two patches into the binary protocol's incremental commands
 * (scalarPatch, envelopePoints), or null when only a full runtimePatch can
 * express the change. Pure; WasmEngine.setPatch fills in baseRevision (#381).
 */
import {
  BINARY_SCALAR_FIELDS,
  type BinaryCommand,
  type BinaryScalarField,
  ROOT_SCALAR_FIELDS,
  VOICE_SCALAR_FIELDS,
} from "../binary"
import type { PatchJSON, VoiceIndex } from "../entities/types"
import { rhythmExpanded } from "./enginePatch"

const scalarFields = new Set<string>(BINARY_SCALAR_FIELDS)

/** Commands carry `baseRevision: 0`; the caller rebases them in order. */
export const incrementalCommands = (
  old: PatchJSON,
  next: PatchJSON,
): BinaryCommand[] | null => {
  const commands: BinaryCommand[] = []
  const addScalar = (
    voice: VoiceIndex | null,
    field: string,
    value: unknown,
  ) => {
    if (typeof value !== "number" && typeof value !== "boolean") return false
    const allowed: readonly string[] =
      voice === null ? ROOT_SCALAR_FIELDS : VOICE_SCALAR_FIELDS
    if (!allowed.includes(field)) return false
    if (field === "patternLength" && rhythmExpanded(old)) return false
    commands.push({
      kind: "scalarPatch",
      baseRevision: 0,
      voice,
      field: field as BinaryScalarField,
      value: typeof value === "boolean" ? Number(value) : value,
    })
    return true
  }
  for (const key of new Set([...Object.keys(old), ...Object.keys(next)])) {
    if (
      key === "voices" ||
      key === "steps" ||
      key === "name" ||
      key === "tempo"
    )
      continue
    if (
      !Object.is(old[key as keyof PatchJSON], next[key as keyof PatchJSON]) &&
      (!scalarFields.has(key) ||
        !addScalar(null, key, next[key as keyof PatchJSON]))
    )
      return null
  }
  if (next.voices.length !== 4 || next.steps.length !== 64) return null
  for (let index = 0; index < 4; index++) {
    const a = old.voices[index],
      b = next.voices[index]
    if (a === b) continue
    for (const key of new Set([...Object.keys(a), ...Object.keys(b)]))
      if (
        !Object.is(a[key as keyof typeof a], b[key as keyof typeof b]) &&
        !addScalar(index as VoiceIndex, key, b[key as keyof typeof b])
      )
        return null
  }
  for (let index = 0; index < 64; index++) {
    const a = old.steps[index],
      b = next.steps[index]
    if (a === b) continue
    if (
      a.notes !== b.notes ||
      a.jump !== b.jump ||
      a.state !== b.state ||
      a.envelopes.length !== b.envelopes.length
    )
      return null
    for (let envelope = 0; envelope < a.envelopes.length; envelope++) {
      const own = a.envelopes[envelope],
        changed = b.envelopes[envelope]
      if (
        !Object.is(own.id, changed.id) ||
        own.cc !== changed.cc ||
        own.channel !== changed.channel ||
        own.shape !== changed.shape
      )
        return null
      if (own.points !== changed.points) {
        if (
          rhythmExpanded(old) ||
          a.envelopes.filter((e) => String(e.id) === String(own.id)).length !==
            1 ||
          changed.points.some(
            (point) =>
              !Number.isInteger(point.value) ||
              point.value < 0 ||
              point.value > 127 ||
              point.time > 64,
          )
        )
          return null
        commands.push({
          kind: "envelopePoints",
          baseRevision: 0,
          step: index,
          envelopeId: own.id,
          points: changed.points,
        })
      }
    }
  }
  return commands
}

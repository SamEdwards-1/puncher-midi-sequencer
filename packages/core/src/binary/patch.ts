// Applies a validated patchDelta / scalar / envelopePoints command to a
// PatchJSON by structural sharing: untouched voices, steps and envelopes
// keep their identity so the facade's reference diff (patchDelta.ts) sees
// only what changed. Mirrors Rust `patch::apply`; both must produce the same
// patch for the same command or the TS and resident engines diverge.
import type { PatchJSON } from "../entities/types"
import { type BinaryPatchChange, BOOLEAN_SCALAR_FIELDS } from "./types"

const booleanScalars = new Set<string>(BOOLEAN_SCALAR_FIELDS)
export const applyBinaryPatchChanges = (
  before: PatchJSON,
  changes: BinaryPatchChange[],
): PatchJSON => {
  let patch = before
  for (const change of changes)
    switch (change.kind) {
      case "root":
        patch = { ...patch, ...change.fields }
        break
      case "voice":
        patch = {
          ...patch,
          voices: patch.voices.map((v, i) =>
            i === change.index ? { ...v, ...change.fields } : v,
          ),
        }
        break
      case "modOut":
        patch = {
          ...patch,
          modOuts: patch.modOuts.map((out, i) =>
            i === change.index ? { ...out, ...change.fields } : out,
          ),
        }
        break
      case "step":
        patch = {
          ...patch,
          steps: patch.steps.map((s, i) =>
            i === change.index ? { ...s, ...change.fields } : s,
          ),
        }
        break
      case "envelopes":
        patch = {
          ...patch,
          steps: patch.steps.map((s, i) =>
            i === change.step ? { ...s, envelopes: change.value } : s,
          ),
        }
        break
      case "points":
        patch = {
          ...patch,
          steps: patch.steps.map((s, i) =>
            i === change.step
              ? {
                  ...s,
                  envelopes: s.envelopes.map((e) =>
                    String(e.id) === String(change.envelopeId)
                      ? { ...e, points: change.points }
                      : e,
                  ),
                }
              : s,
          ),
        }
        break
    }
  return patch
}

/** Apply only patch-bearing validated commands, retaining unrelated branches. */
export const applyBinaryPatchCommand = (
  patch: PatchJSON,
  command: import("./types").BinaryCommand,
): PatchJSON => {
  switch (command.kind) {
    case "patch":
    case "runtimePatch":
      return command.patch
    case "patchDelta":
      return applyBinaryPatchChanges(patch, command.changes)
    case "envelopePoints":
      return applyBinaryPatchChanges(patch, [
        {
          kind: "points",
          step: command.step,
          envelopeId: command.envelopeId,
          points: command.points,
        },
      ])
    case "savedScalarPatch":
    case "scalarPatch": {
      // 0/1 on the wire, boolean in PatchJSON (BOOLEAN_SCALAR_FIELDS).
      const value = booleanScalars.has(command.field)
        ? command.value !== 0
        : command.value
      return applyBinaryPatchChanges(patch, [
        command.voice === null
          ? { kind: "root", fields: { [command.field]: value } }
          : {
              kind: "voice",
              index: command.voice,
              fields: { [command.field]: value },
            },
      ])
    }
    default:
      return patch
  }
}

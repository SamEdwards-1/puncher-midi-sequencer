import { createDefaultPatch } from "@midiseq/core"
import { describe, expect, it } from "vitest"
import {
  applyValidatedPatchCommand,
  isPatchCommand,
  PatchBaseMismatch,
  type PatchCommand,
} from "./patchDelta"

// #379: one validation path for compact patch commands on both app sides. The
// batch receiver and the playback runner used to re-implement these checks
// separately, so a rule added on one side was silently missing on the other.
describe("applyValidatedPatchCommand", () => {
  const patch = createDefaultPatch()
  it("rejects_a_command_whose_base_is_not_the_resident_revision", () => {
    expect(() =>
      applyValidatedPatchCommand(patch, 4, {
        kind: "savedScalarPatch",
        baseRevision: 3,
        voice: null,
        field: "transposeAmt",
        value: 2,
      }),
    ).toThrow(PatchBaseMismatch)
    try {
      applyValidatedPatchCommand(patch, 4, {
        kind: "patchDelta",
        baseRevision: 5,
        changes: [{ kind: "root", fields: { tempo: 100 } }],
      })
    } catch (error) {
      expect(error).toBeInstanceOf(PatchBaseMismatch)
      expect((error as PatchBaseMismatch).reason).toBe("revision")
    }
  })
  it("rejects_envelope_points_whose_id_is_missing_or_duplicated", () => {
    const envelope = { id: 1, cc: 1, channel: 1, points: [] }
    const doubled = {
      ...patch,
      steps: patch.steps.map((step, i) =>
        i === 0 ? { ...step, envelopes: [envelope, { ...envelope }] } : step,
      ),
    }
    const points = {
      kind: "envelopePoints",
      baseRevision: 1,
      step: 0,
      envelopeId: 1,
      points: [{ time: 0, value: 1 }],
    } satisfies PatchCommand
    expect(() => applyValidatedPatchCommand(patch, 1, points)).toThrow(
      PatchBaseMismatch,
    )
    expect(() => applyValidatedPatchCommand(doubled, 1, points)).toThrow(
      /envelope/,
    )
  })
  it("rejects_rhythm_edits_while_a_derived_modulation_is_active", () => {
    const derived = {
      ...patch,
      modulations: [
        { target: { kind: "voice", voice: 0, setting: "euclidHits" }, cc: 1 },
      ],
    } as unknown as typeof patch
    expect(() =>
      applyValidatedPatchCommand(derived, 1, {
        kind: "savedScalarPatch",
        baseRevision: 1,
        voice: 0,
        field: "patternLength",
        value: 8,
      }),
    ).toThrow(/derived/)
    // Root and mod-out fields never feed a derived rhythm: still accepted.
    expect(
      applyValidatedPatchCommand(derived, 1, {
        kind: "patchDelta",
        baseRevision: 1,
        changes: [{ kind: "root", fields: { tempo: 99 } }],
      }).tempo,
    ).toBe(99)
  })
  it("applies_a_matching_command_and_keeps_unchanged_branches", () => {
    const next = applyValidatedPatchCommand(patch, 2, {
      kind: "savedScalarPatch",
      baseRevision: 2,
      voice: 1,
      field: "enabled",
      value: 0,
    })
    expect(next.voices[1].enabled).toBe(false)
    expect(next.voices[0]).toBe(patch.voices[0])
    expect(next.steps).toBe(patch.steps)
  })
  it("is_patch_command_narrows_only_the_three_compact_kinds", () => {
    expect(isPatchCommand({ kind: "controls" })).toBe(false)
    expect(isPatchCommand({ kind: "patch", patch })).toBe(false)
    expect(
      isPatchCommand({ kind: "patchDelta", baseRevision: 0, changes: [] }),
    ).toBe(true)
  })
})

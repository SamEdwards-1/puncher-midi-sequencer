import {
  createDefaultPatch,
  decodeBinaryMessage,
  encodeBinaryMessage,
} from "@midiseq/core"
import { describe, expect, it } from "vitest"
import { applyPatchDelta, deltaCommands, diffPatch } from "./patchDelta"

describe("proportional immutable playback updates", () => {
  it("sends only edited envelope points and preserves every unchanged branch on apply", () => {
    const before = createDefaultPatch()
    for (const [i, step] of before.steps.entries())
      step.envelopes = [
        {
          id: i,
          cc: 74,
          channel: 1,
          points: Array.from({ length: 256 }, (_, j) => ({
            time: j / 1024,
            value: j % 128,
          })),
        },
      ]
    const next = {
      ...before,
      steps: before.steps.map((step, i) =>
        i
          ? step
          : {
              ...step,
              envelopes: step.envelopes.map((e) => ({
                ...e,
                points: e.points.map((p, j) => (j ? p : { ...p, value: 64 })),
              })),
            },
      ),
    }
    const delta = diffPatch(before, next)
    expect(delta?.changes.map((c) => c.kind)).toEqual(["points"])
    if (!delta) throw new Error("missing delta")
    const applied = applyPatchDelta(before, delta)
    expect(applied).toEqual(next)
    expect(applied.steps[1]).toBe(before.steps[1])
    expect(applied.voices).toBe(before.voices)
    const commands = deltaCommands(delta, 3, 4)
    expect(commands).toMatchObject([
      { kind: "envelopePoints", baseRevision: 3 },
    ])
    const wire = encodeBinaryMessage({
      kind: "commands",
      sequence: 1,
      revision: 4,
      run: 1,
      job: null,
      engine: null,
      records: commands,
    })
    expect(wire.byteLength).toBe(4192)
  })
  it("represents voice and step fields without copying unchanged recorded envelopes", () => {
    const before = createDefaultPatch()
    before.steps[0].envelopes = [
      { id: 1, cc: 74, channel: 1, points: [{ time: 0, value: 50 }] },
    ]
    const next = {
      ...before,
      voices: before.voices.map((v, i) =>
        i ? v : { ...v, pace: "16th" as const },
      ),
      steps: before.steps.map((s, i) => (i ? s : { ...s, notes: [64, 67] })),
    }
    const delta = diffPatch(before, next)
    expect(delta?.changes).toEqual([
      { kind: "voice", index: 0, fields: { pace: "16th" } },
      { kind: "step", index: 0, fields: { notes: [64, 67] } },
    ])
    if (!delta) throw new Error("missing delta")
    expect(applyPatchDelta(before, delta).steps[0].envelopes).toBe(
      before.steps[0].envelopes,
    )
    const records = deltaCommands(delta, 1, 2)
    expect(records).toMatchObject([{ kind: "patchDelta", baseRevision: 1 }])
  })
  it("keeps envelope deletion/reordering explicit and recovers undo/redo from the admitted base", () => {
    const before = createDefaultPatch()
    before.steps[0].envelopes = [
      { id: -1, cc: 74, channel: 1, points: [] },
      { id: 1e100, cc: 75, channel: 2, points: [] },
    ]
    const after = {
      ...before,
      steps: before.steps.map((s, i) =>
        i ? s : { ...s, envelopes: [s.envelopes[1]] },
      ),
    }
    const delta = diffPatch(before, after)
    if (!delta) throw new Error("missing delta")
    expect(delta.changes[0].kind).toBe("envelopes")
    expect(applyPatchDelta(before, delta)).toEqual(after)
    const undo = diffPatch(after, before)
    if (!undo) throw new Error("missing undo")
    expect(applyPatchDelta(after, undo)).toEqual(before)
  })
  it("uses strict saved scalar records and cold fallback for changed derivation inputs", () => {
    const before = createDefaultPatch(),
      next = { ...before, transposeAmt: 7 }
    const delta = diffPatch(before, next)
    if (!delta) throw new Error("missing delta")
    expect(deltaCommands(delta, 2, 3)).toEqual([
      {
        kind: "savedScalarPatch",
        baseRevision: 2,
        voice: null,
        field: "transposeAmt",
        value: 7,
      },
    ])
    const message = {
      kind: "commands" as const,
      sequence: 1,
      revision: 3,
      run: 0,
      job: null,
      engine: null,
      records: deltaCommands(delta, 2, 3),
    }
    expect(decodeBinaryMessage(encodeBinaryMessage(message))).toEqual(message)
    expect(
      diffPatch(before, { ...next, modulations: [...before.modulations] }),
    ).toBeNull()
    expect(diffPatch(before, { ...next, customPresets: [] })).toBeNull()
  })
  it("keeps mod-output scalar edits proportional instead of falling back to a recorded patch", () => {
    const before = createDefaultPatch(),
      next = {
        ...before,
        modOuts: before.modOuts.map((out, i) =>
          i ? out : { ...out, min: 12, smoothing: 0.25 },
        ),
      }
    const delta = diffPatch(before, next)
    expect(delta?.changes).toEqual([
      { kind: "modOut", index: 0, fields: { min: 12, smoothing: 0.25 } },
    ])
    if (!delta) throw new Error("missing delta")
    expect(applyPatchDelta(before, delta)).toEqual(next)
    expect(applyPatchDelta(before, delta).steps).toBe(before.steps)
  })
})

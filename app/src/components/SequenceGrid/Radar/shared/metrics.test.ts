import { createDefaultPatch } from "@midiseq/core"
import { expect, it } from "vitest"
import { buildModel, type MetricDefinition } from "./metrics"

it("does not rank 64 steps of edits to draw a fixed-scale wheel", () => {
  const ranked: number[] = []
  const metric: MetricDefinition = {
    id: "fixture",
    label: "morph-movement",
    unit: "morph-movement",
    explanation: "motion-gaps",
    hint: "morph-voice",
    limits: [0, 127],
    score: ({ notes }) => notes[0],
    candidates: ({ index, notes }) => {
      ranked.push(index)
      return [[notes[0] + 1]]
    },
    Detail: () => null,
  }
  const patch = createDefaultPatch()
  const steps = Array.from({ length: 64 }, (_, i) => [i])
  const model = buildModel(
    metric,
    steps,
    { ...patch, size: 64, steps: steps.map(() => patch.steps[0]) },
    { bass: false, pitches: false },
  )
  expect(model.values[63]).toBe(63)
  expect(ranked).toEqual([])
  const choices = model.options[32]
  expect(choices.map((o) => o.value)).toEqual([32, 33])
  expect(model.options[32]).toBe(choices)
  expect(ranked).toEqual([32])
})

it("ranks equal scores after filtering locked choices and distinguishes zero from unavailable", () => {
  const metric: MetricDefinition = {
    id: "fixture",
    label: "morph-movement",
    unit: "morph-movement",
    explanation: "motion-gaps",
    hint: "morph-voice",
    score: ({ notes }) => (notes.length ? notes[notes.length - 1] - 64 : null),
    candidates: () => [
      [59, 65],
      [60, 66],
      [60, 65],
      [60, 61, 65],
    ],
    Detail: () => null,
  }
  const model = buildModel(metric, [[60, 64], []], createDefaultPatch(), {
    bass: true,
    pitches: false,
  })
  expect(model.values).toEqual([0, null])
  expect(model.options[0].map((o) => o.notes)).toEqual([
    [60, 64],
    [60, 65],
    [60, 66],
  ])
})

it("rejects wheel candidates above the configured note limit without truncating imported notes", () => {
  const metric: MetricDefinition = {
    id: "fixture",
    label: "morph-movement",
    unit: "morph-movement",
    explanation: "motion-gaps",
    hint: "morph-voice",
    score: ({ notes }) => Math.max(...notes),
    candidates: ({ notes }) => [
      [...notes, 72],
      [...notes.slice(0, -1), 71],
    ],
    Detail: () => null,
  }
  const model = buildModel(
    metric,
    [
      [60, 64],
      [60, 64, 67],
    ],
    { ...createDefaultPatch(), maxNotesPerStep: 2 },
    { bass: false, pitches: false },
  )
  expect(model.options.map((options) => options.map((o) => o.notes))).toEqual([
    [
      [60, 64],
      [60, 71],
    ],
    [
      [60, 64, 67],
      [60, 64, 71],
    ],
  ])
})

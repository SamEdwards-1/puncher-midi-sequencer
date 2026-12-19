import { createDefaultPatch } from "@midiseq/core"
import { expect, it } from "vitest"
import { buildModel, type MetricDefinition } from "./metrics"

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
